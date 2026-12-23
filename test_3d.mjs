import assert from "node:assert/strict";
import {mapPlane} from "./mapPlane.ts";
import {drawVehicle} from "./vehicle3d.ts";
import {markerLayout} from "./markerLayout.ts";

let maxError=0,calls=0;
for(const lat of [12.97,19.08,51.5]) for(const angle of [0,.4,2.1]) for(const pitch of [0,.6,1.04]){
  const lng=77.59;
  const merc=y=>Math.log(Math.tan(Math.PI/4+y*Math.PI/360));
  const project=([east,north])=>{
    const dx=(east-lng)*22000,dy=(merc(north)-merc(lat))*1260507;
    const x=dx*Math.cos(angle)-dy*Math.sin(angle),y=dx*Math.sin(angle)+dy*Math.cos(angle);
    const w=1+y*Math.sin(pitch)/800;
    return {x:640+x/w,y:370-y*Math.cos(pitch)/w};
  };
  const fast=mapPlane([lng,lat],coord=>{calls++;return project(coord)});
  for(let i=0;i<1000;i++){
    const x=Math.sin(i)*7, y=Math.cos(i*.67)*6;
    const ref=project([lng+x*150/(111320*Math.cos(lat*Math.PI/180)),lat+y*150/111000]);
    const p=fast(x,y);
    maxError=Math.max(maxError,Math.hypot(p[0]-ref.x,p[1]-ref.y));
  }
  const cars=[0,180].map(heading=>({pos:[0,0],speed:45,heading}));
  const [a,b]=markerLayout(cars,fast,true,true);
  assert.ok(a.compact && b.compact);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>19.9);
}
assert.ok(maxError<.01);
assert.equal(calls,27*5);
console.log({points:27000,calls,maxError});
const ctx={setTransform(){},clearRect(){},beginPath(){},ellipse(){},closePath(){},fill(){},
 lineTo(x,y){assert.ok(x>=-26&&x<=26&&y>=-29&&y<=23)}};
for(const id of ["AMB-01","TRK-02","VAN-05"]) for(let yaw=0;yaw<360;yaw+=2)
 for(let pitch=0;pitch<=60;pitch+=5) drawVehicle(ctx,id,yaw,pitch);
console.log("All model vertices fit the marker canvas");
