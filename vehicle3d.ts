// Local axes in screen-scale model units: right, forward, up.
// Draw only visible faces, back to front. No WebGL context per marker.
export function drawVehicle(ctx: CanvasRenderingContext2D, id:string, yaw:number, pitch:number) {
  const a=yaw*Math.PI/180, b=pitch*Math.PI/180;
  const c=Math.cos(a), s=Math.sin(a), cp=Math.cos(b), sp=Math.sin(b);
  const truck=id.startsWith("TRK"), ambulance=id.startsWith("AMB");
  const body=ambulance?"#f6fcff":truck?"#7687ef":"#b68bfa";
  const side=ambulance?"#a3c5d3":truck?"#37469b":"#7846bc";
  const accent=ambulance?"#ed2844":truck?"#c4d0ff":"#e1cbff";
  type V=[number,number,number];
  const project=([x,y,z]:V)=>[x*c+y*s, (x*s-y*c)*cp-z*sp];
  ctx.setTransform(2,0,0,2,52,58);
  ctx.clearRect(-26,-29,52,52);
  function face(points:V[],color:string) {
    ctx.beginPath();
    for(const v of points){const [x,y]=project(v);ctx.lineTo(x,y);}
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  }
  function box(x:number,y:number,z:number,w:number,l:number,h:number,roof:string,wall:string,end=wall){
    const X=x+w,Y=y+l,Z=z+h;
    const nearX=s>0?X:x,nearY=c>0?y:Y;
    if(sp>0){
      face([[nearX,y,z],[nearX,Y,z],[nearX,Y,Z],[nearX,y,Z]],wall);
      face([[x,nearY,z],[X,nearY,z],[X,nearY,Z],[x,nearY,Z]],end);
    }
    face([[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]],roof);
  }
  // Contact shadow and axles.
  ctx.fillStyle="#08152766";ctx.beginPath();
  ctx.ellipse(1,2,18,9,Math.atan2(-c*cp,s),0,2*Math.PI);ctx.fill();
  for(const axle of [-11,9]) for(const x of [-9,6])
    box(x,axle-2.8,0,3,5.6,5,"#263347","#101929");
  box(-8,-16,2,16,32,3,"#48556b","#1f2b40");
  box(-8,-15.7,5,16,31.4,3,body,side,side);
  const cabin=()=>{
    box(-7.8,5,8,15.6,8,4,"#244765","#102d48","#102d48");
    face([[-7.8,13,8],[7.8,13,8],[7.8,10,13],[-7.8,10,13]],"#224867");
    face([[-6,12.5,8.7],[2,12.5,8.7],[-2,10.4,12.3],[-6,10.4,12.3]],"#6096b5");
    box(-7.7,4,12,15.4,6,1,body,side);
    for(const x of [-7,4]) box(x,15,5,3,1,2,"#fff6b2","#fff6b2");
  };
  const cargo=()=>{
    const height=truck?16:14;
    box(-8,-16,7,16,20,height-7,body,side,truck?"#4b5cae":side);
    for(const x of [-8.1,7.8]) box(x,-16,8,.3,20,2,accent,accent);
    if(ambulance){
      box(-2,-12,height,4,12,.25,accent,accent);
      box(-6,-8,height,12,4,.25,accent,accent);
      for(const x of [-6,0]) box(x,2,height,6,2,1,x?"#ff3557":"#158dff","#405475");
    }else for(const x of [-5,-2,1,4]) box(x,-14,height,1,16,.35,accent,side);
    if(c>0) for(const x of [-7,4]) box(x,-16.2,5,3,.4,2,"#ff4149","#ff4149");
  };
  if(c>0){cabin();cargo();}else{cargo();cabin();}
}
