'use strict';
const $=id=>document.getElementById(id);
const screenMap=$('scene'),ctx=screenMap.getContext('2d');
const options={ language:'zh-CN',labels:true,orbits:true,poles:false,focusFront:false,realScale:true,inverted:true,orbitFocus:true,autoHide:true,hideMarks:false,level:30,scopeLevel:30,light:80 };
const sim={ t:0, speed:1, paused:matchMedia('(prefers-reduced-motion: reduce)').matches, moon:3,
  inspectScout:false, transparency:0, photo:false, followTower:false, inside:false, interior:false, focus:null, hover:null, quiet:false, fps:30, skipped:false };
const homeView={ yaw:0,pitch:0,z:1,dx:0,dy:0,dz:0,shiftX:0,shiftY:0,perspective:0 };
const view={...homeView};
const goal={...view};
let W,H,dpr,unit,elevation,tilt,depthCos,vertical,turned,base,originX,originY,scale,blend=0;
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
  rock:['废岩星','The Attlerock','木炉星的灰色卫星。埃斯科守着北极附近的哨站，偶尔能从这里听见其他旅行家的乐声。',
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
  const previousUnit=unit;
  turned=innerWidth<innerHeight&&(innerWidth<=600||matchMedia('(pointer:coarse)').matches);
  document.body.classList.toggle('turned',turned);
  W=turned?innerHeight:innerWidth;H=turned?innerWidth:innerHeight;
  document.body.style.width=turned?W+'px':'';
  dpr=min(devicePixelRatio||1,2,4096/max(W,H));
  screenMap.width=Math.round(W*dpr);screenMap.height=Math.round(H*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingQuality='high';
  vertical=W<=H*.91;
  const long=vertical?H*.87:W,short=vertical?W:H;
  unit=min(long/1450,short/655);
  if(previousUnit&&sim.focus)for(const key of ['dx','dy','dz']){
    view[key]*=unit/previousUnit;goal[key]*=unit/previousUnit;
  }
  base=clamp(short/long*(vertical?.95:.91),.423,.82);
}
function project(x,y,h=0){
  const u=x*cos(view.yaw)-y*sin(view.yaw);
  const z=x*sin(view.yaw)+y*cos(view.yaw);
  const v=z*tilt-h*depthCos,depth=z*depthCos+h*tilt;
  return vertical?{x:-v,y:u,depth}:{x:u,y:v,depth};
}
// Invert the rotation using depth as well as screen position. This works
// at an edge-on orbit and on either side of both poles.
function unproject(p){
  const x=vertical?p.y:p.x,y=vertical?-p.x:p.y,yaw=view.yaw;
  const z=y*tilt+p.depth*depthCos,h=p.depth*tilt-y*depthCos;
  return [x*cos(yaw)+z*sin(yaw),z*cos(yaw)-x*sin(yaw),h];
}
function eclipticPhase(p){
  const along=abs(tilt)>1e-6?(vertical?-p.x:p.y)/tilt:p.depth/depthCos;
  return Math.atan2(along,vertical?p.y:p.x);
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
  const s=r*sin(a+view.yaw),angle=Math.asin(.9)+view.pitch;
  return {x:r*cos(a+view.yaw),y:s*sin(angle),depth:s*cos(angle)};
}
// Proxy_HGT places Ember on +Z, Ash on -Z. The baked vertices already
// include TowerTwin_Body's 90° turn. This frame follows the sand, while
// the two surfaces start in that frame and then spin independently.
function twinFrame(t){
  return [-Math.PI/2-orbitalAngle(satellites.twins,t)-view.yaw,elevation,vertical?-Math.PI/2:0];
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
  return [surfaceLongitude(id,t)-view.yaw,expanded?Math.asin(.9)+view.pitch:elevation,vertical&&!expanded?-Math.PI/2:0];
}
// Work in the overview's frame until clearance and orbit placement are done.
// Canvas Y points down, whereas the model matrices use Y up.
let focusRotation=null,returning=null;
function inView(p){
  if(!focusRotation)return p;
  const [x,y,depth]=scene3D.rotate(focusRotation,[p.x,-p.y,p.depth||0]);
  return {x,y:-y,depth};
}
function orientScene(){
  const orbit=sim.focus&&options.orbitFocus&&(sim.focus!=='stranger'||sim.inside);
  focusRotation=orbit&&(inspect.yaw||inspect.pitch)?scene3D.basis(inspect.yaw,inspect.pitch,0):null;
  if(!sim.focus&&returning&&blend){
    const k=blend/returning.start;
    focusRotation=scene3D.basis(returning.yaw*k,returning.pitch*k,0);
  }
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
function add(id,p,r,color,depth=p.depth||0){
  const b={id,x:p.x,y:p.y,r,color,depth};
  bodies.push(b);byId[id]=b;return b;
}
// Conservative silhouette bounds, in units of each model's display radius.
// The twin envelope includes the distance from its barycentre to each member.
const outline={sun:1,twins:2.96,timber:1.36,brittle:1.26,giant:1.24,dark:1.28,
  hole:.65,rock:1.30,lantern:1.37,probe:1.62,quantum:1.01,sunstation:1.16,white:3.05,comet:1.84,deep:1.04};
const clearance=5;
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
    // At an exact conjunction even a point cannot clear the neighbour.
    // Keep a small visible silhouette and let the depth buffer handle it.
    const k=d<=clearance ? .06 : max(.06,(d-clearance)/(reach(a,x/d,y/d)+reach(b,-x/d,-y/d)));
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
  elevation=Math.asin(base)+view.pitch;
  tilt=sin(elevation);depthCos=cos(elevation);
  const t=sim.t;
  const radius=display(sunMetres(t),sunMetres(t)*.03);
  add('sun',{x:0,y:0},radius,'#ffad50');
  for(const [id,browse,size,color] of primary){
    const orbit=orbits[id],r=display(orbit.r,browse),a=orbitalAngle(orbit);
    const b=add(id,orbitPoint(r,a),bodySize(id,size),color);
    b.angle=a;b.track=r;
  }
  const groups=bodies.map(center=>({center,members:[center],factor:1}));
  if(t<schedule.station){
    const a=orbitalAngle(orbits.sunstation);
    const r=display(orbits.sunstation.r,mix((radius+21)/.9,radius*.75,smooth(672,schedule.station,t)));
    const pos=orbitPoint(r,a);
    if(!options.realScale){
      // Enlarge the diagram orbit without tipping its normal away from north.
      const stretch=r/max(.4*r,hypot(pos.x,pos.y));
      pos.x*=stretch;pos.y*=stretch;pos.depth*=stretch;
    }
    const station=add('sunstation',pos,bodySize('sunstation',10),'#ffca87',pos.depth);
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
  const decay=dt>=0&&dt<=2.5&&lastLayout.yaw===view.yaw&&lastLayout.elevation===elevation&&lastLayout.vertical===vertical?
    Math.exp(-dt*1.45):0;
  lastLayout={t:sim.t,yaw:view.yaw,elevation,vertical};
  // Protect the fixed white-hole position before sizing the outer moons.
  const whiteAngle=Math.PI+mapAngle;
  const white=add('white',orbitPoint(display(23000,704),whiteAngle),bodySize('white',13),'#cbeaff');
  groups.push({center:white,members:[white],factor:1});
  if(t<schedule.comet){
    const {E,distance,melt}=cometState(t);
    const p=cometPoint(E),entry=options.realScale?0:smooth(1183,schedule.comet,t);
    const comet=add('comet',{x:p.x*(1-.83*entry),y:p.y*(1-.83*entry)},bodySize('comet',17),'#6bc9ff',entry?-40:p.depth);
    comet.heading=Math.atan2(p.y,p.x);
    comet.tailScale=hypot(p.x,p.y)/hypot(p.x,p.y,p.depth);
    // Synchronous rotation about the orbit normal. Rolling the model in
    // screen space would make the pole follow the apparent tail heading.
    comet.angles=[-eclipticPhase(p),elevation,vertical?-Math.PI/2:0];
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
    const stretch=spacing/max(.4*spacing,hypot(delta.x,delta.y));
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
  const front=s.depth>0;
  const sr=bodySize('stranger',sim.inside?50:34);
  // A close-up can rotate the whole system after this projection.
  if((front&&hypot(s.x,s.y)<sunRadius+sr)||sim.focus||blend){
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
// In the overview rays are parallel. In close-up, a point one focal length
// in front of the target is at the eye. Positive depth faces the viewer.
let tracked,originDepth=0;
const lens={cx:0,cy:0,invF:0,depthRate:0};
function screenPoint(p){
  const depth=originDepth+p.depth*scale,w=1-lens.invF*depth;
  const k=1/max(.08,w);
  return {sx:lens.cx+(originX-lens.cx+p.x*scale)*k,sy:lens.cy+(originY-lens.cy+p.y*scale)*k,
    sr:(p.r||0)*scale*k,visible:w>.08,w};
}
function positionCamera(){
  const follow=byId[sim.focus];
  const anchor=follow||(!sim.focus&&blend&&tracked&&byId[tracked.id]);
  // Store the translation before the inspection rotation. Changing the
  // rotation then moves the sky and the system around the very same pivot.
  if(anchor&&tracked?.id===anchor.id){
    const a=tracked.original||tracked,b=anchor.original||anchor;
    const k=unit*(view.z-(follow?0:goal.z));
    view.dx+=(a.x-b.x)*k;view.dy+=(a.y-b.y)*k;view.dz+=(a.depth-b.depth)*k;
  }
  if(follow) {
    // The anomaly is an alignment on the map. Keep the Sun visible around
    // its enlarged diagram silhouette until the user chooses to approach.
    goal.perspective=follow.cloaked?0:1;
    // Hold the viewing distance during collapse instead of zooming in on
    // the shrinking star and losing the scale of the explosion.
    const size=follow.id==='sun'&&sim.t>=schedule.collapse?display(4000,120):follow.extent||follow.r;
    goal.z=clamp(min(W,H)*.221/(unit*size),1.25,follow.id==='deep'?10000:360);
    if(sim.focus==='deep')goal.z*=1.22;
    if(sim.inside)goal.z*=1.13;
    if(sim.focus==='white')goal.z*=options.realScale?.43:.64;
    if(sim.focus==='giant')goal.z*=vertical?min(1.28,.94*H/W):clamp(.98*W/H,1,1.27);
    if(sim.focus==='probe'&&!sim.inspectScout)goal.z*=.81-.46*smooth(.45,2.2,sim.t)*(1-smooth(6.4,10,sim.t));
    if(sim.focus==='comet')goal.z*=.7;
    if(follow.cloaked)goal.z=clamp(min(W,H)*.225/(unit*byId.sun.r),1.25,14);
    if(vertical)goal.z*=.92;
    goal.z*=inspect.zoom;
    const pivot=follow.original||follow;
    goal.dx=-pivot.x*goal.z*unit;goal.dy=-pivot.y*goal.z*unit;goal.dz=-pivot.depth*goal.z*unit;
    goal.shiftX=vertical||sim.quiet?0:W*(H<=520?-.2:-.115);
    goal.shiftY=!vertical||sim.quiet?0:-H*(H<=650?.2:.16);
  }
  tracked=anchor||undefined;
  scale=unit*view.z;
  lens.cx=W*.5+view.shiftX;lens.cy=H*.5+view.shiftY;
  // 90 degrees along the long edge. Keep enough eye relief on square screens.
  lens.focal=max(.5*max(W,H),.68*min(W,H));
  lens.invF=view.perspective/lens.focal;
  lens.depthRate=.16*(lens.invF+1/(2200*scale));
  const offset=inView({x:view.dx,y:view.dy,depth:view.dz});
  originX=lens.cx+offset.x;originY=lens.cy+offset.y;originDepth=offset.depth;
  for(const p of Object.values(byId)){
    Object.assign(p,screenPoint(p));
    if(p.station)Object.assign(p.station,screenPoint({...p.station,r:p.r}));
  }
  const s=byId.stranger,sun=byId.sun;
  if(s?.cloaked){
    s.visible=s.visible&&s.depth>sun.depth&&sun.visible&&hypot(s.sx-sun.sx,s.sy-sun.sy)<s.sr+sun.sr;
  }
}
function path(c,x,y,rx,ry,color,width,dash=[]){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);
  c.lineWidth=width;c.setLineDash(dash);c.strokeStyle=color;c.stroke();c.setLineDash([]);
}
// Project each orbit with its actual altitude. Start at the current body so
// even a highly magnified tangent (e.g. the polar satellite) meets its centre.
function drawTracks(){
  if(!options.orbits)return;
  const size=clamp(sqrt(scale),.75,1.6),opacity=1-blend*.48;
  const ecliptic=[orbitPoint(1,0),orbitPoint(1,Math.PI/2)].map(inView);
  const moonAxes=[satelliteOffset(0,1),satelliteOffset(Math.PI/2,1)].map(inView);
  function curve(center,r,axes,phase,color,width,alpha,dash=0,primary=false){
    const [u,v]=axes,steps=clamp(Math.ceil(4*sqrt(r*scale*hypot(u.x,u.y,u.depth))),96,4096);
    let last=null,distance=0;
    for(let j=0;j<=steps;j++){
      const angle=j*TAU/steps,a=phase+angle,s=r*cos(a),t=r*sin(a);
      let x=center.x+u.x*s+v.x*t,y=center.y+u.y*s+v.y*t,z=center.depth+u.depth*s+v.depth*t;
      if(center.id==='comet'){
        const p=inView(cometPoint(a)),k=Math.exp((cos(angle)-1)*12);
        x=p.x+(center.x-center.onOrbit.x)*k;
        y=p.y+(center.y-center.onOrbit.y)*k;
        z=p.depth+(center.depth-center.onOrbit.depth)*k;
      }
      const d=originDepth+z*scale,w=1-lens.invF*d;
      if(w<=.08){last=null;distance=0;continue}
      const p={x:lens.cx+(originX-lens.cx+x*scale)/w,y:lens.cy+(originY-lens.cy+y*scale)/w,z:d/w};
      if(last){
        const len=hypot(p.x-last.x,p.y-last.y);
        if(len>.001&&max(last.x,p.x)>-3&&min(last.x,p.x)<W+3&&max(last.y,p.y)>-3&&min(last.y,p.y)<H+3){
          const gradient=primary?mix(.23,alpha,(1+cos(angle))/2):alpha;
          const wake=primary?.34*(1-blend)*clamp(1-angle/.62):0;
          scene3D.track(last,p,color,width*size,min(1,opacity*gradient+wake),dash*size,distance,len);
        }
        distance+=len;
      }
      last=p;
    }
  }
  const sun=byId.sun;
  for(const [id,,,color] of primary){
    const b=byId[id],hot=groupId(sim.hover)===id||groupId(sim.focus)===id;
    curve(sun,b.track,ecliptic,b.angle,color,hot?1.5:1.07,hot?.87:.63,0,true);
  }
  for(const [id,parent] of moons){
    const b=byId[id],host=byId[parent];
    curve(host,b.orbit,moonAxes,b.angle,host.color,.88,.51,6);
  }
  const deep=byId.deep;
  curve(sun,1,deepAxes.map(p=>inView(deepPoint(p))),deepAngle(sim.t)-deepStart,deep.color,
    sim.focus==='deep'?1.45:1,sim.hover==='deep'||sim.focus==='deep'?.76:.42,7.5);
  if(options.realScale){
    const camera=satellites.camera,p=byId.timber,r=camera.r/metresPerUnit,a=orbitalAngle(camera);
    curve(p,r,ecliptic,a,'#95e2ff',.7,.45);
    const o=inView(orbitPoint(r,a)),q=screenPoint({x:p.x+o.x,y:p.y+o.y,depth:p.depth+o.depth});
    if(q.visible){
      const z=(originDepth+(p.depth+o.depth)*scale)/q.w;
      scene3D.track({x:q.sx-size,y:q.sy,z},{x:q.sx+size,y:q.sy,z},'#ddfff9',2*size,1,0,0,2*size);
    }
    const qmoon=byId.quantum,station=byId.sunstation;
    if(qmoon)curve(sim.moon===0?byId.ember:byId[primary[sim.moon][0]],qmoon.orbit,ecliptic,qmoon.angle,'#c7b8fe',.7,.5,6);
    if(station)curve(sun,station.orbit,ecliptic,station.angle,station.color,.85,.5);
  }
  const comet=byId.comet;
  if(comet)curve(comet,display(interloper.a,371),ecliptic,comet.eccentricAnomaly,'#76cef2',.95,.48);
  scene3D.flushTracks();
}
const random=rng(6911);
const debris=Array.from({length:145},()=>[random(),random(),random(),random()]);
function drawSand(b,half,light,dim){
  const t=sim.t;
  if(t<=schedule.sandStart||t>=schedule.sandEnd)return;
  const flow=smooth(schedule.sandStart,schedule.sandStart+10,t)*smooth(0,10,schedule.sandEnd-t);
  const width=flow*satellites.twins.r*b.ash.r/(modelMetres.ash*half);
  const [yaw,pitch,roll]=twinFrame(t);
  scene3D.draw('stream',originX+b.x*scale,originY+b.y*scale,half*scale,yaw,pitch,roll,light,dim,0,0,width,originDepth+b.depth*scale);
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
// Put all four brackets on the plane through the candidate's centre.
// The orbit renderer tests each segment against the actual mesh depths.
function drawHover(){
  const b=byId[sim.hover];
  if(sim.quiet||!b?.visible||groupId(sim.hover)===groupId(sim.focus))return;
  const d=(b.extent||b.r)*scale/b.w+9,z=(originDepth+b.depth*scale)/b.w;
  const steps=clamp(Math.ceil(d*.08),6,96);
  for(let i=0;i<4;i++){
    const a=TAU*(i+.5)/4-.24;
    let prev;
    for(let j=0;j<=steps;j++){
      const angle=a+.48*j/steps;
      const p={x:b.sx+d*cos(angle),y:b.sy+d*sin(angle),z};
      if(prev)scene3D.track(prev,p,'#ffba73',1.65,1,0,0,hypot(p.x-prev.x,p.y-prev.y));
      prev=p;
    }
  }
  scene3D.flushTracks();
}
function drawBody(c,b){
  const {id,r}=b;
  c.save();
  c.translate(b.sx,b.sy);c.scale(scale/b.w,scale/b.w);
  if(id==='sun')supernova.corona(c,r);
  if(id==='comet')tail(c,b);
  if(id==='white')halo(c,0,0,2.6*r,'#a6d7ff',.44);
  if(id==='lantern')halo(c,0,0,2.4*r,'#ff4d1f',.58);
  if(!sim.quiet&&id==='quantum'&&sim.photo)path(c,0,0,r+3,r+3,'#ffb567',1.45/scale,[6/scale,4/scale]);
  c.restore();
}
// Mesh centres go to the vertex shader before the perspective divide.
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
    if(b.sr>=1)scene3D.draw('deep',originX+b.x*scale,originY+b.y*scale,b.r*scale,...angles,direction,dim,0,0,1,originDepth+b.depth*scale);
    return;
  }
  if(selected&&sim.inspectScout){
    scene3D.draw('scout',originX+b.x*scale,originY+b.y*scale,b.r*scale*1.1,view.yaw+Math.PI-.62+(local?inspect.yaw:0),
      view.pitch+.5+(local?inspect.pitch:0),.35,[.47,.62,.63],1,0,0,1,originDepth+b.depth*scale);
    return;
  }
  const part=(id,p,r)=>{
    const turn=local&&(b.id!=='twins'||sim.focus==='twins'||sim.focus===id);
    const yaw=turn?inspect.yaw:0,pitch=turn?inspect.pitch:0;
    let y,x,z;
    if(id==='comet'){
      [y,x,z]=b.angles;
      if(turn)p={...p,x:p.x+b.offsetX,y:p.y+b.offsetY};
    }else if(id==='probe'||id==='sunstation'){
      [y,x,z]=id==='probe'?launchAngles():stationAngles(pose);
      y+=yaw;x+=pitch;
    }else if(id==='stranger'){
      y=yaw-.68;x=pitch+.16;z=.15;
    }else if(id==='hole'){
      y=view.yaw+yaw;x=view.pitch+pitch+.12;z=0;
    }else{
      [y,x,z]=surfaceAngles(id);
      y+=yaw;x+=pitch;
    }
    const sx=originX+p.x*scale,sy=originY+p.y*scale,sr=r*scale;
    scene3D.draw(id==='stranger'&&sim.interior?'interior':id,sx,sy,sr,y,x,z,
      id==='stranger'?[.38,.63,.674]:direction,dim,b.melt||0,selected&&id==='giant'?sim.transparency:0,
      1,originDepth+p.depth*scale);
    if(options.poles&&!sim.quiet&&!scene3D.picking&&selected&&(sim.focus===id||sim.focus==='twins')){
      const projected=screenPoint({...p,r});
      recordAxis(id,projected.sx,projected.sy,projected.sr,scene3D.cameraBasis(y,x,z));
    }
  };
  if(b.id==='twins'){
    const [front,back]=twinOrder(b);
    const half=hypot(front.x-b.x,front.y-b.y,front.depth-b.depth);
    const pinned=options.focusFront&&sim.focus===front.id;
    scene3D.beginTwins(b.sx,b.sy,half*scale/(b.w||1));
    drawSand(b,half,direction,dim);
    part(back.id,back,back.r);
    if(!pinned)part(front.id,front,front.r);
    scene3D.endTwins();
    if(pinned){scene3D.pin();part(front.id,front,front.r)}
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
    const p=screenPoint({x,y,depth:mix(a.depth,b.depth,t)});
    if(!p.visible)continue;
    const k=scale/p.w*(options.realScale?.12:1);
    halo(c,p.sx,p.sy,7*k,'#ff4915',.82);circle(c,p.sx,p.sy,1.4*k,'#ffbd55');
  }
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
    el.dataset.id=key;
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
  if(!sim.quiet&&blend<.44&&view.z>=.4&&sim.t<schedule.nova)for(const id of order){
    const b=byId[id],hovered=groupId(sim.hover)===id;
    if(!b?.visible || (!options.labels&&!hovered) || (minor.has(id)&&!hovered&&view.z<1.45))continue;
    if(b.sx<0||b.sx>W||b.sy<0||b.sy>H)continue;
    // The leader line also has a red dot. Hide it when a nearer body
    // covers the satellite, just as we do for its navigation light.
    if(id==='deep'&&hit(b.sx,b.sy)!=='deep')continue;
    const el=names.get(id);
    const font=minor.has(id)?size*.83:size;
    const w=font*el.widthEm,h=font*1.55;
    const R=b.sr*(id==='white'?1.25+1.38*clamp(sim.t/700):1);
    const [u,v]=labelDirs[id]||[1,-1];
    let best;
    for(const [a,d] of [[u,v],[u,-v],[-u,v],[-u,-v],[u,0],[-u,0]]){
      let x=b.sx,y=b.sy;
      if(id==='twins'){
        const member=(b.ash.x-b.x)*a+(b.ash.y-b.y)*d>0?b.ash:b.ember;
        x=member.sx;y=member.sy;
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
        if(o===b||!o.visible)continue;
        if(hypot(clamp(o.sx,left-gap*2,left+w+gap*2)-o.sx,clamp(o.sy,top-3,top+h+3)-o.sy)<(o.extent||o.r)*scale/o.w+4)score+=12;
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
function hit(x,y,precise=false){
  // The shadow is drawn over the Sun in 2D, so the mesh picker only
  // knows about the Sun. Give even a partial eclipse a usable hit area.
  const s=byId.stranger;
  if(s?.cloaked&&s.visible&&hypot(x-s.sx,y-s.sy)<=max(18,s.sr+7))return 'stranger';
  const ordered=sceneObjects();
  const exact=precise&&sim.focus&&scene3D.accelerated;
  if(exact){
    const picked=scene3D.pickAt(x,y,()=>drawMeshes(ordered));
    if(picked)return picked;
  }
  let near=null,distance=Infinity,front=null,depth=-Infinity;
  function test(b,id,r=b.sr){
    if(!b.visible||(exact&&r>13))return;
    const d=hypot(b.sx-x,b.sy-y);
    const pinned=options.focusFront&&(id===sim.focus||groupId(id)===sim.focus);
    const z=pinned?Infinity:b.depth;
    if(d<=r&&z>depth){front=id;depth=z}
    const cost=d/max(1,r);
    if(d<max(r+5,12)&&cost<distance){near=id;distance=cost}
  }
  for(const b of ordered){
    if(b.cloaked)continue;
    if(b.id==='twins'){
      for(const a of twinOrder(b))test(a,a.id);
      if(!front)test(b,b.id,min(b.sr*.55,18));
    }else{
      if(b.station)test(b.station,b.id);
      test(b,b.id,b.sr*(b.id==='white'?.7:b.id==='probe'?1.36:1));
    }
  }
  return front||near;
}
function sceneObjects(){
  const depth=b=>b.behindSun?-95:b.depth;
  const ordered=sim.inspectScout?[byId.probe]:sim.inside?[byId.stranger]:[...bodies].sort((a,b)=>depth(a)-depth(b));
  const focus=groupId(sim.focus);
  if(options.focusFront&&focus&&!byId[focus]?.cloaked)ordered.push(...ordered.splice(ordered.indexOf(byId[focus]),1));
  return ordered.filter(b=>{
    const bound=(b.id==='probe'&&sim.t<45?2800:b.r*(b.id==='white'?7:4))*scale;
    if(!b.visible)return scene3D.accelerated&&b.w+bound*lens.invF>.08;
    const margin=bound/b.w;
    return b.sx+margin>=0&&b.sy+margin>=0&&b.sx-margin<=W&&b.sy-margin<=H;
  });
}
function drawMeshes(ordered,c=ctx){
  scene3D.begin(c,W,H,dpr,sim.t,focusRotation,lens);
  for(const b of ordered){
    if(options.focusFront&&b.id===sim.focus)scene3D.pin();
    drawModel(b,b.brightness??1);
    // Software tiles are painted back to front, including the locator.
    if(b.id==='deep'&&!scene3D.accelerated&&!scene3D.picking)navigationLight(c,b);
  }
}
function draw(t){
  const c=ctx;
  document.body.classList.toggle('transit',t>schedule.whiteout-2.25);
  c.clearRect(0,0,W,H);
  if(t>=schedule.whiteout){
    drawNames(c);
    drawPassage(c,t);
    return;
  }
  drawSystem(c,t);
}
function drawSystem(c,t){
  const skyBasis=scene3D.basis(-view.yaw,elevation,vertical?-Math.PI/2:0);
  sky.paint($('stars'),W,H,dpr,scene3D.rotate(focusRotation,skyBasis),lens.cx,lens.cy,mix(.42*max(W,H),lens.focal,blend));
  sky.twinkle(c,t,options.light/100);
  const ordered=sceneObjects(),focus=groupId(sim.focus);
  c.save();
  if(!sim.inside&&!sim.inspectScout)lava(c);
  for(const b of ordered){
    const keep=focus===b.id || (sim.focus==='stranger'&&b.id==='sun') ||
      (sim.focus==='giant'&&b.id==='probe'&&t<10);
    const adjacent=sim.focus==='probe'&&b.id==='giant'&&t<10;
    c.globalAlpha=keep?1:1-blend*(adjacent?.38:.56);
    if(!sim.inspectScout&&b.visible)drawBody(c,b);
    b.brightness=c.globalAlpha;
  }
  c.restore();
  focusAxes.length=0;
  // Accelerated hosts: put the 2D halo and ejecta under the mesh pass so
  // every veil/dust sprite is depth-occluded per pixel by the bodies.
  if(scene3D.accelerated&&!sim.inside&&!sim.inspectScout){
    // The Nomai probe's purple glow is a 2D layer too; keep it under the
    // mesh pass so a body in front properly hides it.
    if(t<45){
      c.save();c.globalAlpha=byId.probe.brightness||0;launchLight(c,byId.probe);c.restore();
    }
    supernova.burst(c);
  }
  drawMeshes(ordered,c);
  if(!sim.inside&&!sim.inspectScout){
    drawTracks();
    drawHover();
  }
  if(scene3D.accelerated&&byId.deep.frame)navigationLight(c,byId.deep);
  if(!sim.inside&&!sim.inspectScout)supernova.plasma();
  scene3D.end();
  if(!sim.inside&&!sim.inspectScout){
    c.save();
    c.globalAlpha=byId.probe.brightness||0;
    if(!scene3D.accelerated&&t<45)launchLight(c,byId.probe);
    c.globalAlpha=byId.brittle.brightness||0;impacts(c);
    c.restore();
    c.save();c.globalAlpha=byId.white.brightness||0;whiteFlash(c,byId.white);c.restore();
  }
  drawAxes(c);
  if(!sim.quiet&&sim.followTower)markTower(c);
  const s=byId.stranger;
  if(s?.cloaked&&s.visible){
    c.save();c.beginPath();c.arc(byId.sun.sx,byId.sun.sy,byId.sun.sr,0,TAU);c.clip();
    circle(c,s.sx,s.sy,s.sr,'#010305');c.restore();
  }
  if(sim.inside&&sim.t>=schedule.sails&&sim.t<schedule.sails+2){
    const t=sim.t-schedule.sails;
    c.save();c.globalAlpha=.46*(1-t*.5)*(sin(t*13)**4);
    c.fillStyle='#000';c.fillRect(0,0,W,H);c.restore();
  }
  drawNames(c);
  // Software hosts rasterize meshes directly onto this canvas, so their
  // burst stays above and keeps its analytic front-body clip.
  if(!scene3D.accelerated&&!sim.inside&&!sim.inspectScout)supernova.burst(c);
  if(t>schedule.whiteout-4)drawPassage(c,t);
}
