/* test/maik-book-ios-lib.test.mjs - the committed iPhone library must hold every function its header declares, or the app cannot be linked. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const K = new URL("../local-plugins/capacitor-maik-book/ios/MaikBookCore.xcframework/", import.meta.url);
for (const slice of ["ios-arm64", "ios-arm64-simulator"]) {
  test(slice + ": rebuild with scripts/build-maik-book-ios.sh when the Rust functions change", () => {
    const dir = new URL(slice + "/", K);
    const lib = readFileSync(new URL(readdirSync(dir).find((f) => f.endsWith(".a")), dir));
    const names = [...readFileSync(new URL("Headers/maik_book.h", dir), "utf8").matchAll(/\b(mb_\w+)\(/g)].map((m) => m[1]);
    assert.ok(names.length >= 7);
    assert.deepEqual(names.filter((n) => !lib.includes("\0_" + n + "\0")), []);
  });
}
