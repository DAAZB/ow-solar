'use strict';
const $=id=>document.getElementById(id);
const screenMap=$('scene'),ctx=screenMap.getContext('2d');
const options={ language:'zh-CN',labels:true,orbits:true,poles:false,focusFront:false,realScale:true,inverted:true,orbitFocus:true,autoHide:false,level:30,light:80 };
const sim={ t:0, speed:1, paused:matchMedia('(prefers-reduced-motion: reduce)').matches, moon:3,
  inspectScout:false, transparency:0, photo:false, followTower:false, inside:false, interior:false, focus:null, hover:null, fps:30, skipped:false };
const view={ yaw:0,pitch:0,z:1,dx:0,dy:0 };
const goal={...view};
let W,H,dpr,unit,tilt,vertical,base,originX,originY,scale,blend=0;
let bodies=[],byId={};
const tr=(zh,en)=>options.language==='en'?en:zh;
const bodyName=info=>tr(info[0],info[1]);
const bodiesInfo={
  sun:['太阳','The Sun','从木炉星看去，太阳每天都从松林背后升起。今天的阳光似乎比平时更红。',
    'Every morning on Timber Hearth, the Sun rises behind the pines. Today its light seems a little redder.'],
  sunstation:['太阳站','Sun Station','在离太阳这么近的地方，挪麦人为什么还要建一座空间站？',
    'Why would the Nomai build a station so close to the Sun?'],
  twins:['沙漏双星','Hourglass Twins','一颗满是沙丘，一颗遍布峡谷。隔一会儿再来看看，两边的地貌还和刚才一样吗？',
    'Dunes cover one twin and canyons cut through the other. Come back in a few minutes. What’s changed?'],
  timber:['木炉星','Timber Hearth','松林和间歇泉环绕着陨石坑里的小村庄。天文台上方，发射台伸出树梢。这里是哈斯人的家园。',
    'Pines and geysers surround a village in a crater. Above the observatory, a launch pad rises past the treetops. This is home.'],
  rock:['废岩星','The Attlerock','木炉星的灰色卫星。埃斯克守着北极附近的哨站，偶尔能从这里听见其他旅行家的乐声。',
    'Esker keeps watch near the north pole of Timber Hearth’s gray moon. Sometimes you can hear the other travelers playing.'],
  brittle:['碎空星','Brittle Hollow','脚下的岩层不时传来闷响。透过深深的裂缝，能望见几座倒悬的建筑。',
    'The rock rumbles beneath your feet. Through deep cracks you can see buildings hanging upside down.'],
  lantern:['空心灯','Hollow’s Lantern','这颗小卫星上几乎找不到落脚的地方。火山接连喷发，映亮了邻近的碎空星。',
    'There’s barely room to land on this moon. One eruption after another lights up Brittle Hollow.'],
  giant:['深巨星','Giant’s Deep','绿色云层下，海面上游走着一道道水龙卷。风暴靠近时，留意岛屿的动静。',
    'Waterspouts roam the ocean below the green clouds. Watch the islands when a cyclone draws near.'],
  probe:['轨道探测炮','Orbital Probe Cannon','木炉星的清晨，深巨星旁划过一道紫光。沿着那道光望去，能看见多远？',
    'At dawn on Timber Hearth, a violet streak flashes past Giant’s Deep. How far can you follow it?'],
  dark:['黑棘星','Dark Bramble','几块巨大的冰壳之间，荆棘一直伸进浓雾深处。那里偶尔会透出一点微光。',
    'Between slabs of ice, thorns reach deep into the fog. Now and then a faint light shines through.'],
  comet:['闯入者','The Interloper','这颗彗星沿一条狭长的轨道掠过太阳。不妨在它最靠近太阳时，再看一眼冰面。',
    'This comet sweeps past the Sun in a long, narrow orbit. Watch the ice as it passes closest to the Sun.'],
  quantum:['量子卫星','Quantum Moon','旅行家们都见过这颗灰色卫星。可说起它绕着哪颗行星转，大家的答案却不一样。',
    'Every traveler has seen this gray moon. Ask which planet it orbits and you’ll get a different answer each time.'],
  white:['白洞站','White Hole Station','在星系边缘，一座小小的空间站伴着耀眼的白光。周围漂着的岩石看起来有些眼熟。',
    'A small station floats beside a brilliant light at the edge of the system. Those rocks look familiar.'],
  deep:['深空卫星','Deep Space Satellite','这颗导航卫星沿垂直于黄道面的轨道绕太阳飞行。哈斯人用它拍下的照片绘制星图。',
    'This satellite orbits the Sun at right angles to the other orbits. The Hearthians used its photos to make their map.'],
  stranger:['陌生者号','The Stranger','河流沿着环形世界的内壁蜿蜒。从岸边抬起头，就能看见头顶另一片陆地上的屋舍。',
    'A river winds along the inside of a ring. From the bank, look up to see houses on the land overhead.']
};
const twinInfo={
  ash:['灰烬双星','Ash Twin','等沙面下降，几座高塔便会露出来。仔细看看，塔顶的轮廓像什么？',
    'As the sand recedes, towers emerge. What do the shapes on their roofs remind you of?'],
  ember:['余烬双星','Ember Twin','深峡谷切开了红色岩层。沿着谷壁，能找到几处洞口？',
    'Deep canyons cut through the red rock. How many cave entrances can you spot along the walls?']
};
const groupId=id=>id==='ash'||id==='ember'?'twins':id;
const anomaly=['遮日异常','Solar Anomaly','深空卫星拍到了一片没有星光的圆形阴影。星图上似乎没有对应的天体。',
    'The satellite caught a round, starless shadow. Nothing on the map seems to match it.'];
