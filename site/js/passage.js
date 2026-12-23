'use strict';

// Render frame zero once behind the mask, before layout rebuilds the
// current frame. Keep the old loop and camera intact for timeline seeks.
const eyeOpens=4.26;
let openingFrame;
function preparePassage(){
  if(sim.t<schedule.mask+eyeOpens){
    openingFrame=null;
    return;
  }
  const key=[W,H,dpr,options.realScale,options.orbits,options.light].join('|');
  if(openingFrame?.key===key)return;
  const state={...sim},camera={...view},follow=tracked,amount=blend;
  try{
    Object.assign(sim,{t:0,moon:3,focus:null,hover:null,quiet:true,inside:false,inspectScout:false,photo:false});
    Object.assign(view,homeView);
    blend=0;
    lastLayout=undefined;
    layout();positionCamera();
    const c=surface(screenMap.width,screenMap.height);
    c.setTransform(dpr,0,0,dpr,0,0);
    drawSystem(c,0);
    openingFrame={key,canvas:c.canvas};
  }finally{
    Object.assign(sim,state);Object.assign(view,camera);
    blend=amount;tracked=follow;lastLayout=undefined;
  }
}

// Keep the top eye on the optical axis. Its diamond reaches the farthest
// corner exactly as the new loop takes over, at the same projection.
function nomaiMask(c,time){
  const unit=min(H,W*1.12)/496,end=LOOP-schedule.mask;
  const remaining=(end-time)*(1-.84*smooth(eyeOpens,end,time));
  const distance=remaining+1.64*unit*20/((W+H)/2+2)-.045;
  c.save();c.translate(W/2,H/2);
  const opening=smooth(eyeOpens,eyeOpens+.36,time);
  function plane(z,draw){
    if(distance-z<.012)return;
    const k=1.64*unit/(distance-z);
    c.save();c.scale(k,k);draw();c.restore();
  }
  function face(color,...p){
    c.fillStyle=color;c.beginPath();c.moveTo(p[0],p[1]);
    for(let j=2;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);
    c.closePath();c.fill();
  }
  function stripe(color,width,...p){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(p[0],p[1]);
    for(let j=2;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);
    c.stroke();
  }
  function halves(draw){
    c.save();draw();c.scale(-1,1);draw();c.restore();
  }
  function diamond(r,color){
    face(color,0,-r,r,0,0,r,-r,0);
  }
  function eye(x,y){
    c.save();c.translate(x,y);
    // Alternating bevels of the stone, metal channel and inner throat.
    for(const [width,upper,lower] of [
      [58,'#1b1719','#110e12'],[55,'#574e4a','#382d2c'],[51,'#746860','#4e4442'],
      [46,'#261f20','#1b151a'],[44,'#695e53','#857971'],[39,'#312b2d','#423e40'],
      [35,'#1a1412','#534743'],[32,'#3c342d','#8c7b6c'],[28,'#332b25','#4c3f34'],
      [24,'#171214','#312719'],[21,'#040305','#0c0909']
    ]){
      face(upper,-width,0,0,-width,width,0);
      face(lower,-width,0,width,0,0,width);
    }
    diamond(22,'#030202');
    c.restore();
  }
  function band(r1,r2,a,b,color){
    c.beginPath();c.arc(0,54,r2,a,b);
    c.arc(0,54,r1,b,a,true);c.closePath();c.fillStyle=color;c.fill();
  }
  // The light source is just above the central ridge.
  plane(-.13,()=>{
    halves(()=>{
      // Interrupted outer arc with engraved, studded bands.
      band(151,206,-.065,.588,'#241b18');
      band(171,202,-.06,.585,'#584940');
      band(171,186,-.06,.55,'#221c1b');
      band(146,174,-.12,.27,'#70645b');
      face('#3f342e',145,35,173,35,166,44,144,45);
      band(145,152,-.125,.24,'#9e8873');
      band(162,202,.69,1.44,'#493b34');
      band(168,183,.75,1.43,'#272223');
      band(142,168,.72,1.27,'#77675a');
      band(144,155,.9,1.19,'#a59485');
      band(155,195,-1.47,-.59,'#332a27');
      band(163,187,-1.42,-.61,'#675b50');
      band(162,176,-1.4,-.85,'#8a7868');
      face('#62544a',142,-46,153,-68,163,-61,187,-67,178,-43);
      face('#211c19',142,-46,178,-43,172,-38,140,-40);
      for(let j=-13;j<=13;j++){
        if(j<0&&j>-7||j===6)continue;
        const a=j*.095;
        c.save();c.translate(193*cos(a),54+193*sin(a));c.rotate(a);
        face('#30231c',-4,0,-2,-4,2,-4,4,0,2,4,-2,4);
        stripe('#8d7361',.9,-4,0,-2,4,2,4);c.restore();
      }
      // Spokes cross the empty space between the brow, cheek and crown.
      stripe('#332928',34,70,21,138,102,166,100);
      stripe('#8b7b6b',18,70,17,138,93,163,91);
      stripe('#3c302c',3,82,24,139,86,164,84);
      stripe('#181417',24,72,51,161,157);
      stripe('#554738',7,73,51,164,155);
      stripe('#171416',29,60,67,111,135,106,161,43,206);
      stripe('#6f625a',17,51,64,100,135,97,154,44,192);
      stripe('#a38f7f',4,51,74,94,136,91,150,48,183);
      stripe('#241f20',3,53,62,101,136,98,156,54,185);
      stripe('#1d1616',26,6,-26,8,-106,45,-133);
      stripe('#65554c',5,13,-45,14,-101,46,-128);
    });
  });
  plane(-.045,()=>{
    halves(()=>{
      face('#322b29',0,-36,50,-77,62,-63,26,-18);
      stripe('#7e7065',11,13,-34,42,-63,49,-55,40,-46);
      face('#463935',0,12,94,54,55,108,29,119,18,180,0,180);
      face('#918073',0,23,78,47,51,101,23,112,13,174,0,174);
      stripe('#392d2b',3,60,78,32,104,25,152,10,166);
      stripe('#30272a',3,44,73,20,103,16,143,1,157);
      stripe('#352a27',3,33,69,11,93,7,118);
      stripe('#b9a58b',2,27,71,10,90);
    });
    face('#523a2b',-10,44,0,31,10,44,8,149,0,160,-8,149);
    face('#b49773',0,38,5,45,4,148,0,151,-5,148,-5,45);
    stripe('#f1d8a8',1.5,0,46,0,146);
    stripe('#271e1f',3,-84,25,0,-58,84,25);
    stripe('#87796a',6,-84,29,0,-55,84,29);
    eye(-44,44);eye(44,44);eye(0,0);
  });
  // Vignette in object space darkens the outer rim, not the empty sky.
  plane(-.045,()=>{
    const shade=c.createRadialGradient(0,54,9,0,40,230);
    shade.addColorStop(0,'#0d06111a');shade.addColorStop(.56,'#07040a66');
    shade.addColorStop(.86,'#020206ba');shade.addColorStop(1,'#000');
    c.fillStyle=shade;c.fillRect(-265,-240,530,540);
  });
  if(opening&&openingFrame){
    const r=1.64*unit*20*opening/(distance+.045);
    c.beginPath();c.moveTo(0,-r);c.lineTo(r,0);c.lineTo(0,r);c.lineTo(-r,0);c.closePath();
    c.save();
    c.shadowColor='#7adfff';c.shadowBlur=18*dpr;
    c.strokeStyle='#c9faff';c.lineWidth=3*unit;c.globalAlpha=opening;
    c.stroke();c.restore();
    c.clip();
    // The sky is a separate canvas underneath the transparent scene.
    c.clearRect(-W/2,-H/2,W,H);
    c.drawImage(openingFrame.canvas,-W/2,-H/2,W,H);
  }
  c.restore();
}

