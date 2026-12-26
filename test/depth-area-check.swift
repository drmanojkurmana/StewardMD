import Foundation
// Made-up depth pictures: a flat square 30 cm away, the same square tilted, and a half cylinder (a bottle). Prints the error of each.
let w = 256, h = 192, lens = DepthArea.Lens(fx: 210, fy: 210, cx: 128, cy: 96)
func picture(_ f: (Double, Double) -> Double) -> [Float] { var d = [Float](repeating: 0, count: w * h); for y in 0..<h { for x in 0..<w { d[y * w + x] = Float(f((Double(x) - 128) / 210, (Double(y) - 96) / 210)) } }; return d }
func px(_ x: Double, _ y: Double, _ z: Double) -> (Double, Double) { (x / z * 210 + 128, y / z * 210 + 96) }
func check(_ name: String, _ got: Double?, _ want: Double, _ tol: Double) { guard let g = got, abs(g - want) / want <= tol else { print("FAIL \(name): \(String(describing: got)) for \(want)"); exit(1) }; print("ok \(name): \(g) for \(want) cm2") }
let flat = picture { _, _ in 0.3 }, s = 0.05
check("flat 10 by 10 cm", DepthArea.area(depth: flat, width: w, height: h, lens: lens, outline: [px(-s, -s, 0.3), px(s, -s, 0.3), px(s, s, 0.3), px(-s, s, 0.3)])?.cm2, 100, 0.03)
let k = tan(40.0 * .pi / 180) // z = 0.3 + k x, so z = 0.3 / (1 - k u)
let tilt = picture { u, _ in 0.3 / (1 - k * u) }, c = s * cos(40.0 * .pi / 180)
check("tilted 40 degrees", DepthArea.area(depth: tilt, width: w, height: h, lens: lens, outline: [px(-c, -s, 0.3 - k * c), px(c, -s, 0.3 + k * c), px(c, s, 0.3 + k * c), px(-c, s, 0.3 - k * c)])?.cm2, 100, 0.03)
let R = 0.04, Z = 0.34 // bottle of radius 4 cm, axis upright; nearest point 30 cm away
let bottle = picture { u, _ in let a = 1 + u * u, b = -2 * Z, q = Z * Z - R * R, disc = b * b - 4 * a * q; return disc < 0 ? 0 : (-b - disc.squareRoot()) / (2 * a) }
let t = 45.0 * .pi / 180, edge = (0...20).map { i -> (Double, Double) in let a = -t + 2 * t * Double(i) / 20; return (R * sin(a), Z - R * cos(a)) }
let label = edge.map { px($0.0, -0.03, $0.1) } + edge.reversed().map { px($0.0, 0.03, $0.1) }
check("curved label on a bottle", DepthArea.area(depth: bottle, width: w, height: h, lens: lens, outline: label)?.cm2, R * 2 * t * 0.06 * 10_000, 0.05)
let hole = bottle.enumerated().map { $0.offset % 3 == 0 ? Float(0) : $0.element }
guard let r = DepthArea.area(depth: hole, width: w, height: h, lens: lens, outline: label), r.missing > 0.5 else { print("FAIL missing depth is reported"); exit(1) }
print("ok missing depth is reported")
