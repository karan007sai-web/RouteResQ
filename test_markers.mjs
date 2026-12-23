import assert from "node:assert/strict";
import {markerLayout} from "./markerLayout.ts";

for(const world of [true,false]) for(const rotation of [0,.42,Math.PI/2,2.7]){
  const c=Math.cos(rotation), s=Math.sin(rotation);
  const project=(x,y)=>[150*(c*x-s*y),-90*(s*x+c*y)];
  for(const heading of [0,45,90,170,270]){
    const a=heading*Math.PI/180;
    const car=(t,dir)=>({pos:[t*dir*Math.sin(a),t*dir*Math.cos(a)],speed:48,heading:heading+(dir===1?0:180)});
    for(const t of [-.12,0,.12]){
      const cars=[car(t,1),car(t,-1)];
      const [u,v]=markerLayout(cars,project,world);
      assert.ok(Math.hypot(u.x-v.x,u.y-v.y)>=(world?29:37));
      assert.notEqual(u.labelBelow,v.labelBelow);
      assert.deepEqual(cars[0],car(t,1));
    }
    const solo=markerLayout([car(0,1)],project,world)[0];
    assert.equal(Math.abs(solo.x)+Math.abs(solo.y),0);
  }
}
console.log("Oncoming marker checks passed");