const scoutInfo=['挪麦探测器','Nomai Probe','飞出星图边缘以后，它还会遇到什么？',
  'What will it find beyond the edge of the map?'];
const inspect={yaw:0,pitch:0,zoom:1};
// Browsing radii only affect the illustration. Orbital phase is identical
// in both views, including after a seek or a switch during an event.
const primary=[
  ['twins',222,17,'#ff9b61'],
  ['timber',326,32,'#72cee7'],
  ['brittle',435,37,'#b3a5f3'],
  ['giant',545,49,'#66e2bc'],
  ['dark',654,46,'#8fbcdf']
];
const moons=[
  ['rock','timber',72,10,'#ced3d7'],
  ['lantern','brittle',79,12,'#ff8451'],
  ['probe','giant',108,17,'#eacab0']
];
const display=(metres,diagram)=>options.realScale?metres/metresPerUnit:diagram;
const bodySize=(id,diagram)=>display(modelMetres[id],diagram);
const minor=new Set(['rock','lantern','probe','sunstation']);
function resize(){
  W=innerWidth;H=innerHeight;dpr=min(devicePixelRatio||1,2,4096/max(W,H));
  screenMap.width=Math.round(W*dpr);screenMap.height=Math.round(H*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingQuality='high';
  vertical=W<=H*.91;
  const long=vertical?H*.87:W,short=vertical?W:H;
  unit=min(long/1450,short/655);
  base=clamp(short/long*(vertical?.95:.91),.423,.82);
}
function project(x,y,h=0){
  const u=x*cos(view.yaw)-y*sin(view.yaw);
  const z=x*sin(view.yaw)+y*cos(view.yaw),c=sqrt(1-tilt*tilt);
  const v=z*tilt-h*c,depth=z*c+h*tilt;
  return vertical?{x:-v,y:u,depth}:{x:u,y:v,depth};
}
function orbitPoint(r,a){return project(r*cos(a),r*sin(a))}
// Same polar plane in both modes. Fit the full height of the diagram
// orbit in the short dimension without flattening it onto the ecliptic.
function deepPoint([x,h,z]){
  const k=display(deepSatellite.r,.43*min(W,H)/unit)/deepSatellite.r;
  return project((x*cos(mapAngle)+z*sin(mapAngle))*k,(x*sin(mapAngle)-z*cos(mapAngle))*k,h*k);
}
function cometPoint(e){
  const a=options.realScale?interloper.a/metresPerUnit:371;
  const ecc=options.realScale?interloper.e:.729;
  const x=a*(cos(e)-ecc),y=a*sqrt(1-ecc*ecc)*sin(e);
  return project(x*cos(mapAngle)-y*sin(mapAngle),x*sin(mapAngle)+y*cos(mapAngle));
}
function satelliteOffset(a,r){
  if(options.realScale)return orbitPoint(r,a);
  const s=r*sin(a+view.yaw);
  return {x:r*cos(a+view.yaw),y:s*.9,depth:s*sqrt(1-.9**2)};
}
// Proxy_HGT places Ember on +Z, Ash on -Z. The baked vertices already
// include TowerTwin_Body's 90° turn. This frame follows the sand, while
// the two surfaces start in that frame and then spin independently.
function twinFrame(t){
  return [-Math.PI/2-orbitalAngle(satellites.twins,t)-view.yaw,Math.asin(tilt),vertical?-Math.PI/2:0];
}
// Apply the same orbital plane to the mesh and its centre. The extra
// inclination of diagram moons is only used on their expanded tracks.
function surfaceAngles(id,t=sim.t){
  if(twinInfo[id]){
    const angles=twinFrame(0);
    angles[0]+=surfaceLongitude(id,t);
    return angles;
  }
  const expanded=!options.realScale&&(id==='rock'||id==='lantern');
  return [surfaceLongitude(id,t)-view.yaw,Math.asin(expanded?.9:tilt),vertical&&!expanded?-Math.PI/2:0];
}
// Work in the overview's frame until clearance and orbit placement are done.
// Canvas Y points down, whereas the model matrices use Y up.
let focusRotation=null;
function inView(p){
  if(!focusRotation)return p;
  const [x,y,depth]=scene3D.rotate(focusRotation,[p.x,-p.y,p.depth||0]);
  return {x,y:-y,depth};
}
function orientScene(){
  const orbit=sim.focus&&options.orbitFocus&&(sim.focus!=='stranger'||sim.inside);
  focusRotation=orbit&&(inspect.yaw||inspect.pitch)?scene3D.basis(inspect.yaw,inspect.pitch,0):null;
  if(!focusRotation)return;
  const pair=byId.twins;
  for(const b of Object.values(byId)){
    b.original={x:b.x,y:b.y,depth:b.depth};
    Object.assign(b,inView(b));
    if(b.station)b.station=inView(b.station);
    if(b.id==='comet')b.onOrbit=inView(b.onOrbit);
  }
  pair.ashNear=pair.ash.depth>pair.ember.depth;
}
function sightDepth(r,a){
  return r*sin(a+view.yaw)*sqrt(1-tilt*tilt);
}
function add(id,p,r,color,depth=0){
  const b={id,x:p.x,y:p.y,r,color,depth};
  bodies.push(b);byId[id]=b;return b;
}
// Conservative silhouette bounds, in units of each model's display radius.
// The twin envelope includes the distance from its barycentre to each member.
const outline={sun:1,twins:2.96,timber:1.36,brittle:1.26,giant:1.24,dark:1.28,
  hole:.65,rock:1.30,lantern:1.37,probe:1.62,quantum:1.01,sunstation:1.16,white:3.05,comet:1.84,deep:1.04};
const clearance=5;
const minTilt=.4;
function footprint(b){
  const offset=b.id==='comet'?.8*b.r*b.tailScale:0;
  return {x:b.x+offset*cos(b.heading||0),y:b.y+offset*sin(b.heading||0),r:b.r*outline[b.id]};
}
// A primary and its satellites scale together at conjunction. Project the
// whole group onto the line between barycentres to find the facing edges.
// This keeps satellites on their ellipses, even when two orbits nearly touch.
function fitGroups(groups){
  function reach(group,u,v){
    let r=0;
    for(const b of group.members){
      const p=footprint(b),dx=p.x-group.center.x,dy=p.y-group.center.y;
      r=max(r,dx*u+dy*v+outline[b.id]*b.r);
    }
    return r;
  }
  for(let i=1;i<groups.length;i++)for(let j=0;j<i;j++){
    const a=groups[i],b=groups[j];
    if(a.comet&&j===0&&sim.t>=1183)continue;
    const x=b.center.x-a.center.x,y=b.center.y-a.center.y,d=hypot(x,y);
    const k=(d-clearance)/(reach(a,x/d,y/d)+reach(b,-x/d,-y/d));
    a.factor=min(a.factor,k);
    b.factor=min(b.factor,k);
  }
  for(const {center,members,factor} of groups)for(const b of members){
    b.r*=factor;
    b.x=center.x+(b.x-center.x)*factor;
    b.y=center.y+(b.y-center.y)*factor;
    if(b.orbit){
      b.depth=center.depth+(b.depth-center.depth)*factor;
      b.orbit*=factor;
    }
  }
}
// Place a small body at the nearest free point on an exclusion circle.
// In a crowded passage the nearest point may be an intersection of two arcs.
function separate(b,placed,previous,decay,entry=0){
  const disc=footprint(b);
  const dx=disc.x-b.x,dy=disc.y-b.y;
  const x=disc.x+(previous?.shiftX||0)*decay,y=disc.y+(previous?.shiftY||0)*decay;
  const obstacles=placed.map((p,i)=>({x:p.x,y:p.y,r:(p.r+disc.r+clearance)*(i?1:1-entry)}));
  let best=Infinity,bx=x,by=y;
  function candidate(cx,cy){
    const cost=(cx-x)**2+(cy-y)**2;
    if(cost>=best)return;
    for(const p of obstacles)if((cx-p.x)**2+(cy-p.y)**2<p.r*p.r-.0001)return;
    best=cost;bx=cx;by=cy;
  }
  candidate(x,y);
  if(best>0)for(let j=0;j<obstacles.length;j++){
    const p=obstacles[j],dist=hypot(x-p.x,y-p.y);
    if((dist-p.r)**2>=best)continue;
    const theta=Math.atan2(y-p.y,x-p.x);
    candidate(p.x+p.r*cos(theta),p.y+p.r*sin(theta));
    for(let k=0;k<j;k++){
      const q=obstacles[k],d=hypot(q.x-p.x,q.y-p.y);
      if(d>p.r+q.r||d<=abs(p.r-q.r))continue;
      const u=(q.x-p.x)/d,v=(q.y-p.y)/d;
      const a=(d*d+p.r*p.r-q.r*q.r)/(2*d),h=sqrt(max(0,p.r*p.r-a*a));
      candidate(p.x+a*u-h*v,p.y+a*v+h*u);
      candidate(p.x+a*u+h*v,p.y+a*v-h*u);
    }
  }
  b.shiftX=bx-disc.x;b.shiftY=by-disc.y;
  b.x=bx-dx;b.y=by-dy;
}
let lastLayout;
function layout(){
  const previous=byId;
  bodies=[];byId={};
  tilt=clamp(base+view.pitch,minTilt,.99);
  const t=sim.t;
  const radius=display(sunMetres(t),sunMetres(t)*.03);
  add('sun',{x:0,y:0},radius,'#ffad50');
  for(const [id,browse,size,color] of primary){
    const orbit=orbits[id],r=display(orbit.r,browse),a=orbitalAngle(orbit);
    const b=add(id,orbitPoint(r,a),bodySize(id,size),color,sightDepth(r,a));
    b.angle=a;b.track=r;
  }
  const groups=bodies.map(center=>({center,members:[center],factor:1}));
  if(t<schedule.station){
    const a=orbitalAngle(orbits.sunstation);
    const r=display(orbits.sunstation.r,mix((radius+21)/.9,radius*.75,smooth(672,schedule.station,t)));
    const pos=satelliteOffset(a,r);
    const station=add('sunstation',pos,bodySize('sunstation',10),'#ffca87',options.realScale?pos.depth:0);
    station.angle=a;station.orbit=r;
    if(t>=672&&!options.realScale)station.behindSun=true;
    groups[0].members.push(station);
  }
  function satellite(id,parent,browse,size,color,orbit=satellites[id]){
    const p=byId[parent],a=orbitalAngle(orbit),r=display(orbit.r,browse);
    const offset=satelliteOffset(a,r);
    const b=add(id,{x:p.x+offset.x,y:p.y+offset.y},bodySize(id,size),color,p.depth+offset.depth);
    b.orbit=r;b.angle=a;
    groups.find(g=>g.center===p).members.push(b);
  }
  for(const moon of moons)satellite(...moon);
  if(sim.moon!==5){
    const host=primary[sim.moon][0];
    const r=quantumRadii[sim.moon];
    const masses=[1.6,3,3,21.78,3.25];
    const period=TAU*r/sqrt(masses[sim.moon]*1000);
    satellite('quantum',host,[86,116,128,166,96][sim.moon],16,'#c7b8fe',{r,initial:3.27+mapAngle,period});
  }
  // Ease a detour back onto the orbit during playback. A seek, restart or
  // camera change starts a new solution independent of the previous frame.
  const dt=sim.t-lastLayout?.t;
  const decay=dt>=0&&dt<=2.5&&lastLayout.yaw===view.yaw&&lastLayout.tilt===tilt&&lastLayout.vertical===vertical?
    Math.exp(-dt*1.45):0;
  lastLayout={t:sim.t,yaw:view.yaw,tilt,vertical};
  // Protect the fixed white-hole position before sizing the outer moons.
  const whiteAngle=Math.PI+mapAngle;
  const white=add('white',orbitPoint(display(23000,704),whiteAngle),bodySize('white',13),'#cbeaff',sightDepth(display(23000,704),whiteAngle));
  groups.push({center:white,members:[white],factor:1});
  if(t<schedule.comet){
    const {E,distance,melt}=cometState(t);
    const p=cometPoint(E),entry=options.realScale?0:smooth(1183,schedule.comet,t);
    const comet=add('comet',{x:p.x*(1-.83*entry),y:p.y*(1-.83*entry)},bodySize('comet',17),'#6bc9ff',entry?-40:p.depth);
    comet.heading=Math.atan2(p.y,p.x);
    comet.tailScale=hypot(p.x,p.y)/hypot(p.x,p.y,p.depth);
    // Synchronous rotation about the orbit normal. Rolling the model in
    // screen space would make the pole follow the apparent tail heading.
    const phase=Math.atan2(vertical?-p.x:p.y,tilt*(vertical?p.y:p.x));
    comet.angles=[-phase,Math.asin(tilt),vertical?-Math.PI/2:0];
    comet.melt=melt;comet.distance=distance;
    comet.eccentricAnomaly=E;comet.onOrbit=p;
    if(!options.realScale){
      const obstacles=groups.map(({center},i)=>i?{x:center.x,y:center.y,r:13}:footprint(center));
      separate(comet,obstacles,previous.comet,decay,entry);
      groups.push({center:footprint(comet),members:[comet],factor:1,comet:true});
    }
  }
  if(!options.realScale)fitGroups(groups);
  const sunRadius=byId.sun.r;
  const pair=byId.twins;
  const a=orbitalAngle(satellites.twins),spacing=display(satellites.twins.r,pair.r*1.67);
  const delta=orbitPoint(spacing,a);
  if(!options.realScale){
    // Expand along the actual line of centres, including depth. Flattening
    // this orbit into the screen plane used to tip the sand off the equator.
    const stretch=spacing/hypot(delta.x,delta.y);
    delta.x*=stretch;delta.y*=stretch;delta.depth*=stretch;
  }
  // The two pivots can be followed individually, but share one envelope
  // for layout, orbit drawing, and the stream of sand.
  pair.ash=byId.ash={id:'ash',x:pair.x+delta.x,y:pair.y+delta.y,depth:pair.depth+delta.depth,r:pair.r};
  pair.ember=byId.ember={id:'ember',x:pair.x-delta.x,y:pair.y-delta.y,
    depth:pair.depth-delta.depth,r:pair.r*(options.realScale?modelMetres.ember/modelMetres.ash:.955)};
  pair.ashNear=delta.depth>0;
  if(options.realScale&&sim.moon===0){
    const q=byId.quantum;
    q.x-=delta.x;q.y-=delta.y;q.depth-=delta.depth;
  }
  pair.extent=outline.twins*pair.r;
  const stationDelta=orbitPoint(display(461.815,white.r*1.79),mapAngle);
  white.station={x:white.x+stationDelta.x,y:white.y+stationDelta.y,depth:white.depth+stationDelta.depth};
  const anchor=deepPoint(deepPosition(t)),size=bodySize('deep',17);
  let symbol=size;
  if(!options.realScale){
    // Keep the satellite on its polar orbit through a projected transit.
    // Contract the enlarged diagram mesh down to just the beacon if needed.
    for(const b of bodies){
      const p=footprint(b),gap=hypot(anchor.x-p.x,anchor.y-p.y)-p.r-clearance;
      symbol=min(symbol,max(0,gap/outline.deep));
    }
  }
  const deep=add('deep',anchor,mix(symbol,size,blend),'#ef9582',anchor.depth);
  deep.extent=size;
  // A fixed direction above the ecliptic, accelerating away from the sun.
  const dist=display(strangerDistance(t),435+365*(strangerDistance(t)-strangerStart)/81000);
  const radial=dist*sqrt(1-strangerTilt**2);
  const s=project(radial*sin(strangerYaw),radial*cos(strangerYaw),dist*strangerTilt);
  const front=cos(view.yaw-strangerYaw)>.1;
  const sr=bodySize('stranger',sim.inside?50:34);
  if((front&&hypot(s.x,s.y)<sunRadius+sr)||sim.focus==='stranger'){
    const b=add('stranger',s,sr,'#9ef0cb',s.depth);
    b.cloaked=!sim.inside;
  }
  orientScene();
  const comet=byId.comet;
  if(comet&&(focusRotation||sim.focus==='comet')){
    const local=sim.focus==='comet'&&!options.orbitFocus;
    const initial=scene3D.basis(...comet.angles);
    if(local){
      comet.angles[0]+=inspect.yaw;comet.angles[1]+=inspect.pitch;
    }
    const m=scene3D.rotate(focusRotation,scene3D.basis(...comet.angles));
    comet.tailScale=hypot(m[0],m[1]);
    comet.heading=Math.atan2(-m[1],m[0]);
    if(local){
      comet.offsetX=.8*comet.r*(initial[0]-m[0]);
      comet.offsetY=.8*comet.r*(m[1]-initial[1]);
    }
  }
}
let tracked;
function positionCamera(){
  const follow=byId[sim.focus];
  if(follow) {
    if(tracked?.id===follow.id){
      view.dx+=(tracked.x-follow.x)*unit*view.z;
      view.dy+=(tracked.y-follow.y)*unit*view.z;
    }
    goal.z=clamp(min(W,H)*.221/(unit*(follow.extent||follow.r)),1.25,follow.id==='deep'?10000:360);
    if(sim.focus==='deep')goal.z*=1.22;
    if(sim.inside)goal.z*=1.13;
    if(sim.focus==='white')goal.z*=options.realScale?.43:.64;
    if(sim.focus==='giant')goal.z*=vertical?min(1.28,.94*H/W):clamp(.98*W/H,1,1.27);
    if(sim.focus==='probe'&&!sim.inspectScout)goal.z*=.81-.46*smooth(.45,2.2,sim.t)*(1-smooth(6.4,10,sim.t));
    if(sim.focus==='comet')goal.z*=.7;
    if(follow.cloaked)goal.z=clamp(min(W,H)*.225/(unit*byId.sun.r),1.25,14);
    if(vertical)goal.z*=.92;
    goal.z*=inspect.zoom;
    goal.dx=(vertical?0:W*(H<=520?-.2:-.115))-follow.x*goal.z*unit;
    goal.dy=(vertical?-H*(H<=650?.2:.16):0)-follow.y*goal.z*unit;
  }
  tracked=follow;
  scale=unit*view.z;
  originX=W*.5+view.dx;originY=H*.5+view.dy;
  for(const p of Object.values(byId)){
    p.sx=originX+p.x*scale;p.sy=originY+p.y*scale;p.sr=p.r*scale;
  }
}
function path(c,x,y,rx,ry,color,width,dash=[]){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);
  c.lineWidth=width;c.setLineDash(dash);c.strokeStyle=color;c.stroke();c.setLineDash([]);
}
// Project a circle's two axes with the same transform as the orbiting body.
// Restore before stroking so that the orbit keeps a constant line weight.
function orbitPath(c,x,y,r,color,width,dash=[],axes=[orbitPoint(1,0),orbitPoint(1,Math.PI/2)]){
  const [u,v]=axes.map(inView);
  c.save();c.translate(x,y);c.transform(u.x,u.y,v.x,v.y,0,0);
  c.beginPath();c.arc(0,0,r,0,TAU);c.restore();
  c.lineWidth=width;c.setLineDash(dash);c.strokeStyle=color;c.stroke();c.setLineDash([]);
}
function drawTracks(c){
  if(!options.orbits)return;
  const size=clamp(sqrt(scale),.75,1.6)/scale;
  c.save();c.globalAlpha=1-blend*.61;
  for(const [id,,,color] of primary){
    const r=byId[id].track;
    const b=byId[id],hot=groupId(sim.hover)===id||groupId(sim.focus)===id;
    const grad=c.createLinearGradient(-b.x,-b.y,b.x,b.y);
    grad.addColorStop(0,color+'3b');grad.addColorStop(1,color+(hot?'df':'a1'));
    orbitPath(c,0,0,r,grad,size*(hot?1.5:1.07));
    // A short, tapered wake follows the body.
    for(let j=0;j<24;j++){
      const a=b.angle+j*.026;
      const p=inView(orbitPoint(r,a)),q=inView(orbitPoint(r,a+.027));
      c.beginPath(); c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.strokeStyle=color;
      c.globalAlpha=.57*(1-j/24)*(1-blend);c.lineWidth=size*1.35;c.stroke();
    }
    c.globalAlpha=1-blend*.61;
  }
  const moonAxes=[satelliteOffset(0,1),satelliteOffset(Math.PI/2,1)];
  for(const [id,parent] of moons) {
    const b=byId[parent],r=byId[id].orbit;
    orbitPath(c,b.x,b.y,r,b.color+'82',size*.88,[2.4*size,3.6*size],moonAxes);
  }
  // Use the projected radius and its quadrature instead of a polyline.
  // This also keeps the path round when seen from the orbit normal.
  const deep=byId.deep;
  if(deep.sr<80){
    const hot=sim.hover==='deep'||sim.focus==='deep';
    orbitPath(c,0,0,1,deep.color+(hot?'c2':'6b'),size*(hot?1.45:1),[2.5*size,5*size],deepAxes.map(deepPoint));
  }
  if(options.realScale){
    const camera=satellites.camera,p=byId.timber,r=camera.r/metresPerUnit;
    const offset=inView(orbitPoint(r,orbitalAngle(camera)));
    orbitPath(c,p.x,p.y,r,'#95e2ff73',size*.7);
    circle(c,p.x+offset.x,p.y+offset.y,1.32*size,'#ddfff9');
  }
  if(options.realScale&&byId.quantum){
    const q=byId.quantum,r=q.orbit,host=sim.moon===0?byId.twins.ember:byId[primary[sim.moon][0]];
    orbitPath(c,host.x,host.y,r,'#c7b8fe80',size*.7,[2*size,4*size]);
  }
  if(options.realScale&&byId.sunstation){
    const r=byId.sunstation.orbit;
    orbitPath(c,0,0,r,'#ffca8780',size*.85);
  }
  if(byId.comet){
    c.beginPath();
    for(let j=0;j<=240;j++){
      const b=byId.comet,e=j*TAU/240,p=inView(cometPoint(e));
      // Blend the short projected detour into the line on either side of the nucleus.
      const weight=Math.exp((cos(e-b.eccentricAnomaly)-1)*12);
      c.lineTo(p.x+(b.x-b.onOrbit.x)*weight,p.y+(b.y-b.onOrbit.y)*weight);
    }
    c.closePath();c.lineWidth=size*.95;c.strokeStyle='#76cef27a';c.stroke();
  }
  c.restore();
}


