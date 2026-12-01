/* node test/webkit-stack-check.mjs <film.mp4> [w=720&h=1280] [--browser Safari | --sim]: serves test/webkit-stack-check.html with the film,
 * opens it in Safari (WebKit, the iPad's engine) and prints what the page measured: how much of the film is clear
 * (alpha 0), solid, and opaque white (the iPad bug was a white wall). Exit 1 if it is not transparent. */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { execFile } from "node:child_process";
const film = process.argv[2], root = path.dirname(new URL(import.meta.url).pathname) + "/..";
const browser = process.argv.includes("--sim") ? "iOS Simulator Safari" : process.argv.includes("--browser") ? process.argv[process.argv.indexOf("--browser") + 1] : "Safari";
const types = { ".html": "text/html", ".js": "text/javascript", ".mp4": "video/mp4" };
const srv = http.createServer((q, r) => {
  if (q.method === "POST" && q.url === "/result") { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { r.end("ok"); done(JSON.parse(b)); }); return; }
  const u = q.url.split("?")[0], f = u === "/film.mp4" ? film : u === "/" ? path.join(root, "test/webkit-stack-check.html") : path.join(root, u);
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  const st = fs.statSync(f), rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  if (rg) {   // Safari plays video only with range requests
    const a = +rg[1], e = rg[2] ? +rg[2] : st.size - 1;
    r.writeHead(206, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Content-Range": `bytes ${a}-${e}/${st.size}`, "Accept-Ranges": "bytes", "Content-Length": e - a + 1 });
    return fs.createReadStream(f, { start: a, end: e }).pipe(r);
  }
  r.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Content-Length": st.size, "Accept-Ranges": "bytes" });
  fs.createReadStream(f).pipe(r);
});
let timer;
function done(o) {
  clearTimeout(timer); console.log(JSON.stringify(o));
  const ok = o.gl && o.done && o.clear > 0.3 && o.white < 0.2 && o.corner[3] === 0;
  console.log(ok ? "PASS transparent in " + browser : "FAIL not transparent in " + browser); srv.close(); process.exit(ok ? 0 : 1);
}
srv.listen(0, () => {
  const url = `http://localhost:${srv.address().port}/?` + (process.argv.find((x) => /^w=\d+&h=\d+$/.test(x)) || "w=720&h=1280");
  // --sim: the booted iOS Simulator's Safari (iOS WebKit, as on the iPad), else the Mac's Safari
  if (process.argv.includes("--sim")) execFile("xcrun", ["simctl", "openurl", "booted", url]); else execFile("open", ["-a", browser, url]);
  timer = setTimeout(() => { console.log("FAIL no result from " + browser + " in 40 s"); process.exit(1); }, 40000);
});
