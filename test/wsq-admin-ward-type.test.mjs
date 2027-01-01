/* An existing ward's type can be changed in Admin, and only its type is sent. Before this it could be given only while adding the ward. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classOfWard } from "../functions/_wardsynq/ward-class.js";

const src = readFileSync(new URL("../wardsynq/site/pages/admin.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../functions/api/queue/[[path]].js", import.meta.url), "utf8");

test("the ward row offers Change type and sends the ward id and type only", () => {
  assert.match(src, /data-ward-retype="/);
  const handler = src.slice(src.indexOf('querySelectorAll("[data-ward-retype]")'), src.indexOf('querySelectorAll("[data-ward-active]")'));
  assert.match(handler, /if \(type\) wardUpdate\(\{ wardId: b\.getAttribute\("data-ward-retype"\), type: type \}/);
});
test("the server already accepts a type on ward/update", () => {
  assert.match(api, /for \(const k of \["name", "code", "type", "active"\]\)/);
});
test("the types named in the prompt are ones a move understands", () => {
  const cls = (type) => classOfWard({ name: "Ward 3", code: "", type }, null).cls;
  assert.deepEqual(["ICU", "NICU", "maternity", "paediatrics", "medical"].map(cls), ["ICU", "NICU", "MATERNITY", "PEDIATRICS", "IPD"]);
});