// The orbit plane, halos and particles sit behind the depth-tested meshes.
const random=rng(6911);
const debris=Array.from({length:145},()=>[random(),random(),random(),random()]);
function drawSand(b,half,light,dim){
  const t=sim.t;
  if(t<=schedule.sandStart||t>=schedule.sandEnd)return;
  const flow=smooth(schedule.sandStart,schedule.sandStart+10,t)*smooth(0,10,schedule.sandEnd-t);
  const width=flow*satellites.twins.r*b.ash.r/(modelMetres.ash*half);
  const [yaw,pitch,roll]=twinFrame(t);
  scene3D.draw('stream',b.sx,b.sy,half*scale,yaw,pitch,roll,light,dim,0,0,width);
}
function sun(c,r){
  halo(c,0,0,r*2.9,'#d94a05',.29);
  halo(c,0,0,r*1.69,'#ff7a02',.64);
}
function tail(c,b){
  const len=options.realScale?17*3000/modelMetres.comet:clamp(28000/hypot(b.x,b.y),42,120)+120;
  const facing=b.tailScale;
  if(facing<.08)return;
  c.save();c.translate(b.offsetX||0,b.offsetY||0);c.rotate(b.heading);
  c.globalAlpha*=smooth(.08,.65,abs(facing));
  c.scale(facing*b.r/17,b.r/17);c.globalCompositeOperation='lighter';
  const visibility=c.globalAlpha;
  const g=c.createLinearGradient(0,0,len,0);
  g.addColorStop(0,'#c2edff');g.addColorStop(.14,'#42bfff76');g.addColorStop(.5,'#1673fa36');g.addColorStop(1,'#1d66ff00');
  c.fillStyle=g;c.strokeStyle=g;
  for(let i=0;i<14;i++){
    const k=i-7;
    c.globalAlpha=.115*visibility;
    c.beginPath();c.moveTo(0,-10);c.quadraticCurveTo(45,-6,len,k*5);
    c.quadraticCurveTo(67,10,0,14);c.fill();
    c.globalAlpha=.37*visibility;
    c.beginPath();c.moveTo(4,k);c.quadraticCurveTo(68,3+k*2,len,k*4+i);c.lineWidth=.36+(i%4)*.56;c.stroke();
  }
  for(const [u,v,w] of debris){
    const life=(sim.t*.16+u)%1;
    c.globalAlpha=(1-life)*.8*visibility;
    circle(c,len*life,(v-.5)*(15+life*43)+life*life*12,w*.96,'#a8eaff');
  }
  c.restore();
  halo(c,0,0,b.r*2.47,b.color,.24*abs(facing));
}
function drawBody(c,b){
  const {id,r,x,y,color}=b;
  c.save();c.translate(x,y);
  if(groupId(sim.hover)===id && !sim.focus){
    const target=byId[sim.hover];
    const d=(target.extent||target.r)+9/scale;
    c.lineWidth=1.65/scale;c.strokeStyle='#ffba73';
    for(let i=0;i<4;i++){
      const a=TAU*(i+.5)/4;
      c.beginPath();c.arc(target.x-x,target.y-y,d,a-.24,a+.24);c.stroke();
    }
  }
  if(id==='sun')sun(c,r);
  if(id==='comet')tail(c,b);
  if(id==='white')halo(c,0,0,2.6*r,'#a6d7ff',.44);
  if(id==='lantern')halo(c,0,0,2.4*r,'#ff4d1f',.58);
  if(id==='quantum'&&sim.photo)path(c,0,0,r+3,r+3,'#ffb567',1.45/scale,[6/scale,4/scale]);
  c.restore();
}
// The system uses parallel projection, so a unit sphere projects to its
// diagram radius at every depth. Only free rotation changes a local pose.
function drawModel(b,dim){
  if(b.cloaked)return;
  const selected=b.id===groupId(sim.focus);
  const local=selected&&!options.orbitFocus;
  const pose=b.original||b;
  const light=[-pose.x,pose.y+max(20,abs(pose.x)*.18),-pose.depth*.64+hypot(pose.x,pose.y)*.24];
  const length=hypot(...light);
  const direction=light.map(v=>v/length);
  if(b.id==='deep'){
    const angles=deepAngles();
    if(local){angles[0]+=inspect.yaw;angles[1]+=inspect.pitch}
    b.frame=scene3D.cameraBasis(...angles);
    if(b.sr>=1)scene3D.draw('deep',b.sx,b.sy,b.sr,...angles,direction,dim);
    return;
  }
  if(selected&&sim.inspectScout){
    scene3D.draw('scout',b.sx,b.sy,b.sr*1.1,view.yaw+Math.PI-.62+(local?inspect.yaw:0),
      (tilt-base)*1.33+.5+(local?inspect.pitch:0),.35,[.47,.62,.63],1);
    return;
  }
  const part=(id,p,r)=>{
    const turn=local&&(b.id!=='twins'||sim.focus==='twins'||sim.focus===id);
    const yaw=turn?inspect.yaw:0,pitch=turn?inspect.pitch:0;
    let y,x,z;
    if(id==='comet'){
      [y,x,z]=b.angles;
      if(turn)p={x:p.x+b.offsetX,y:p.y+b.offsetY};
    }else if(id==='probe'||id==='sunstation'){
      [y,x,z]=id==='probe'?launchAngles():stationAngles(pose);
      y+=yaw;x+=pitch;
    }else if(id==='stranger'){
      y=yaw-.68;x=pitch+.16;z=.15;
    }else if(id==='hole'){
      y=view.yaw+yaw;x=(tilt-base)*1.33+pitch+.12;z=0;
    }else{
      [y,x,z]=surfaceAngles(id);
      y+=yaw;x+=pitch;
    }
    const sx=originX+p.x*scale,sy=originY+p.y*scale,sr=r*scale;
    scene3D.draw(id==='stranger'&&sim.interior?'interior':id,sx,sy,sr,y,x,z,
      id==='stranger'?[.38,.63,.674]:direction,dim,b.melt||0,selected&&id==='giant'?sim.transparency:0,
      1,(p.depth-b.depth)*scale);
    if(options.poles&&selected&&(sim.focus===id||sim.focus==='twins')){
      recordAxis(id,sx,sy,sr,scene3D.cameraBasis(y,x,z));
    }
  };
  if(b.id==='twins'){
    const [front,back]=twinOrder(b);
    const half=hypot(front.x-b.x,front.y-b.y,front.depth-b.depth);
    const pinned=options.focusFront&&sim.focus===front.id;
    scene3D.beginTwins(b.sx,b.sy,half*scale);
    drawSand(b,half,direction,dim);
    part(back.id,back,back.r);
    if(!pinned)part(front.id,front,front.r);
    scene3D.endTwins();
    if(pinned)part(front.id,front,front.r);
  }else if(b.id==='white'){
    part('hole',b,b.r);
    part('white',b.station,b.r);
  }else part(b.id,b,b.r);
  if(b.id==='probe')drawLaunchMeshes(b,dim);
}
function lava(c){
  const a=byId.lantern,b=byId.brittle;
  for(let i=0;i<3;i++){
    const t=(sim.t/9+i*.355)%1;
    const x=mix(a.x,b.x,t)+sin(t*Math.PI)*(i*12-16);
    const y=mix(a.y,b.y,t)-sin(t*Math.PI)*24;
    if(hypot(x-b.x,y-b.y)<b.r*.95)continue;
    halo(c,x,y,7,'#ff4915',.82);circle(c,x,y,1.4,'#ffbd55');
  }
}
function explosion(c){
  if(sim.t<schedule.nova)return;
  const radius=waveRadius(sim.t);
  const d=display(radius,radius*.031)*scale;
  const x=originX,y=originY;
  c.save();
  halo(c,x,y,d*1.52+20,'#68aaff',.55);
  const light=c.createRadialGradient(x,y,0,x,y,d);
  light.addColorStop(0,'#edfcff');light.addColorStop(.8,'#91d5ffec');light.addColorStop(1,'#3c8cdea0');
  circle(c,x,y,d,light);
  path(c,x,y,d,d,'#dafbff',max(1,unit*2));
  const fade=smooth(schedule.reset,LOOP,sim.t);
  if(fade){c.fillStyle='rgba(0,3,8,'+fade+')';c.fillRect(0,0,W,H)}
  c.restore();
}

