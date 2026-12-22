'use strict';
// Both station meshes have the large chamber on +Y, both spires on +Z.
// Undo the map's foreshortening to recover the sunward yaw in the ecliptic.
function stationAngles(b){
  return [-Math.PI/2-eclipticPhase(b),elevation,vertical?-Math.PI/2:0];
}
function launchAngles(){
  const [u,v,h]=cycle.vector;
  const d=project(u,v,h);
  const sight=d.depth;
  const age=max(0,sim.t-1);
  return [Math.asin(clamp(sight,-1,1))+.17*sin(age*.041),
    .13*sin(age*.037),Math.PI-Math.atan2(d.y,d.x)+age*.008];
}
function localPoint(b,m,x,y,z){
  return {x:b.x+b.r*(m[0]*x+m[3]*y+m[6]*z),y:b.y-b.r*(m[1]*x+m[4]*y+m[7]*z),
    depth:b.depth+b.r*(m[2]*x+m[5]*y+m[8]*z)};
}
// Synchronous polar orbit. +Z looks inward, +Y follows the tangent. Extract
// the renderer's yaw, pitch and roll before the optional focus rotation.
function deepAngles(){
  const p=deepPoint(deepPosition(sim.t)),q=deepPoint(deepPosition(sim.t+deepSatellite.period/4));
  const xDepth=(q.x*p.y-q.y*p.x)/hypot(q.x,q.y,q.depth);
  return [Math.atan2(-xDepth,-p.depth),Math.atan2(q.depth,hypot(q.x,q.y)),Math.atan2(-q.x,-q.y)];
}
function navigationLight(c,b){
  const m=b.frame,r=b.sr/modelMetres.deep;
  const position=localPoint({...b,r:b.r/modelMetres.deep},m,...deepBeacon);
  const point=screenPoint(position);
  if(!point.visible)return;
  const lamp={x:point.sx,y:point.sy};
  const pulse=pow(.5+.5*cos(TAU*sim.t),8);
  // Keep the locator visible at subpixel sizes, but don't shine the
  // close-up halo through the housing when looking up from the array.
  const visibility=m[5]<0?smooth(.62,.91,hypot(m[3],m[4])):1;
  const alpha=b.brightness*mix(1,visibility,smooth(8,40,b.sr));
  if(scene3D.accelerated){
    const z=(originDepth+position.depth*scale)/point.w;
    scene3D.beacon(point.sx,point.sy,z,r,pulse,alpha);
    return;
  }
  c.save();c.globalCompositeOperation='lighter';
  c.globalAlpha=alpha;
  halo(c,lamp.x,lamp.y,max(10,.78*r),'#ff2436',.15+.79*pulse);
  halo(c,lamp.x,lamp.y,max(4,.24*r),'#ff3930',.42+.55*pulse);
  circle(c,lamp.x,lamp.y,max(1.6,.055*r),pulse>.4?'#ffd3bb':'#ec413b');
  c.restore();
}
// A ballistic departure in the launch frame. Retain this frame after
// separation so that the orbital motion does not pull the probe back.
function launchState(b){
  const [azimuth,elevation,roll]=launchAngles();
  const selected=sim.focus==='probe'&&!options.orbitFocus;
  const yaw=selected?inspect.yaw:0,pitch=selected?inspect.pitch:0;
  const basis=scene3D.cameraBasis(azimuth+yaw,elevation+pitch,roll);
  const socket=localPoint(b,basis,.706,-.18,-.31);
  const g=byId.giant,t=sim.t;
  const fall=clamp((t-.65)/7);
  const f=fall*fall;
  const tracking={x:mix(socket.x,g.x,f)+sin(Math.PI*fall)*b.r,
    y:mix(socket.y,g.y,f)+sin(Math.PI*fall)*b.r*.37,depth:mix(socket.depth,g.depth,f)};
  const separation=hypot(tracking.x-g.x,tracking.y-g.y)/g.r;
  const impact=fall>0?1-smooth(0,.16,abs(separation-.985)):0;
  const [u,v,h]=cycle.vector;
  const d=inView(project(u,v,h));
  const bore=scene3D.cameraBasis(azimuth-.17*sin(max(0,t-1)*.041)+yaw,pitch,roll-max(0,t-1)*.008);
  const dx=selected?-bore[0]:d.x,dy=selected?bore[1]:d.y;
  const age=max(0,t-.36);
  const travel=age*56;
  // Freeze the launch point in system space once the probe is clear.
  const center=inView(orbitPoint(g.track,orbitalAngle(orbits.giant,.36)));
  const offset=inView(satelliteOffset(orbitalAngle(satellites.probe,.36),b.orbit));
  const free=smooth(0,1.5,age);
  const px=mix(b.x,center.x+offset.x,free);
  const py=mix(b.y,center.y+offset.y,free);
  const scout={x:px+dx*(b.r+travel),y:py+dy*(b.r+travel),
    depth:mix(b.depth,center.depth+offset.depth,free)+(selected?-bore[2]:d.depth)*(b.r+travel)};
  return {basis,scout,tracking,dx,dy,age,fall,separation,impact};
}
function drawLaunchMeshes(b,dim){
  if(sim.t>45)return;
  const s=launchState(b),r=b.r*scale,t=sim.t;
  if(s.separation>.85&&s.fall<1){
    const p=s.tracking,f=smooth(.85,1.08,s.separation);
    scene3D.draw('tracker',originX+p.x*scale,originY+p.y*scale,r*(22/modelMetres.probe)*f,t*1.15,t*.51,t*.22,[.38,.63,.67],dim,0,0,1,originDepth+p.depth*scale);
  }
  if(t>=.36){
    const p=s.scout;
    const dir=focusRotation?project(...cycle.vector):s;
    const x=dir.dx??dir.x,y=dir.dy??dir.y;
    scene3D.draw('scout',originX+p.x*scale,originY+p.y*scale,r*(modelMetres.scout/modelMetres.probe)*(1-smooth(19,45,t)),
      Math.acos(clamp(hypot(x,y))),0,-Math.atan2(y,x),[.44,.78,.46],dim,0,0,1,originDepth+p.depth*scale);
  }
}
function launchLight(c,b){
  if(sim.t>45)return;
  const state=launchState(b),{dx,dy,age,impact,basis}=state;
  const scout=screenPoint(state.scout),tracking=screenPoint(state.tracking);
  const r=b.sr;
  c.save();c.globalCompositeOperation='lighter';
  const flash=smooth(.015,.36,sim.t)*(1-smooth(.36,1.24,sim.t))*(1-.48*smooth(30,110,b.sr));
  if(flash){
    const muzzle=screenPoint(localPoint(b,basis,-.95,0,0));
    halo(c,muzzle.sx,muzzle.sy,2.7*r,'#8042ff',flash*.8);
    halo(c,muzzle.sx,muzzle.sy,1.8*r,'#d7c4ff',flash);
  }
  if(sim.t>=.36&&scout.visible){
    const r=b.r*scale/scout.w,len=min(age*56,126)*hypot(dx,dy)*scale/scout.w;
    const glow=(1-smooth(1,24,age)*.74)*(1-smooth(24,44,age));
    c.save();c.translate(scout.sx,scout.sy);c.rotate(Math.atan2(dy,dx));
    c.globalAlpha*=glow;
    const plume=c.createLinearGradient(-max(.01,len),0,0,0);
    plume.addColorStop(0,'#7134ff00');plume.addColorStop(.68,'#8445ffa6');plume.addColorStop(1,'#d2baff');
    const width=max(.9,r*.055),radius=max(12,r*.94);
    c.fillStyle=plume;c.beginPath();c.moveTo(-len,0);c.lineTo(0,-width);c.lineTo(0,width);c.fill();
    // Once the mesh is resolved, let its individual lights take over.
    c.globalAlpha*=1-.83*smooth(45,170,r);
    halo(c,0,0,radius,'#7227ff',.9);
    halo(c,0,0,radius*.46,'#ae79ff',1);circle(c,0,0,max(1.15,r*.026),'#f3eaff');
    c.restore();
  }
  if(age>0&&age<5){
    c.globalAlpha*=.87*(1-smooth(.65,4.7,age));
    const spread=1-Math.exp(-age*.92);
    for(let i=0;i<24;i++){
      const [u,v,w]=debris[i],a=u*TAU;
      const distance=spread*(.46+v*1.63)*r;
      const x=b.sx+cos(a)*distance,y=b.sy+sin(a)*distance;
      const l=r*(.027+w*.086)*(1-spread*.64),k=l*.22;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+cos(a)*l,y+sin(a)*l);
      c.lineTo(x+cos(a+.83)*k,y+sin(a+.83)*k);c.closePath();
      c.fillStyle=w>.72?'#ded6ff':'#d4aa74';c.fill();
      if(w>.76)halo(c,x,y,r*.091,'#9862ff',.47);
    }
  }
  if(impact&&tracking.visible)halo(c,tracking.sx,tracking.sy,r,'#83ffed',impact*.87);
  c.restore();
}
function crustBasis(){
  const local=sim.focus==='brittle'&&!options.orbitFocus;
  const [y,x,z]=surfaceAngles('brittle');
  return scene3D.cameraBasis(y+(local?inspect.yaw:0),x+(local?inspect.pitch:0),z);
}
function impacts(c){
  const b=byId.brittle,lamp=byId.lantern;
  for(const g of cycle.events){
    const age=sim.t-g.hit;
    if(age< -6||age>1.9)continue;
    const m=crustBasis(),[i,j,k]=g.center;
    const front=m[2]*i+m[5]*j+m[8]*k>0;
    const p=localPoint(b,m,...g.center);
    const f=clamp(1+age/6),rise=sin(f*Math.PI);
    const x=mix(lamp.x,p.x,f)+rise*b.r*g.turn;
    const y=mix(lamp.y,p.y,f)-rise*b.r*.64;
    if(!front&&hypot(x-b.x,y-b.y)<b.r)continue;
    const power=1-smooth(.15,1.9,age);
    const point=screenPoint({x,y,depth:mix(lamp.depth,p.depth,f)});
    if(!point.visible)continue;
    const r=b.r*scale/point.w;
    halo(c,point.sx,point.sy,r*(age>0?.51:.24),'#ff621d',power*.8);
    if(age<.25)circle(c,point.sx,point.sy,r*.044,'#ffe2a3');
  }
}
function whiteFlash(c,b){
  for(const g of cycle.events){
    const age=sim.t-g.arrival;
    if(age<0||age>2.1)continue;
    const f=age/2.1;
    halo(c,b.sx,b.sy,b.sr*(1+f*1.55),'#ace2ff',.45*(1-f));
    c.save();c.globalAlpha*=(1-f)*.76;
    path(c,b.sx,b.sy,b.sr*(.57+.62*f),b.sr*(.57+.62*f),'#c3ebff',max(.75,b.sr*.012));
    c.restore();
  }
}
// These vectors are taken from the same model-to-camera transform used for
// the mesh. Canvas Y is inverted and positive depth faces the observer.
const focusAxes=[];
function recordAxis(id,x,y,r,m){
  if(id==='probe'||id==='sunstation')return;
  const station=id==='stranger'||id==='white';
  const i=id==='stranger'?6:3;
  focusAxes.push({id,x,y,r,station,dx:m[i],dy:-m[i+1],depth:m[i+2]});
}
let overviewLabel;
function drawAxes(c){
  if(overviewLabel===undefined)overviewLabel=screenMap.getAttribute('aria-label');
  const summary=focusAxes.map(a=>{
    const name=bodyName(twinInfo[a.id]||bodiesInfo[a.id]);
    if(options.language==='en'){
      if(a.station)return name+' rotation axis';
      return name+' rotation axis, '+(abs(a.depth)<.01?'side view':(a.depth>0?'north':'south')+' pole facing you');
    }
    if(a.station)return name+'自转轴';
    return name+'自转轴，'+(abs(a.depth)<.01?'南北极侧视':(a.depth>0?'北极':'南极')+'朝向观察者');
  }).join(tr('。','. '))||overviewLabel;
  if(screenMap.getAttribute('aria-label')!==summary)screenMap.setAttribute('aria-label',summary);
  if(!focusAxes.length||blend<.55)return;
  const pair=sim.focus==='twins',u=clamp(min(W,H)/820,.86,1.5);
  const size=(pair?12:13)*u,alpha=smooth(.55,.96,blend);
  const right=vertical?W:W*(H<=520?.56:.64),bottom=vertical?H*(H<=650?.49:.55):H;
  const labels=[];
  c.save();
  c.lineCap='round';c.lineJoin='round';
  c.textAlign='center';c.textBaseline='middle';
  c.font='600 '+size+'px "Bahnschrift","Microsoft YaHei UI",sans-serif';
  function line(x,y,tx,ty,color,dash){
    c.setLineDash(dash?[4*u,5*u]:[]);
    c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);
    c.strokeStyle='#0208109e';c.lineWidth=2.7*u;c.stroke();
    c.strokeStyle=color;c.lineWidth=1.15*u;c.stroke();
    c.setLineDash([]);
  }
  // Reserve the nearer twin's captions first when the two silhouettes cross.
  for(let i=focusAxes.length-1;i>=0;i--){
    const {x,y,r,dx,dy,depth,station}=focusAxes[i];
    const front=focusAxes[i+1];
    if(front&&hypot(x-front.x,y-front.y)<front.r*.8)continue;
    // Project both ends with the same perspective divide as the mesh.
    const slopeX=dx+(x-lens.cx)*depth*lens.invF,slopeY=dy+(y-lens.cy)*depth*lens.invF;
    const projection=hypot(slopeX,slopeY),span=r*projection;
    const endOn=span<7*u;
    const vx=endOn?1:slopeX/projection,vy=endOn?0:slopeY/projection;
    const pole=sign=>{
      const distance=sign*r/max(.08,1-sign*depth*r*lens.invF);
      return [x+distance*slopeX,y+distance*slopeY];
    };
    c.globalAlpha=alpha*.69;
    line(...pole(-1),...pole(1),'#e5f3fa',true);
    for(const sign of (depth<0?[1,-1]:[-1,1])){
      const north=sign===1,near=depth*sign>=0;
      const color=station?'#e1edf2':north?'#ffb46c':'#8ad9ff';
      const [px,py]=pole(sign);
      const ax=sign*vx,ay=sign*vy;
      const projectedSpan=hypot(px-x,py-y);
      const extension=min(max(r,projectedSpan)+18*u,projectedSpan+(pair?17:42)*u);
      const ex=x+ax*extension,ey=y+ay*extension;
      c.globalAlpha=alpha*(near?1:.81);
      line(px,py,ex,ey,color,!near);
      // Near and far poles coincide when looking down the axis. The far
      // ring surrounds the near dot and their labels go to opposite sides.
      const radius=(endOn&&!near?7:4)*u;
      circle(c,px,py,radius+1.4*u,'#060e19');
      circle(c,px,py,radius,color);
      if(!near)circle(c,px,py,radius-1.6*u,'#081420');
      if(station)continue;
      const text=pair?(north?'N':'S'):(north?tr('N 北极','N North Pole'):tr('S 南极','S South Pole'));
      const w=c.measureText(text).width/2+4*u,h=size*.76;
      const lx=clamp(ex+ax*(w+3*u),w+5,right-w-5);
      let ly=clamp(ey+ay*(h+3*u),h+5,bottom-h-5);
      for(const a of labels){
        if(abs(lx-a.x)<w+a.w&&abs(ly-a.y)<2*h){
          ly=a.y+(a.y+2*h<bottom-h-5?2:-2)*h;
        }
      }
      labels.push({x:lx,y:ly,w});
      c.lineWidth=3.4*u;c.strokeStyle='#020810eb';c.strokeText(text,lx,ly);
      c.fillStyle=color;c.fillText(text,lx,ly);
    }
  }
  c.restore();
}
function markTower(c){
  const g=cycle.events.find(g=>g.tower),b=byId[sim.focus];
  const white=sim.focus==='white',i=(g.id+(white?120:0))*16;
  const poses=cycle.poses;
  if(!poses[i+15])return;
  // Project the same pivot as the vertex shader so the brackets follow
  // the actual moving tower when the inspection camera is rotated.
  const [u,v,w]=g.center;
  const xyz=[0,1,2].map(j=>u*poses[i+j]+v*poses[i+4+j]+w*poses[i+8+j]+poses[i+12+j]);
  const m=white?scene3D.cameraBasis(view.yaw+(options.orbitFocus?0:inspect.yaw),
    .12+view.pitch+(options.orbitFocus?0:inspect.pitch),0):crustBasis();
  const p=screenPoint(localPoint(b,m,...xyz));
  if(!p.visible)return;
  const r=clamp(g.bound*b.r*scale/p.w*hypot(poses[i],poses[i+1],poses[i+2])+7,14,112);
  c.save();c.translate(p.sx,p.sy);
  c.lineWidth=1.5;c.strokeStyle='#ffc183';
  for(let j=0;j<4;j++){
    const a=(j+.5)*TAU/4;
    c.beginPath();c.arc(0,0,r,a-.24,a+.24);c.stroke();
  }
  c.restore();
}
