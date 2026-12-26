import Foundation

/// Surface area inside an outline on a depth picture. Each square of four neighbouring depth points becomes two triangles in space, and
/// the triangles whose middle lies inside the outline are added. Pure, checked by scripts/depth-area-check.sh with a flat and a curved shape.
public enum DepthArea {
    public struct Lens {
        public var fx: Double, fy: Double, cx: Double, cy: Double
        public init(fx: Double, fy: Double, cx: Double, cy: Double) { self.fx = fx; self.fy = fy; self.cx = cx; self.cy = cy }
    }
    public struct Result {
        public var cm2: Double
        /// share of the outline that had no trustworthy depth, 0 to 1
        public var missing: Double
    }

    static func inside(_ x: Double, _ y: Double, _ p: [(Double, Double)]) -> Bool {
        var c = false
        var j = p.count - 1
        for i in 0..<p.count {
            if (p[i].1 > y) != (p[j].1 > y), x < (p[j].0 - p[i].0) * (y - p[i].1) / (p[j].1 - p[i].1) + p[i].0 { c.toggle() }
            j = i
        }
        return c
    }

    /// depth in metres, row by row; 0 or less means no reading. outline in depth pixels.
    public static func area(depth: [Float], width: Int, height: Int, lens: Lens, outline: [(Double, Double)]) -> Result? {
        guard outline.count >= 3, depth.count >= width * height else { return nil }
        let x0 = max(0, Int(outline.map { $0.0 }.min()!) - 1), x1 = min(width - 2, Int(outline.map { $0.0 }.max()!) + 1)
        let y0 = max(0, Int(outline.map { $0.1 }.min()!) - 1), y1 = min(height - 2, Int(outline.map { $0.1 }.max()!) + 1)
        guard x0 <= x1, y0 <= y1 else { return nil }
        func point(_ x: Int, _ y: Int) -> SIMD3<Double>? {
            let d = Double(depth[y * width + x])
            guard d > 0.05, d < 3 else { return nil }
            return SIMD3((Double(x) - lens.cx) / lens.fx * d, (Double(y) - lens.cy) / lens.fy * d, d)
        }
        func triangle(_ a: SIMD3<Double>, _ b: SIMD3<Double>, _ c: SIMD3<Double>) -> Double {
            let u = b - a, v = c - a
            let n = SIMD3(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x)
            return (n.x * n.x + n.y * n.y + n.z * n.z).squareRoot() / 2
        }
        var sum = 0.0, cells = 0, lost = 0
        for y in y0...y1 {
            for x in x0...x1 {
                let half = [(Double(x) + 1.0 / 3, Double(y) + 1.0 / 3), (Double(x) + 2.0 / 3, Double(y) + 2.0 / 3)].map { inside($0.0, $0.1, outline) }
                guard half[0] || half[1] else { continue }
                cells += 1
                guard let a = point(x, y), let b = point(x + 1, y), let c = point(x, y + 1), let d = point(x + 1, y + 1) else { lost += 1; continue }
                if half[0] { sum += triangle(a, b, c) }
                if half[1] { sum += triangle(b, d, c) }
            }
        }
        guard cells > 0 else { return nil }
        return Result(cm2: sum * 10_000, missing: Double(lost) / Double(cells))
    }
}
