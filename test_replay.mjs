// Run with Node 22.12+ using node --experimental-strip-types test_replay.mjs
import assert from "node:assert/strict";
import {record, incidentStart} from "./replay.ts";

const frame=(t,city="Mumbai")=>({t,city,center:[72,19],vehicles:[{dr:t>=25}]});
const frames=[];
for(let t=0;t<=40;t++) record(frames,frame(t));
assert.equal(frames.length,31);
assert.equal(frames[incidentStart(frames)].t,22);
record(frames,frame(40));
assert.equal(frames.length,31);
record(frames,frame(41,"Bengaluru"));
assert.equal(frames.length,1);
record(frames,frame(0,"Bengaluru"));
assert.equal(frames.length,1);
record(frames,frame(1,"Bengaluru"),true);
assert.equal(frames.length,1);
assert.equal(incidentStart(frames),0);
console.log("Replay window, incident jump, duplicate ticks and drive boundaries passed");