const names=new Map();
const labelDirs={
  dark:[1,1],giant:[1,1],timber:[1,-1],brittle:[1,1],quantum:[1,1],
  twins:[-1,1],sun:[1,1],white:[1,-1],comet:[1,-1],deep:[1,-1],stranger:[1,-1]
};
function labelNodes(){
  for(const key of Object.keys(bodiesInfo)){
    const el=document.createElement('button');
    el.className='name'+(minor.has(key)?' minor':'');
    el.hidden=true;
    el.onclick=()=>focusBody(key);
    el.onpointerenter=()=>setHover(key);
    el.onpointerleave=()=>setHover(null);
    $('names').append(el);names.set(key,el);
  }
}
function drawNames(c){
  const shown=new Set(), used=[];
  const size=clamp(16.2*unit,vertical?11:12,25);
  const m=clamp(unit,.6,1.8);
  const gap=vertical?7:13*m;
  const order=['stranger','giant','dark','brittle','timber','twins','sun','quantum','comet','white','deep','rock','lantern','probe','sunstation'];
  if(blend<.44 && sim.t<schedule.nova)for(const id of order){
    const b=byId[id],hovered=groupId(sim.hover)===id;
    if(!b || (!options.labels&&!hovered) || (minor.has(id)&&!hovered&&view.z<1.45))continue;
    if(b.sx<0||b.sx>W||b.sy<0||b.sy>H)continue;
    const el=names.get(id);
    const font=minor.has(id)?size*.83:size;
    const w=font*el.widthEm,h=font*1.55;
    const R=b.r*scale*(id==='white'?1.25+1.38*clamp(sim.t/700):1);
    const [u,v]=labelDirs[id]||[1,-1];
    let best;
    for(const [a,d] of [[u,v],[u,-v],[-u,v],[-u,-v],[u,0],[-u,0]]){
      let x=b.sx,y=b.sy;
      if(id==='twins'){
        const member=(b.ash.x-b.x)*a+(b.ash.y-b.y)*d>0?b.ash:b.ember;
        x=originX+member.x*scale;y=originY+member.y*scale;
      }
      const sx=x+a*(R+gap*.45)*(d?.73:1),sy=y+d*(R+gap*.45)*.685;
      const mx=sx+a*gap*1.22,my=sy+d*gap*1.22;
      const ex=mx+a*gap*1.31;
      const left=ex+a*gap*.61-(a<0?w:0),top=my-h*.5;
      let score=0;
      if(left<9||left+w>W-9||top<9||top+h>H-9)score+=100;
      if((top<H*.12||top+h>H*.88)&&(left<W*.2||left+w>W*.8))score+=4;
      for(const box of used)if(left<box.x+box.w+gap&&left+w+gap>box.x&&top<box.y+box.h+5&&top+h+5>box.y)score+=15;
      for(const o of bodies){
        if(o===b)continue;
        if(hypot(clamp(o.sx,left-gap*2,left+w+gap*2)-o.sx,clamp(o.sy,top-3,top+h+3)-o.sy)<(o.extent||o.r)*scale+4)score+=12;
      }
      if(!best||best.score>score)best={sx,sy,mx,my,ex,left,top,score};
      if(!score)break;
    }
    if(best.score>=100 || (best.score>=12 && !hovered && minor.has(id)))continue;
    const {sx,sy,mx,my,ex,left,top}=best;
    const color=hovered?'#ffb76f':b.color;
    c.save();
    c.lineWidth=max(.86,m);
    c.strokeStyle=color+'bd';c.beginPath();c.moveTo(sx,sy);c.lineTo(mx,my);c.lineTo(ex,my);c.stroke();
    circle(c,sx,sy,2.05*m,color);
    c.restore();
    el.style.fontSize=font+'px';
    el.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
    el.hidden=false;shown.add(id);
    used.push({x:left,y:top,w,h});
  }
  names.forEach((el,id)=>{if(!shown.has(id)&&!el.hidden)el.hidden=true});
}
function twinOrder(pair){
  const ashOnTop=options.focusFront&&twinInfo[sim.focus]?sim.focus==='ash':pair.ashNear;
  return ashOnTop?[pair.ash,pair.ember]:[pair.ember,pair.ash];
}
function hit(x,y){
  if(sim.focus&&groupId(sim.focus)!=='twins')return null;
  let near=null,distance=Infinity;
  for(const p of bodies){
    if(sim.focus&&p.id!=='twins')continue;
    if(p.id==='twins'){
      // When the silhouettes overlap, pick the visible surface first.
      const [front,back]=twinOrder(p);
      if(hypot(front.sx-x,front.sy-y)<=front.sr)return front.id;
      if(hypot(back.sx-x,back.sy-y)<=back.sr)return back.id;
      for(const a of [front,back,p]){
        const d=hypot(a.sx-x,a.sy-y);
        const r=a===p?min(p.sr*.55,18):a.sr;
        if(d<max(r+4,10)&&d/max(1,r)<distance){
          near=a.id;distance=d/max(1,r);
        }
      }
      continue;
    }
    let d=hypot(p.sx-x,p.sy-y);
    if(p.station)d=min(d,hypot(originX+p.station.x*scale-x,originY+p.station.y*scale-y));
    const radius=p.sr*(p.id==='white'?1.82+1.05*clamp(sim.t/670):p.id==='probe'?1.36:1);
    if(d<max(radius+6,13)&&d/max(1,radius)<distance){
      near=p.id; distance=d/max(1,radius);
      if(p.id==='stranger')return near;
    }
  }
  return near;
}
function draw(t){
  const c=ctx;
  c.clearRect(0,0,W,H);
  const skyBasis=scene3D.basis(-view.yaw,Math.asin(tilt),vertical?-Math.PI/2:0);
  sky.paint($('stars'),W,H,dpr,scene3D.rotate(focusRotation,skyBasis));
  sky.twinkle(c,t,options.light/100);
  c.save();c.translate(originX,originY);c.scale(scale,scale);
  if(!sim.inside&&!sim.inspectScout){
    drawTracks(c);
    lava(c);
  }
  const depth=b=>b.behindSun?-95:b.depth;
  const ordered=sim.inspectScout?[byId.probe]:sim.inside?[byId.stranger]:[...bodies].sort((a,b)=>depth(a)-depth(b));
  const focus=groupId(sim.focus);
  if(options.focusFront&&focus&&!byId[focus].cloaked)ordered.push(...ordered.splice(ordered.indexOf(byId[focus]),1));
  for(const b of ordered){
    const margin=(b.id==='probe'&&t<45?2800:max(260,b.r*4))*scale;
    if(b.sx+margin<0||b.sy+margin<0||b.sx-margin>W||b.sy-margin>H)continue;
    const keep=focus===b.id || (sim.focus==='stranger'&&b.id==='sun') ||
      (sim.focus==='giant'&&b.id==='probe'&&t<10);
    const adjacent=sim.focus==='probe'&&b.id==='giant'&&t<10;
    c.globalAlpha=keep?1:1-blend*(adjacent?.38:.78);
    if(!sim.inspectScout)drawBody(c,b);
    b.brightness=c.globalAlpha;
  }
  c.restore();
  focusAxes.length=0;
  scene3D.begin(c,W,H,dpr,t,focusRotation);
  for(const b of ordered)if(b.brightness)drawModel(b,b.brightness);
  scene3D.end();
  if(!sim.inside&&!sim.inspectScout){
    c.save();c.translate(originX,originY);c.scale(scale,scale);
    c.globalAlpha=byId.probe.brightness||0;
    if(t<45)launchLight(c,byId.probe);
    c.globalAlpha=byId.brittle.brightness||0;impacts(c);
    c.restore();
    c.save();c.globalAlpha=byId.white.brightness||0;whiteFlash(c,byId.white);c.restore();
    if(byId.deep.frame)navigationLight(c,byId.deep);
  }
  drawAxes(c);
  if(sim.followTower)markTower(c);
  const s=byId.stranger;
  if(s?.cloaked){
    c.save();c.beginPath();c.arc(originX,originY,byId.sun.sr,0,TAU);c.clip();
    circle(c,s.sx,s.sy,s.sr,'#010305');c.restore();
  }
  if(sim.inside&&sim.t>=schedule.sails&&sim.t<schedule.sails+2){
    const t=sim.t-schedule.sails;
    c.save();c.globalAlpha=.46*(1-t*.5)*(sin(t*13)**4);
    c.fillStyle='#000';c.fillRect(0,0,W,H);c.restore();
  }
  drawNames(c);if(!sim.inside&&!sim.inspectScout)explosion(c);
}