function drawPassage(c,t){
  const flash=t-schedule.whiteout;
  c.save();
  if(flash<0){
    const sun=byId.sun;
    const x=sun.visible?clamp(sun.sx,0,W):W/2,y=sun.visible?clamp(sun.sy,0,H):H/2;
    const strength=smooth(sun.visible&&!sim.inside&&!sim.inspectScout?-1:-4,0,flash);
    const reach=hypot(max(x,W-x),max(y,H-y));
    const g=c.createRadialGradient(x,y,0,x,y,reach*(.34+strength*1.15));
    g.addColorStop(0,'#fff');g.addColorStop(.68,'#fff');
    g.addColorStop(.83,'#8ff8ff');g.addColorStop(1,'#478dff00');
    c.globalAlpha=strength;c.fillStyle=g;c.fillRect(0,0,W,H);
  }else{
    const grey=Math.round(252*(1-smooth(1.25,3.8,flash)));
    c.fillStyle='rgb('+grey+','+grey+','+grey+')';c.fillRect(0,0,W,H);
    const u=t-schedule.mask;
    if(u>=0){
      nomaiMask(c,u);
      c.fillStyle='rgba(0,0,0,'+(1-smooth(0,3.42,u))+')';c.fillRect(0,0,W,H);
    }
  }
  c.restore();
}
