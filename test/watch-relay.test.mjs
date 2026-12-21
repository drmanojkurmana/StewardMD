import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {webcrypto} from "node:crypto";

function fixture() {
  const handlers = {}, cache = new Map([["smd_watch_autosync","0"]]);
  const writes = [], snapshots = [];
  const bridge = {
    addListener(name, fn) { handlers[name] = fn; },
    async publish(data) { snapshots.push(data); },
    async clear() { handlers.clears = (handlers.clears || 0) + 1; }
  };
  const user = uid => ({uid, getIdToken: async () => "mock", getIdTokenResult: async () =>
    ({token:"mock", expirationTime:"2030-01-01T00:00:00Z"})});
  const auth = {currentUser:user("one"), onAuthStateChanged(fn) {handlers.account = fn; fn(this.currentUser);}};
  const groups = {
    enabled: () => true,
    subscribeGroups(fn) {handlers.groups = fn; return () => {};},
    subscribePatients(g,fn) {handlers.patients = fn; return () => {};},
    subscribeTasks(g,p,fn,err) {handlers.taskError = err; handlers.tasks = fn; return () => {};},
    currentOpenPatient: () => ({gid:"another", pid:"wrong"})
  };
  const ctx = {crypto:webcrypto, TextEncoder, SMD_AUTH:auth, SMD_ICU_GROUPS:groups,
    Capacitor:{platform:"ios",Plugins:{WatchBridge:bridge}}, requestIdleCallback:fn=>fn(),
    localStorage:{getItem:k=>cache.get(k) ?? null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)},
    setInterval(){}, setTimeout(){}, document:{addEventListener(){}},
    fetch: async (url,req)=>{writes.push([url, JSON.parse(req.body)]);return {ok:true};}};
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(new URL("../native-watch.js",import.meta.url),"utf8"),ctx);
  return {handlers,cache,writes,snapshots,auth,user,ctx,async sync() {
    assert.equal(await ctx.SMD_APPLE_WATCH_SYNC(),true);
    return snapshots.at(-1);
  }};
}

test("Delayed acknowledgement never uses the currently open chart", async () => {
  const {handlers,writes} = fixture();
  const action = {uid:"one",operationId:"operation-123",labId:"icu-result-"+"a".repeat(64),title:"Reviewed"};
  await handlers.labAck(action);
  await handlers.labAck({...action,uid:"two",groupId:"g",patientId:"p"});
  assert.equal(writes.length,0);
  await handlers.labAck({...action,groupId:"g",patientId:"p"});
  assert.deepEqual(writes,[["/api/watch/timeline",{gid:"g",pid:"p",operationId:action.operationId,title:"Reviewed",detail:action.labId}]]);
});

test("Waiting for sources differs from empty. New results keep their own identity and time", async () => {
  const {handlers:h,sync,cache} = fixture();
  assert.equal((await sync()).snapshotReady,false);
  h.groups([{id:"unit"}]);
  const patient = a => h.patients([{id:"p",name:"Fixture",state:{alerts:[{severity:"crit",title:"Test",...a}]}}]);
  patient({msg:"derived"});
  h.tasks([]);
  const first = (await sync()).criticals[0];
  assert.equal(first.ts,null);
  assert.match(first.id,/^icu-review-/);
  assert.equal(first.patientId,null);
  patient({resultId:"sample-1",ts:1700000000000});
  const result = (await sync()).criticals[0];
  assert.equal(result.ts,1700000000);
  assert.equal(result.id,(await sync()).criticals[0].id);
  patient({resultId:"sample-2",ts:1700000000000});
  assert.notEqual(result.id,(await sync()).criticals[0].id);
  cache.set("smd_watch_private","1");
  assert.equal((await sync()).criticals.length,0);
  cache.delete("smd_watch_private");
  h.patients([]);
  const empty = await sync();
  assert.equal(empty.snapshotReady,true);
  for(const key of ["watchlist","tasks","criticals"]) assert.equal(empty[key].length,0);
});

test("Logout clears with auto-sync off and previous subscriptions cannot repopulate data", async () => {
  const {handlers:h,auth,user,sync} = fixture();
  h.groups([{id:"unit"}]);
  const late = h.patients;
  h.account(auth.currentUser=null);
  assert.equal(h.clears,1);
  h.account(auth.currentUser=user("two"));
  h.groups([]);
  late([{id:"stale",name:"Previous"}]);
  assert.equal((await sync()).watchlist.length,0);
});

test("Code Blue export stays bound to the confirmed patient across a chart change", async () => {
  const {ctx,handlers:h} = fixture();
  const api = ctx.SMD_ICU_GROUPS, saved = [];
  let pid = "p1";
  api.currentOpenPatient = () => ({gid:"u",pid});
  api.addTimelineEvent = async (gid,id,event) => saved.push([gid,id,event.detail]);
  h.groups([{id:"u"}]);
  h.patients([{id:"p1",name:"Fixture A"},{id:"p2",name:"Fixture B"}]);
  const exportData = {...ctx.SMD_WATCH_CHART(),detail:"synthetic"};
  assert.equal(exportData.chartLabel,"Fixture A");
  pid="p2";
  await h.codeBlueExport(exportData);
  assert.equal(saved.length,0);
  pid="p1";
  await h.codeBlueExport(exportData);
  assert.deepEqual(saved,[["u","p1","synthetic"]]);
});

test("An unavailable task listener cannot report a successful empty refresh", async () => {
  const {handlers:h,sync} = fixture();
  h.groups([{id:"g",myRole:"junior_resident"}]);
  h.patients([{id:"p",name:"Fixture"}]);
  h.tasks([{id:"t",assignedTo:"another"},{id:"visible",assignedTo:"one"}]);
  const before=await sync();
  assert.equal(before.tasks.length,1);
  assert.equal(before.tasks[0].id,"visible");
  h.taskError(new Error("unavailable"));
  const after=await sync();
  assert.equal(after.snapshotReady,false);
  assert.equal("tasks" in after,false);
});
