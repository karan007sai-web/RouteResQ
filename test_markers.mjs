import assert from "node:assert/strict";
import {markerLayout,routeMotion} from "./markerLayout.ts";

for(const world of [true,false]) for(const rotation of [0,.42,Math.PI/2,2.7]){
  const c=Math.cos(rotation), s=Math.sin(rotation);
  const project=(x,y)=>[150*(c*x-s*y),-90*(s*x+c*y)];
  for(const heading of [0,45,90,170,270]){
    const a=heading*Math.PI/180;
    const car=(t,dir)=>({pos:[t*dir*Math.sin(a),t*dir*Math.cos(a)],speed:48,heading:heading+(dir===1?0:180)});
    for(const t of [-.12,0,.12]){
      const cars=[car(t,1),car(t,-1)];
      const [u,v]=markerLayout(cars,project,world);
      assert.ok(Math.hypot(u.x-v.x,u.y-v.y)>=(world?15.9:19.9));
      assert.ok(u.compact && v.compact);
      const [x,y]=project(...cars[0].pos);
      assert.ok(Math.hypot(u.x-x,u.y-y)<=10.01);
      assert.notEqual(u.labelBelow,v.labelBelow);
      assert.deepEqual(cars[0],car(t,1));
    }
    const solo=markerLayout([car(0,1)],project,world)[0];
    assert.equal(Math.abs(solo.x)+Math.abs(solo.y),0);
  }
}
console.log("Oncoming marker checks passed");

const turn=routeMotion([0,0],[[1,0],[1,2]],[2,2],90);
assert.deepEqual(turn(.125),{pos:[.5,0],heading:90});
assert.deepEqual(turn(.5),{pos:[1,1],heading:0});
assert.deepEqual(turn(.875),{pos:[1.5,2],heading:90});
const reverse=routeMotion([1,0],[[2,0]],[1,0],0);
assert.deepEqual(reverse(.5),{pos:[2,0],heading:270});
assert.deepEqual(reverse(1).pos,[1,0]);
const parallel=markerLayout([{pos:[0,0],speed:40,heading:90},{pos:[0,17],speed:40,heading:270}],(x,y)=>[x,y],true);
assert.equal(parallel[0].y,0);
console.log("Corner, U-turn and parallel-road checks passed");
