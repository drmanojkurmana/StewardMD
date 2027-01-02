/* One command: npm run welcome:showcase  (or: node design/welcome-showcase/serve.mjs)
   Starts the repo's static test server and prints the showcase address. Dev-only. */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const port = process.env.PORT || "8905";
const srv = spawn(process.execPath, [join(root, "test", "serve.mjs"), root, port], { stdio: "inherit" });
console.log(`\n  StewardMD welcome showcase:  http://localhost:${port}/design/welcome-showcase/index.html\n  Ctrl+C to stop.\n`);
process.on("SIGINT", () => { srv.kill(); process.exit(0); });
