import XCTest
@testable import StewardMDWatchCore

/// Intercepts URLSession traffic so we can assert headers/hosts and return canned bodies.
final class MockURLProtocol: URLProtocol {
    nonisolated(unsafe) static var handler: (@Sendable (URLRequest) -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for r: URLRequest) -> URLRequest { r }
    override func startLoading() {
        guard let h = MockURLProtocol.handler else { fatalError("no handler set") }
        let (resp, data) = h(request)
        client?.urlProtocol(self, didReceive: resp, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

private struct StubToken: AuthTokenProvider {
    func currentToken() async -> String? { "TOK" }
}

final class APIClientTests: XCTestCase {
    private func makeClient(token: AuthTokenProvider?) -> APIClient {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.protocolClasses = [MockURLProtocol.self]
        return APIClient(session: URLSession(configuration: cfg), tokenProvider: token)
    }

    override func tearDown() {
        MockURLProtocol.handler = nil
        super.tearDown()
    }

    func testDrugSearchDecodesAndHitsWorkerHost() async throws {
        MockURLProtocol.handler = { req in
            XCTAssertTrue(req.url!.absoluteString.hasPrefix("https://api.stewardmd.in/search"))
            let body = #"{"query":"amiod","count":1,"results":[{"composition":"Amiodarone","class":null,"brands":null}]}"#
            return (HTTPURLResponse(url: req.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(body.utf8))
        }
        let api = DrugAPI(client: makeClient(token: nil))
        let r = try await api.search("amiod", limit: 5)
        XCTAssertEqual(r.results.first?.composition, "Amiodarone")
    }

    func testDrugSearchDoesNotAttachAuth() async throws {
        MockURLProtocol.handler = { req in
            XCTAssertNil(req.value(forHTTPHeaderField: "Authorization"))
            let body = #"{"query":"x","count":0,"results":[]}"#
            return (HTTPURLResponse(url: req.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(body.utf8))
        }
        _ = try await DrugAPI(client: makeClient(token: StubToken())).search("x")
    }

    func testAppAPIAttachesBearer() async throws {
        MockURLProtocol.handler = { req in
            XCTAssertEqual(req.value(forHTTPHeaderField: "Authorization"), "Bearer TOK")
            XCTAssertTrue(req.url!.absoluteString.hasPrefix("https://stewardmd.in/api/watch/status"))
            let body = #"{"consented":false,"watching":[]}"#
            return (HTTPURLResponse(url: req.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(body.utf8))
        }
        let api = AppAPI(client: makeClient(token: StubToken()))
        let s = try await api.watchStatus()
        XCTAssertFalse(s.consented)
    }

    func test401MapsToUnauthorized() async {
        MockURLProtocol.handler = { req in
            (HTTPURLResponse(url: req.url!, statusCode: 401, httpVersion: nil, headerFields: nil)!, Data())
        }
        let api = AppAPI(client: makeClient(token: StubToken()))
        do {
            _ = try await api.billingStatus()
            XCTFail("expected throw")
        } catch {
            XCTAssertEqual(error as? APIError, .unauthorized)
        }
    }

    func test500MapsToHTTP() async {
        MockURLProtocol.handler = { req in
            (HTTPURLResponse(url: req.url!, statusCode: 503, httpVersion: nil, headerFields: nil)!, Data())
        }
        do {
            _ = try await DrugAPI(client: makeClient(token: nil)).search("x")
            XCTFail("expected throw")
        } catch {
            XCTAssertEqual(error as? APIError, .http(503))
        }
    }

    private static func bodyJSON(from req: URLRequest) throws -> [String: Any] {
        var data = req.httpBody ?? Data()
        if data.isEmpty, let stream = req.httpBodyStream {
            stream.open()
            defer { stream.close() }
            let buf = UnsafeMutablePointer<UInt8>.allocate(capacity: 1024)
            defer { buf.deallocate() }
            while stream.hasBytesAvailable {
                let n = stream.read(buf, maxLength: 1024)
                if n > 0 { data.append(buf, count: n) } else { break }
            }
        }
        return try JSONSerialization.jsonObject(with: data) as! [String: Any]
    }

    func testSetTaskStatusEncodesOptionalOperationId() async throws {
        nonisolated(unsafe) var captured: [String: Any] = [:]
        MockURLProtocol.handler = { req in
            XCTAssertTrue(req.url!.absoluteString.hasSuffix("/api/watch/task"))
            XCTAssertEqual(req.httpMethod, "POST")
            captured = (try? Self.bodyJSON(from: req)) ?? [:]
            return (HTTPURLResponse(url: req.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true}"#.utf8))
        }
        let api = AppAPI(client: makeClient(token: StubToken()))

        try await api.setTaskStatus(gid: "g1", pid: "p1", taskId: "t1", status: "done")
        XCTAssertNil(captured["operationId"])
        XCTAssertEqual(captured["taskId"] as? String, "t1")

        try await api.setTaskStatus(gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: "op-123")
        XCTAssertEqual(captured["operationId"] as? String, "op-123")
    }

    func testAppendTimelineEncodesOptionalOperationId() async throws {
        nonisolated(unsafe) var captured: [String: Any] = [:]
        MockURLProtocol.handler = { req in
            XCTAssertTrue(req.url!.absoluteString.hasSuffix("/api/watch/timeline"))
            XCTAssertEqual(req.httpMethod, "POST")
            captured = (try? Self.bodyJSON(from: req)) ?? [:]
            return (HTTPURLResponse(url: req.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!, Data(#"{"ok":true}"#.utf8))
        }
        let api = AppAPI(client: makeClient(token: StubToken()))

        try await api.appendTimeline(gid: "g1", pid: "p1", title: "Acked")
        XCTAssertNil(captured["operationId"])
        XCTAssertEqual(captured["title"] as? String, "Acked")

        try await api.appendTimeline(gid: "g1", pid: "p1", title: "Acked", type: "lab", detail: "K 6.8", operationId: "op-456")
        XCTAssertEqual(captured["operationId"] as? String, "op-456")
        XCTAssertEqual(captured["type"] as? String, "lab")
        XCTAssertEqual(captured["detail"] as? String, "K 6.8")
    }
}
