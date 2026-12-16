'use strict';
// Model space is right handed. Y points north and +Z faces the viewer.
// A vertex stores local position, albedo, surface kind and an animation parameter.
const models = (()=>{
  const meshes={}, random=rng(37121), tau=Math.PI*2;
  let data=[],motion=0;
  const O=[0,0,0],Y=[0,1,0],Z=[0,0,1];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const mul=(p,s)=>[p[0]*s,p[1]*s,p[2]*s];
  const sub=(a,b)=>add(a,mul(b,-1));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  const unit=p=>mul(p,1/(Math.hypot(...p)||1));
  const lerp=(a,b,t)=>add(mul(a,1-t),mul(b,t));
  const around=(a,b,t)=>add(mul(a,cos(t)),mul(b,sin(t)));
  const axis=n=>unit(cross(n,abs(n[1])<.95?Y:Z));
  const rgb=h=>[(h>>16)/255,((h>>8)&255)/255,(h&255)/255];
  const tint=(hex,k)=>mul(rgb(hex),k);
  const pick=a=>a[Math.floor(random()*a.length)];
  const spherePoint=(i,n)=>{
    const y=1-(i+.5)*2/n,r=sqrt(1-y*y),t=i*2.39996323;
    return [r*sin(t),y,r*cos(t)];
  };
  function save(id){
    meshes[id]=new Float32Array(data);data=[];motion=0;
  }
  function tri(a,b,c,col,mat=0){
    const color=typeof col==='number'?rgb(col):col;
    for(const p of [a,b,c])data.push(...p,...color,mat,motion);
  }
  function quad(a,b,c,d,col,m=0){
    tri(a,b,c,col,m);tri(a,c,d,col,m);
  }
  // Icosphere topology avoids the seams and dense poles of a latitude grid.
  const sphereCache=[];
  function sphere(level){
    if(sphereCache[level])return sphereCache[level];
    let faces=[];
    if(!level){
      const s=(1+sqrt(5))/2;
      const points=[];
      for(const i of [-1,1])for(const j of [-s,s])points.push([i,j,0],[j,0,i],[0,i,j]);
      for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)for(let k=j+1;k<12;k++){
        const a=points[i],b=points[j],c=points[k];
        if(min(dot(a,b),dot(a,c),dot(b,c))>1)faces.push([unit(a),unit(b),unit(c)]);
      }
    }else for(const [a,b,c] of sphere(level-1)){
      const u=unit(add(a,b)),v=unit(add(b,c)),w=unit(add(c,a));
      faces.push([a,u,w],[u,b,v],[w,v,c],[u,v,w]);
    }
    return sphereCache[level]=faces;
  }
  function globe(center,r,col,detail=1,mat=0){
    for(const face of sphere(detail))tri(...face.map(p=>add(center,mul(p,r))),col,mat);
  }
  function tube(a,b,r,s,col,n=6,mat=0,up){
    const normal=unit(sub(b,a)),u=up||axis(normal),v=cross(normal,u);
    let f=add(a,mul(u,r)),g=add(b,mul(u,s));
    for(let i=1;i<=n;i++){
      const p=around(u,v,tau*i/n),h=add(a,mul(p,r)),j=add(b,mul(p,s));
      if(r>0){tri(f,h,g,col,mat);tri(f,a,h,col,mat)}
      if(s>0){tri(h,j,g,col,mat);tri(g,j,b,col,mat)}
      f=h;g=j;
    }
  }
  const beam=(a,b,r,col,m=0)=>tube(a,b,r,r,col,4,m);
  function ring(n,r,w,depth,col,count=48,offset=O,mat=0){
    const u=axis(n),v=cross(n,u);
    for(let i=0;i<count;i++){
      const point=(j,s,k)=>add(offset,add(mul(around(u,v,tau*(i+j)/count),r+s*w),mul(n,k*depth)));
      for(const side of [1,-1]){
        quad(point(0,side,-1),point(1,side,-1),point(1,side,1),point(0,side,1),col,mat);
        quad(point(0,-1,side),point(1,-1,side),point(1,1,side),point(0,1,side),col,mat);
      }
    }
  }
  function field([x,y,z],f=1){
    return .35*sin((x*3.8+y*4.6+z)*f)+.29*cos((z*6.4-x*4.2)*f)+.23*sin((y*7.1-x*3-z*3.8)*f)+.13*cos((x*14+y*8+z*7)*f);
  }
  function relief(level,height,palette){
    for(const face of sphere(level)){
      const points=face.map(d=>mul(d,height(d)));
      const center=unit(add(add(...face.slice(0,2)),face[2]));
      const span=points.map(p=>Math.hypot(...p));
      tri(...points,palette(center,max(...span)-min(...span)));
    }
  }
  function tree(p,n,h){
    const foliage=pick([0x183c34,0x294c38,0x385634,0x1c4137]);
    tube(p,add(p,mul(n,h*.54)),h*.06,h*.05,0x493226,4);
    for(let k=0;k<2;k++)tube(add(p,mul(n,h*(.17+k*.29))),add(p,mul(n,h*(.78+.23*k))),h*(.24-.055*k),0,foliage,5);
  }
  function cabin(p,n,h){
    const top=add(p,mul(n,h));
    tube(p,top,h*.86,h*.88,0x9a6743,4);
    tube(top,add(top,mul(n,.86*h)),h*1.27,0,0x52332e,4);
    globe(add(add(p,mul(n,h*.67)),mul(axis(n),h*.82)),h*.2,0xffce72,0,1);
  }
  // Timber Hearth. Crater rims border the rivers and the wooded plateaus.
  const village=unit([-.2,.19,1]),lake=unit([.5,-.12,.84]);
  function terrain(p){
    const d=Math.acos(clamp(dot(village,p),-1,1))+.073*field(p,2.72);
    const river=abs(p[1]+.18+.23*sin(p[0]*5+p[2]*3));
    let h=.98+.125*field(p,1.4)+.028*field(p,3);
    if(river<.079||dot(p,lake)+.049*field(p,2.3)>.961)h=.88;
    if(d<.46)h=d<.32?.93:1.031+.037*field(p,3);
    return h;
  }
  relief(5,terrain,(d,s)=>tint(s>.055?0x83654d:field(d,2)>.14?0x80964b:0x527643,.94+random()*.09));
  globe(O,.923,0x286482,4,9);
  for(let i=0;i<635;i++){
    const d=spherePoint(i,635),h=terrain(d);
    if(h<.951||dot(d,village)>.9||field(d,2.1)<-.22||random()<.21)continue;
    tree(mul(d,h-.025),d,.067+.11*random());
  }
  for(let i=0;i<11;i++){
    const d=unit(add(village,[.23*cos(i*2.4),.195*sin(i*3.7),0]));
    cabin(mul(d,.921),d,.029+.024*random());
  }
  const dome=unit([-.31,.34,1]);
  tube(mul(dome,.91),mul(dome,1.048),.096,.103,0x77604c,10);
  globe(mul(dome,1.042),.092,0xa9977a,2);
  const launch=unit([-.43,.45,.82]);
  const towerBase=mul(launch,1.015);
  for(let i=0;i<4;i++){
    const rail=mul(around(axis(launch),cross(launch,axis(launch)),i*tau/4),.046);
    beam(add(towerBase,rail),add(mul(launch,1.27),rail),.009,0x805333);
    tube(mul(launch,1.075+i*.064),mul(launch,1.088+i*.064),.079,.079,0xc68752,4);
  }
  globe(mul(launch,1.31),.042,0xccc5a4);
  for(const geyser of [[.79,.49,.34],[-.89,-.39,-.08],[.2,-.43,-.92]].map(unit)){
    tube(mul(geyser,.93),mul(geyser,1.13),.042,.018,0x98c7cd,6,9);
    for(let i=0;i<8;i++){
      const drop=add(mul(geyser,1.105+i*.012),mul(axis(geyser),.036*sin(9*i)));
      globe(drop,.015-i*.001,0xb8e3e6,0,9);
    }
  }
  save('timber');

  // Ash Twin exposes a system of equatorial warp towers as the sand drains.
  relief(3,p=>.83+.025*field(p,3),p=>p[1]>.28?0x5c483c:0x392e2b);
  for(let i=0;i<8;i++){
    const n=[sin(tau*i/8),0,cos(tau*i/8)],u=axis(n);
    for(const side of [-1,1]){
      const p=mul(u,side*.069);
      tube(add(p,mul(n,.8)),add(p,mul(n,1.065)),.074,.047,0xb99161,5);
      tube(add(p,mul(n,1.061)),add(p,mul(n,1.148)),.059,.029,0x805338,5);
      beam(add(p,mul(n,1.1)),add(p,mul(n,1.18)),.013,0xd0ad6c);
    }
    beam(mul(n,1.041),add(mul(n,1.041),mul(u,.081)),.04,0xddbb80);
    tube(mul(n,.815),mul(n,.852),.168,.14,0xb07c53,8);
  }
  ring(Y,.879,.022,.064,0x977156);
  // Both polar masts share the normal of the equatorial belt.
  for(const sign of [-1,1]){
    const pole=mul(Y,sign);
    tube(mul(pole,.74),mul(pole,1.09),.035,.012,0xc6a679);
    for(let i=0;i<6;i++){
      const a=tau*i/6,d=[cos(a),0,sin(a)],edge=[-.05*sin(a),0,.05*cos(a)];
      const tip=add(mul(pole,1.02),mul(d,.195)),foot=add(mul(pole,.76),mul(d,.04));
      quad(sub(foot,mul(edge,.36)),sub(tip,edge),add(tip,edge),add(foot,mul(edge,.36)),0x225269);
      beam(foot,tip,.009,0xb79365);
    }
  }
  motion=-2;
  relief(4,p=>1+.037*field(p,1.5),p=>tint(0xe4ac6a,1+field(p,2)*.138));
  save('ash');
  // Generate the original canyon in its local YZ plane, then rotate the
  // entire terrain, bridges and sand together into the twins' XZ equator.
  function canyon(p){
    const d=abs(p[0]-.18*sin(p[1]*6+p[2]*1.2));
    if(d<.142)return .7;
    return .965+Math.round(field(p,2)*3)*.029;
  }
  relief(4,canyon,(p,s)=>tint(s>.14?0x672e25:canyon(p)<.8?0x411c20:field(p,2)>.19?0xc46539:0x9c4629,.95+.1*random()));
  motion=-3;globe(O,.719,0xd28b52,3);motion=0;
  for(let i=0;i<15;i++){
    const p=unit([.43*cos(i*2.4),.9,.44*sin(i*2.4)]);
    if(canyon(p)>.8)tube(mul(p,.88),mul(p,1.015+random()*.068),.082,.055,0xbf683c,7);
  }
  for(const a of [1.07,-.47,-1.71]){
    const p=[0,sin(a),cos(a)],h=.976;
    const left=add(mul(p,h),[-.33,0,0]),right=add(mul(p,h),[.33,0,0]);
    beam(left,right,.039,0x9c4b2d);
    beam(left,mul(p,h+.039),.047,0xb25f3a);beam(right,mul(p,h+.039),.045,0xb25f3a);
  }
  for(let i=0;i<data.length;i+=8){
    const x=data[i];data[i]=-data[i+1];data[i+1]=x;
  }
  save('ember');
  // Measured radii (m) along Proxy_HGT/SandColumn_Exterior at 25 m steps.
  // Local +Z runs from Ash to Ember. The two ends extend into the terrain.
  const radii=[29,29,31,32,31,30,28,26,24,23,21,20,19,18,18,18,18,18,18,18,18];
  function streamPoint(i,j){
    const a=tau*j/24,r=radii[i]/250;
    return [r*cos(a),r*sin(a),i/10-1];
  }
  for(let i=0;i<20;i++)for(let j=0;j<24;j++){
    quad(streamPoint(i,j),streamPoint(i,j+1),streamPoint(i+1,j+1),streamPoint(i+1,j),0xd8ab73,20);
  }
  save('stream');
  // Craters are depressions in the mesh with raised rims.
  const craters=Array.from({length:20},(_,i)=>[spherePoint(i,20),.095+.17*random()]);
  function lunar(p){
    let h=.99+.047*field(p,3);
    for(const [n,r] of craters){
      const d=sqrt(max(0,2-2*dot(p,n)))/r;
      if(d<1.3)h+=d<.9?-.11*(1-d*d):.036*(1-abs(d-1)*3.33);
    }
    return h;
  }
  relief(4,lunar,(p,s)=>tint(lunar(p)<.944?0x676261:0xaaa59b,.92+random()*.15));
  const pole=unit([-.4,.92,.1]);
  beam(mul(pole,.96),mul(pole,1.19),.019,0x8a6147);
  tube(mul(pole,1.12),add(mul(pole,1.2),[.09,0,0]),.035,.144,0xb3a384,10);
  save('rock');
  globe(O,1,0xffa025,4,2);save('sun');
  globe(O,1,0x359c7e,4,3);
  save('giant');
  // Island pivots sit just above sea level. Keep these separate from the
  // cloud shell so they can cross it in either direction with depth testing.
  const rocks=rng(541);
  function islet(radius,height){
    const n=19,foot=[],rim=[],turf=[];
    for(let j=0;j<n;j++){
      const a=j*tau/n,r=radius*(.85+rocks()*.21+.09*sin(3*a));
      const point=(s,h)=>[cos(a)*r*s,h,sin(a)*r*s*.83];
      foot.push(point(.66,-.074));
      rim.push(point(1,height-.023*rocks()));
      turf.push(point(.82,height+.002*rocks()));
    }
    for(let j=0;j<n;j++){
      const k=(j+1)%n;
      const basalt=tint(0x62584c,.64+.43*rocks());
      quad(foot[j],foot[k],rim[k],rim[j],basalt);
      tri(foot[j],foot[k],[.016,-.101,.003],basalt);
      quad(rim[j],rim[k],turf[k],turf[j],tint(0x95854c,.71+.3*rocks()));
      tri(turf[j],turf[k],[0,height,0],tint(0x7e934d,.84+.23*rocks()),14);
      if(j%3===0){
        const top=add(mul(rim[j],.9),[0,.009+.031*rocks(),0]);
        tube(foot[j],top,.024,.016,0x67594c,5);
        tube(top,add(top,[0,.005,0]),.017,.014,0x768548,5);
      }
    }
  }
  for(let i=0;i<3;i++){
    motion=244+i;
    const first=data.length;
    islet([.12,.146,.125][i],.011);
    for(let j=0;j<6;j++)tree([.074*cos(j),.009,.056*sin(j)],Y,.042+.028*random());
    if(i===0)cabin([0,.01,0],Y,.043);
    if(i===1){
      // A pair of unfinished golden hoops at the construction yard.
      for(const z of [-.021,.021])ring(Z,.047,.006,.008,0xdab275,10,[0,.05,z]);
      for(const x of [-.048,.048])beam([x,.047,-.036],[x,.047,.036],.007,0x977757);
    }
    if(i===2){
      for(const s of [-1,1])tube([s*.043,.007,0],[s*.037,.065,0],.025,.019,0x625245,7);
      tube([-.042,.067,0],[.042,.067,0],.022,.019,0x887155,8);
      tube([-.045,.081,0],[.044,.081,0],.014,.012,0x91a04d,7);
    }
    globe([.044,.018,0],.009,0x69f7ec,1,1);
    for(let j=first;j<data.length;j+=8){
      data[j]*=.84;data[j+2]*=.84;
      data[j+1]*=data[j+1]<0?1.98:.76;
    }
  }
  save('islands');
  globe(O,1,0x8c8996,3,4);save('quantum');
  motion=-5;globe(O,100.62/107,0xff7021,3,7);motion=0;
  for(const p of [[.32,.59,.74],[-.73,.22,.62],[.5,-.76,.35],[-.33,-.49,-.81],[.63,.64,-.44]].map(unit)){
    tube(mul(p,.72),mul(p,1.085),.5,.23,0x542325,9);
    tube(mul(p,1.085),mul(p,1.093),.194,.184,0xffbc3b,9,1);
    tube(mul(p,1.093),mul(p,1.16),.084,0,0xff812a,6,1);
  }
  save('lantern');

  // Spherical Voronoi: intersect every bisector half-space in the tangent
  // plane of a site, then normalize the polygon back onto the unit sphere.
  function cell(p,sites){
    const x=axis(p),y=cross(p,x);
    let poly=[[-2,-2],[2,-2],[2,2],[-2,2]].map(([s,t])=>add(p,add(mul(x,s),mul(y,t))));
    for(const q of sites){
      if(q===p)continue;
      const plane=sub(p,q),out=[];
      poly.forEach((a,i)=>{
        const b=poly[(i+1)%poly.length],u=dot(a,plane),v=dot(b,plane);
        if(u>=0)out.push(a);
        if((u>=0)!==(v>=0))out.push(lerp(a,b,u/(u-v)));
      });
      poly=out;
    }
    return poly.map(unit);
  }
  const jagged=(i,n)=>unit(add(spherePoint(i,n),[random()*.12-.06,random()*.12-.06,random()*.12-.06]));
  const sites=Array.from({length:116},(_,i)=>jagged(i,116));
  const towerSite=sites.filter(p=>p[0]>=-.95).sort((a,b)=>dot(b,[-.91,-.23,.31])-dot(a,[-.91,-.23,.31]))[0];
  globe(O,40/320,0x060511,3,5);
  for(const p of sites){
    // Leave openings through the crust, especially at the old settlement.
    if(p[2]>.895||p[0]<-.95||p[2]<-.975||dot(p,[.88,.38,.28])>.941)continue;
    const frozen=abs(p[1])>.922;
    const edges=cell(p,sites);
    const r=.97+random()*.06;
    const base=frozen?0xbcc6cf:pick([0x3b4a6e,0x334464,0x465478,0x4a5980,0x384c70]);
    motion=frozen||random()<.35?0:125+random()*1110;
    if(p===towerSite){
      motion=999;
      tube(mul(p,.85),mul(p,.42),.12,.064,0x806b59,8);
      ring(p,.1,.02,.016,0xcfa56b,8,mul(p,.52));
      globe(mul(p,.42),.032,0xffd684,1,1);
    }
    const rim=edges.map(v=>mul(unit(lerp(v,p,.055)),r));
    const lower=rim.map(v=>mul(lerp(v,p,.08),.86));
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length;
      const a=rim[i],b=rim[j],mid=mul(unit(lerp(lerp(a,b,.46),p,.06*field(a,8))),r-.012);
      const surface=tint(base,.93+.12*random());
      tri(a,mid,mul(p,r+.016),surface);tri(mid,b,mul(p,r+.016),surface);
      tri(a,mid,lower[i],0x171a2f);tri(mid,b,lower[j],0x171a2f);
      tri(mid,lower[i],lower[j],frozen?0x7c89a3:0x211f38);
      tri(lower[j],lower[i],mul(p,.83),0x562c37,8);
      if(random()<.39)beam(lower[i],lower[j],.004,0xbe5939,1);
    }
    if(!frozen&&p[1]>.17&&random()<.43){
      for(const s of [-1,1]){
        const u=mul(axis(p),s*.045);
        tube(add(mul(p,.9),u),add(mul(p,.62),u),.044,.014,0xa27359,5);
      }
      tube(mul(p,.68),mul(p,.695),.14,.14,0x835f54,5);
      globe(mul(p,.674),.016,0xffab60,0,1);
    }
    motion=0;
  }
  for(const s of [1,-1]){
    const pole=[0,s,0];
    tube(mul(pole,.956),mul(pole,1.032),.239,.186,0x897e71,12);
    globe(mul(pole,1.023),.127,0x837c75,2);
    for(let i=0;i<5;i++){
      const p=[.14*cos(i*tau/5),s*1.03,.14*sin(i*tau/5)];
      beam(p,add(p,mul(pole,.079)),.011,0xccac81);
    }
  }
  for(const angle of [1.34,3.8,5.49]){
    const p=unit([.89*cos(angle),.38,.89*sin(angle)]);
    for(let j=0;j<3;j++){
      const edge=add(mul(p,.962),mul(axis(p),.082*(j-1)));
      tube(edge,add(edge,mul(p,.136+.045*j)),.049,.031,0x817979,5);
      globe(add(edge,mul(p,.135+.045*j)),.022,0xffbb6d,0,1);
    }
  }
  save('brittle');

  function thorn(a,b,width,steps){
    const v=unit(sub(b,a)),u=axis(v),w=cross(v,u);
    let last=a;
    for(let j=1;j<=steps;j++){
      const t=j/steps,side=around(u,w,j*2.42);
      const p=add(lerp(a,b,t),mul(side,width*sin(t*Math.PI)*.72));
      const r=width*(1-.87*t);
      tube(last,p,r+width/steps,r,pick([0x453e36,0x514738,0x312d30]),6);
      tube(p,add(p,add(mul(side,r*2.75),mul(v,r*.74))),r*.63,0,0x77674d,5);
      last=p;
    }
  }
  // Separate chunks of ice, with a real volume of interlaced roots between them.
  globe(O,.335,0xc4d9ce,3,6);
  for(let i=0;i<6;i++){
    const a=i*tau/6+.08*sin(i*13.37);
    const p=unit([cos(a),sin(a),i%2?.62:-.35]),u=axis(p),v=cross(p,u);
    const shell=[];
    for(let j=0;j<9;j++){
      const edge=around(u,v,j*tau/9);
      const k=.24+random()*.24;
      shell.push([mul(unit(add(p,mul(edge,k))),.99+.083*random()),
        add(mul(p,.57+.21*random()),mul(edge,k*.84))]);
    }
    for(let j=0;j<9;j++){
      const [a,b]=shell[j],[c,d]=shell[(j+1)%9];
      tri(a,c,mul(p,1.04),pick([0xd0e7ed,0xafcddd,0xc5dfe9]));
      tri(a,b,c,0x6499b6);tri(b,c,d,pick([0x57758b,0x365571,0x4d7390]));
      tri(b,d,mul(p,.56),0x514d47);
    }
    thorn(mul(p,.24),add(mul(p,.85),mul(u,.13)),.156,6);
    const q=[cos(a+.5),sin(a+.5),.15];
    thorn(mul(q,.34),mul(q,1.12+random()*.16),.072,6);
    const t=[cos(a),sin(a),0];
    thorn(add(mul(t,.26),[0,0,.19]),add(mul(q,.59),[0,0,.74]),.083,6);
    const tip=add(mul(q,.48),[0,0,.57]);
    thorn(tip,add(mul(t,.84),[0,0,.37]),.062,6);
    thorn(tip,add(mul(t,.12+.18*random()),[0,0,.88]),.036,6);
    thorn(add(mul(t,.22),[0,0,-.31]),add(mul(t,.5),[0,0,-.87]),.076,6);
  }
  save('dark');
  relief(3,p=>.83+.147*field(p,1.86),p=>p[0]>.21?0x80b2d2:field(p,2)>.28?0xc7dde2:0x70919c);
  for(let j=0;j<38;j++){
    const a=j*2.4,r=.67*random(),p=[.28,r*cos(a),r*sin(a)];
    tube(p,add(p,[.6+random()*(1.18-r),.06*cos(a),.06*sin(a)]),.1+random()*.12,0,pick([0x82cbe5,0x639bbc,0xc4edf2]),5);
  }
  motion=-19;
  globe([-.78,0,0],.15,0x93cddf,2);
  save('comet');

  // Structural trusses, rings, window lights and radial docking arms.
  const bronze=0x95724e,stone=0xc8af7c,metal=0x403b41,light=0x95ecff;
  // The two sunward spires lie along +Z, the two chambers along Y.
  for(const side of [-1,1]){
    const c=[0,.51*side,-.25],r=side>0?.38:.29;
    ring(Z,r,.04,.06,bronze,10,c);
    globe(c,r*.77,0x635248,2);
    tube(c,add(c,[0,0,side>0?.96:.76]),r*.62,.012,stone,8);
    ring(Z,r*.57,.02,.04,bronze,10,add(c,[0,0,.17]));
    globe(add(c,[0,0,-r*.73]),.098,light,1,1);
    for(const s of [-1,1])beam([s*.18,side*.48,-.29],[s*.18,side*.115,-.29],.015,bronze);
  }
  save('sunstation');
  // The probe departs along local -X. The control and damaged launch
  // modules stay with the rear hub. Both forward trusses come loose.
  motion=-11;
  tube([.48,0,0],[.94,0,0],.2,.058,bronze,10);
  for(const a of [0,tau/3]){
    const p=[.7,.33*cos(a),.33*sin(a)];
    beam([.7,0,0],p,.09,stone);
    globe(p,.16,0x376d60,1);
    ring([1,0,0],.17,.025,.023,bronze,8,p);
    tube(p,[.7,.74*cos(a),.74*sin(a)],.138,.01,stone,4);
  }
  for(let i=0;i<9;i++){
    motion=i<3?-13:i<6?-12:-11;
    const x=-.98+i*.18;
    const point=(x,a)=>[x,.158*cos(a),.158*sin(a)];
    for(let j=0;j<3;j++){
      const a=tau*j/3;
      beam(point(x,a),point(x+.18,a),.021,stone);
      beam(point(x,a),point(x+.18,a+tau/3),.013,bronze);
    }
    if(i%3===0)ring([1,0,0],.18,.028,.03,bronze,9,[x,0,0]);
  }
  save('probe');
  globe(O,.73,0x285948,2);
  ring([1,0,0],.8,.085,.105,bronze,9);
  for(let i=0;i<6;i++){
    const a=tau*i/6;
    beam([-.5,0,0],[0,.78*cos(a),.78*sin(a)],.086,stone);
    globe([0,.82*cos(a),.82*sin(a)],.075,light,0,1);
  }
  tube([.5,0,0],[1,0,0],.39,.03,stone,6);
  save('tracker');
  // Simplified probe for the generated-geometry fallback and software renderer.
  // Two sets of four lamps share the same inset luminous material as the GLB.
  {
    const X=[1,0,0],ivory=0xf2dfc0,rim=0x724435,well=0x30202b,core=0xa4d4ff;
    tube([-.93,0,0],[.97,0,0],.302,.042,ivory,6);
    ring(X,.234,.056,.05,rim,6,[-.956,0,0]);
    ring(X,.656,.039,.052,rim,8,[-.59,0,0]);
    ring(X,.656,.044,.018,well,8,[-.59,0,0]);
    function pod(angle,x,length,radius,width){
      const u=[0,cos(angle),sin(angle)],v=cross(X,u);
      const axisPoint=s=>add([x+s*length,0,0],mul(u,radius));
      for(let j=0;j<4;j++){
        const n=around(u,v,j*tau/4),t=cross(X,n);
        const tile=(inset,w,lift,col,mat=0)=>{
          const p=(s,k)=>add(axisPoint(s),add(mul(n,width+lift),mul(t,k*width)));
          quad(p(inset,-w),p(1-inset,-w),p(1-inset,w),p(inset,w),col,mat);
        };
        tile(0,1,0,ivory);
        tile(.095,.8,.002,well);
        tile(.23,.38,.004,core,1);
      }
      for(const s of [0,1]){
        const p=axisPoint(s),dir=mul(X,s?1:-1);
        const corner=(i,j)=>add(p,add(mul(u,i*width),mul(v,j*width)));
        quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1),ivory);
        tube(p,add(p,mul(dir,.012)),width,width,well,4,0,u);
        tube(add(p,mul(dir,.012)),add(p,mul(dir,.016)),width*.48,width*.48,core,4,1,u);
      }
    }
    for(let i=0;i<4;i++){
      const a=tau*i/4,b=a+tau/8;
      beam([-.59,0,0],[-.59,.71*cos(b),.71*sin(b)],.063,ivory);
      pod(b,-.73,.36,.736,.106);
      beam([.1,0,0],[.19,.318*cos(a),.318*sin(a)],.087,rim);
      pod(a,.085,.608,.338,.106);
    }
  }
  save('scout');
  globe(O,40/94,0xebfbff,3,1);
  ring(Z,.62,.022,.01,light,40,O,1);
  save('hole');
  const station=O;
  ring(Y,.31,.052,.136,bronze,8,station);
  globe(station,.174,0x795d4f,1);
  for(let i=0;i<4;i++){
    const p=add(station,[.31*sin(i*tau/4),0,.31*cos(i*tau/4)]);
    beam(add(p,[0,-.21,0]),add(p,[0,.26,0]),.061,stone);
    globe(add(p,[0,.26,0]),.034,light,0,1);
  }
  save('white');

  // The Stranger is a cylinder. Its river follows the inside of the habitat.
  const polar=(a,r,z)=>[r*cos(a),r*sin(a),z];
  ring(Z,.681,.037,.207,0x313737,64);
  for(const s of [-1,1]){
    ring(Z,.656,.079,.022,0x554936,64,[0,0,s*.223]);
    ring(Z,.685,.009,.016,0xb2996c,64,[0,0,s*.251]);
  }
  const river=t=>.056*sin(t*3)+.033*cos(t*8);
  for(let i=0;i<108;i++){
    const a=tau*i/108,b=tau*(i+1)/108;
    const bank=(t,s)=>polar(t,.607,river(t)+s*.05);
    const water=i%7?0x468d7a:0x7eb499;
    quad(bank(a,1),bank(a,-1),bank(b,-1),bank(b,1),water,10);
    for(const s of [-1,1]){
      const p=polar(a,.596,s*.21),q=polar(b,.596,s*.21);
      quad(bank(a,s),bank(b,s),q,p,pick([0x7b7844,0x586439,0x536442]));
      if(random()<.58)tree(lerp(p,bank(a,s),random()*.6),polar(a,-1,0),.036+random()*.066);
      if(i%11===0)cabin(lerp(p,bank(a,s),.71),polar(a,-1,0),.035);
    }
    if(!(i%3)){
      beam(polar(a,.72,-.24),polar(a,.72,.24),.017,bronze);
      globe(polar(a,.666,.244),.009,0x80cfad,0,1);
    }
  }
  // Landmarks sit on the flood's path, keyed to the travel time from the dam.
  const bend=seconds=>.53+seconds*tau/62;
  const towerAngle=bend(schedule.isles-schedule.dam),bridgeAngle=bend(schedule.bridge-schedule.dam);
  const towerAt=r=>polar(towerAngle,r,river(towerAngle)-.071);
  motion=247;
  tube(towerAt(.613),towerAt(.462),.034,.026,0xac8051,7);
  for(const r of [.493,.532,.571])tube(towerAt(r),towerAt(r-.009),.047,.039,0x453f33,7);
  tube(towerAt(.463),towerAt(.423),.053,.003,0x303e39,7);
  motion=250;globe(towerAt(.475),.027,0x4ceba5,1,1);
  motion=249;globe(polar(bend(schedule.lowlands-schedule.dam),.557,river(bend(schedule.lowlands-schedule.dam))+.06),.018,0x50ffc2,1,1);
  motion=248;
  for(let i=0;i<9;i++){
    const z=river(bridgeAngle)+(i-4)*.017;
    beam(polar(bridgeAngle-.048,.557,z),polar(bridgeAngle+.048,.557,z),.009,0xa0794e);
  }
  motion=-4;
  for(let i=0;i<8;i++)beam(polar(.53,.62-i*.013,-.2),polar(.53,.62-i*.013,.2),.014,0x65503e);
  motion=-1;
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    for(let j=-4;j<4;j++){
      const p=a+j*.066,q=p+.066;
      quad(polar(p,.714,0),polar(p,1,0),polar(q,1,0),polar(q,.714,0),j%2?0x23584e:0x32655b);
      beam(polar(p,.714,0),polar(p,1,0),.006,metal);
      beam(polar(p,1,0),polar(q,1,0),.007,bronze);
    }
  }
  save('stranger');

  // The low-detail exterior contains no ocean. This layer is only drawn
  // when the observer turns down the cloud cover. All distances are radii.
  globe(O,seaLevel,0x1f8985,4,17);
  // A rocky outcrop underneath the eye of the polar cyclone.
  const start=data.length;
  islet(.137,.045);
  const towerHeight=(GD.tower-GD.ocean)/GD.cloudTop;
  tube(O,[0,towerHeight-.015,0],.051,.033,0x9a8057,6);
  for(const y of [.056,.158,towerHeight-.017])ring(Y,.044,.007,.008,0xd3b986,8,[0,y,0]);
  globe([0,towerHeight-.013,0],.013,0x89e4de,1,1);
  for(let i=start;i<data.length;i+=8)data[i+1]+=seaLevel;

  // The far-side island is caught in a thicket of twisted roots.
  const far=data.length;
  motion=240;
  islet(.128,.023);
  for(let i=0;i<7;i++){
    let p=[0,.039,0];
    for(let j=1;j<=6;j++){
      const angle=i*2.4+.48*j;
      const q=[.026*j*cos(angle),.024+.071*sin(j*.61+i*.37),.026*j*sin(angle)];
      tube(p,q,.029-.003*j,.024-.003*j,0x352e29,6);
      if(j%2)tube(q,add(q,[.02*sin(i),.038,.015*cos(i)]),.012,0,0x5c4e3e,5);
      p=q;
    }
  }
  globe([0,.077,0],.017,0xe0edbc,1,1);
  const thicket=data.splice(far);
  for(let j=0;j<thicket.length;j+=8){
    thicket[j+1]*=.74;
  }
  meshes.islands=new Float32Array([...meshes.islands,...thicket]);


  // A corrugated funnel opens into a bank of wind-swept clouds. Broken
  // arcs of spray follow the curvature of the sea at its base.
  for(let storm=0;storm<6;storm++){
    motion=[251,252,253,254,239,255][storm];
    const polar=storm===0,hand=storm===5?-1:1;
    const breadth=[1.23,1.06,.89,1.16,.95,.91][storm];
    const sides=polar?48:32, rows=24;
    const capHeight=GD.cloudBase/GD.cloudTop-(polar?.032:.014);
    const funnel=(f,theta)=>{
      const a=theta+hand*f*4.2;
      const r0=polar?.119+.033*f:.02+.034*f+.014*(1-f)**8;
      const r=(r0+.082*f**6*breadth)*(1+.074*sin(5*a)+.072*cos(3*a-8*f)+.08*sin(38*f+hand*theta*2));
      const drift=polar?0:.019*sin(f*4.5+storm)*sin(f*Math.PI);
      return [r*cos(theta)+drift,seaLevel-.006+(capHeight-seaLevel+.006)*f+.009*sin(3*a+storm)*f,r*sin(theta)+.6*drift];
    };
    const crown=(f,t)=>{
      const [x,h,z]=funnel(1,t),angle=t-3.9*f*hand;
      const r=hypot(x,z)*(1-.78*f+.032*sin(7*angle+storm));
      const wave=.007*sin(17*f+3*angle)+.005*cos(6*angle+f*23);
      const y=h+.038*sin(Math.PI*f)-.05*f**4+wave;
      return [r*cos(t),y,r*sin(t)];
    };
    for(let j=0;j<rows;j++){
      const f=j/rows,g=(j+1)/rows;
      for(let k=0;k<sides;k++){
        const a=k*tau/sides,b=(k+1)*tau/sides;
        const value=.8+.18*cos(39*f+hand*(a+b))+.08*sin(5*a+19*f)+.28*f;
        const shade=lerp(rgb(0x21473a),rgb(0x748a54),f**3);
        quad(funnel(f,a),funnel(f,b),funnel(g,b),funnel(g,a),mul(shade,value),18);
        if(j===rows-1){
          let left=funnel(1,a),right=funnel(1,b);
          for(let l=1;l<=10;l++){
            const u=l/10,nextLeft=crown(u,a),nextRight=crown(u,b);
            const tone=lerp(rgb(0x8b9d6a),rgb(0x123f34),u*u);
            quad(left,right,nextRight,nextLeft,tone,19);
            left=nextLeft;right=nextRight;
          }
        }
      }
    }
    for(let arm=0;arm<3;arm++){
      const wisp=(u,w)=>{
        const theta=arm*tau/3+u*hand*2.8;
        const r=(polar?.18:.085)+(.087+.013*arm)*u+w*sin(Math.PI*u);
        const y=capHeight+.011-.056*u+.008*sin(4*theta+storm);
        return [r*cos(theta),y,r*sin(theta)];
      };
      for(let k=0;k<28;k++){
        const f=k/28,g=(k+1)/28;
        quad(wisp(f,0),wisp(g,0),wisp(g,.021),wisp(f,.021),0x72875d,19);
      }
      const foam=(f,w)=>{
        const a=2.094*arm+f*hand*4.9;
        const r=(polar?.13:.024)+f*(polar?.082:.091)+.004*sin(13*f+arm)+w*(1-f);
        return [cos(a)*r,sqrt((seaLevel+.002)**2-r*r),sin(a)*r];
      };
      for(let j=0;j<23;j++){
        const f=j/23,g=(j+1)/23;
        quad(foam(f,0),foam(g,0),foam(g,.013),foam(f,.013),lerp(rgb(0xb8eee0),rgb(0x258a85),f),18);
      }
    }
  }
  save('sea');
  // Hearthian map satellite. Build in metres, with the camera looking down
  // +Z. The body pivot is at the barrel, above the centre of the array.
  {
    const iron=0x424149,steel=0x929599,bone=0xd6cbb4,brass=0xc18b4d,bronze=0x805134;
    const disc=(z,h,r,col,n=24,m=0)=>tube([0,0,z],[0,0,z+h],r,r,col,n,m);
    const plate=(x,y,z,w,h,d,col)=>{
      const p=(i,j,k)=>[x+i*w/2,y+j*h/2,z+k*d/2];
      for(const s of [-1,1]){
        quad(p(-1,-1,s),p(1,-1,s),p(1,1,s),p(-1,1,s),col);
        quad(p(-1,s,-1),p(1,s,-1),p(1,s,1),p(-1,s,1),col);
        quad(p(s,-1,-1),p(s,1,-1),p(s,1,1),p(s,-1,1),col);
      }
    };
    // Oak staves, dark steel hoops and the fasteners at the ends.
    disc(-.72,1.36,.65,iron);
    for(let i=0;i<24;i++){
      const a=i*tau/24;
      const edge=(u,z)=>[.67*cos(a+u),.67*sin(a+u),z];
      quad(edge(0,-.69),edge(.253,-.69),edge(.253,.62),edge(0,.62),
        [0x935238,0xa86440,0xb57748,0x995133,0x824935][i%5]);
      if(i%2)for(const z of [-.665,.59])globe([.688*cos(a),.688*sin(a),z],.026,brass,0);
    }
    for(const z of [-.665,-.315,.22,.59]){
      disc(z-.051,.102,.686,iron);disc(z-.036,.072,.692,steel);
    }
    tube([0,0,-.73],[0,0,-.98],.595,.39,steel,16);
    disc(-1.02,.08,.32,iron,12);disc(-1.09,.08,.16,brass,12);
    tube([0,0,-1.09],[0,0,-1.68],.04,.015,steel);
    // The little rear display is actual geometry, viewed from -Z. Each
    // segment has a bit in the readout mask shared by both renderers.
    plate(0,.452,-.851,.669,.304,.36,steel);
    plate(0,.452,-1.036,.602,.253,.026,0x0b2226);
    const bars=[[0,1,1],[1,.5,0],[1,-.5,0],[0,-1,1],[-1,-.5,0],[-1,.5,0],[0,0,1]];
    for(let digit=0;digit<3;digit++)for(let i=0;i<7;i++){
      const [u,v,h]=bars[i],x=.186-digit*.16-u*.052,y=.452+v*.092;
      const a=h?.048:.01,b=h?.01:.038;
      motion=-32-7*digit-i;
      quad([x-a,y-b,-1.05],[x+a,y-b,-1.05],[x+a,y+b,-1.05],[x-a,y+b,-1.05],0x8ff9df,1);
    }
    motion=0;
    ring(Z,.023,.006,.003,0x8ff9df,10,[-.243,.523,-1.052],1);
    for(const s of [-1,1]){
      plate(.57*s,-.34,0,.15,.28,.43,iron);
      plate(.642*s,-.34,0,.04,.23,.37,bone);
      for(const z of [-.1,0,.1])plate(.666*s,-.34,z,.014,.16,.034,iron);
      tube([.4*s,-.27,-.79],[.73*s,-.56,-1.48],.018,.008,steel);
    }
    // Camera barrel, recessed glass and the circular, hinged lens cover.
    disc(.64,.09,.53,bronze);disc(.73,.37,.42,iron);
    for(const z of [.74,.85,1.06])disc(z,.046,.44,steel);
    disc(.9,.13,.423,0x795743);
    ring(Z,.39,.048,.054,brass,24,[0,0,1.12]);
    disc(1.104,.02,.35,0x14202a);
    for(let i=0;i<6;i++){
      const r=.333-i*.043,q=r-.043,z=1.123+.016*i;
      tube([0,0,z],[0,0,z+.016],r,q,[0x375261,0x213948,0x192835,0x152334,0x101827,0x0b1320][i],24);
    }
    globe([-.129,.157,1.177],.033,0xb4e7e1,1,1);
    globe([-.177,.085,1.176],.014,0x81b5ca,0,1);
    const lid=[0,.78,.87],axisLid=unit([0,.42,1]);
    tube(sub(lid,mul(axisLid,.04)),add(lid,mul(axisLid,.04)),.411,.411,bone,24);
    ring(axisLid,.4,.023,.053,bronze,24,lid);
    tube([-.18,.434,1.01],[.18,.434,1.01],.066,.066,iron,10);
    // Instrument boxes and the red tracking light on its raised socket.
    plate(-.19,.676,-.2,.3,.128,.504,iron);
    plate(.213,.667,-.168,.28,.125,.4,steel);
    plate(.213,.733,-.168,.207,.012,.323,0x344349);
    const lamp=(a,b,r,col,m=0)=>tube(add(deepBeacon,[0,a,0]),add(deepBeacon,[0,b,0]),r,r,col,12,m);
    lamp(-.24,-.145,.135,brass);lamp(-.15,-.086,.116,iron);
    lamp(-.09,.09,.092,0xe02e34,1);lamp(.09,.112,.098,steel);
    for(const y of [-.055,.055])lamp(y,y+.009,.096,0x842330);
    for(const x of [-.38,.38]){
      plate(x,-.406,.63,.174,.156,.128,iron);
      for(const dx of [-.04,.04])globe([x+dx,-.406,.702],.025,0x6af8dd,1,1);
    }
    // The booms end in shallow, faceted reflectors with three feed supports.
    for(const s of [-1,1]){
      const at=(x,y=0,z=0)=>[s*x,y,z];
      tube(at(.55),at(.82),.161,.123,steel,10);
      beam(at(.78),at(2.822),.086,bone);
      for(const x of [.83,1.62,1.69,2.51])tube(at(x),at(x+.046),.091,.091,brass,8);
      plate(2.822*s,0,0,.21,.23,.26,steel);
      const center=at(2.822,0,.115),n=unit([-.18*s,.072,1]),u=axis(n),v=cross(n,u);
      const point=(i,t)=>add(center,add(mul(around(u,v,i*tau/18),.45*t),mul(n,.173*t*t)));
      const tip=add(center,mul(n,.39));
      for(let i=0;i<18;i++){
        const a=point(i,.5),b=point(i+1,.5),c=point(i+1,1),d=point(i,1);
        tri(center,a,b,bronze);
        quad(a,b,c,d,i%3===0?0xba874e:0xc79658);
        if(i%3===0)beam(a,d,.009,bronze);
        if(i%6===0)beam(d,tip,.011,iron);
      }
      ring(n,.45,.013,.016,steel,18,add(center,mul(n,.173)));
      tube(sub(tip,mul(n,.052)),tip,.037,.026,iron,8);
    }
    // Single folding array, with copper bus bars on one side and a dark back.
    tube([0,-.6,0],[0,-.99,0],.138,.093,steel,10);
    plate(0,-2,0,.792,2.05,.085,bronze);
    plate(0,-2,-.044,.708,2,.01,0x3e414d);
    plate(0,-2,.045,.742,2,.008,0xda9a50);
    for(const s of [-1,1]){
      plate(.39*s,-2,0,.042,2,.118,bone);
      plate(.28*s,-2,-.06,.025,2,.03,steel);
      for(let i=0;i<8;i++){
        plate(.178*s,-1.159-i*.24,.052,.316,.215,.008,
          [0x745745,0x916438,0x80583a,0x715948][(i+(s+1))%4]);
        for(let j=0;j<3;j++)plate(s*(.073+j*.099),-1.159-i*.24,.059,.006,.214,.009,brass);
      }
    }
    plate(0,-3.11,0,.724,.2,.061,brass);
    for(const y of [-.993,-3.017]){
      tube([-.46,y,0],[.46,y,0],.067,.067,steel,10);
      for(const s of [-1,1])tube([.349*s,y,0],[.438*s,y,0],.103,.103,bone,10);
    }
    for(let i=0;i<data.length;i+=8)for(let j=0;j<3;j++)data[i+j]/=modelMetres.deep;
  }
  save('deep');
  return meshes;
})();
