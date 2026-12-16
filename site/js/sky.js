'use strict';
// Static, seeded backdrop. Only a handful of foreground stars redraw each frame.
const TAU = Math.PI*2;
const {sin,cos,abs,hypot,min,max,pow,sqrt} = Math;
const clamp=(x,a=0,b=1)=>min(b,max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
function rng(seed) {
  return () => ((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function surface(w,h=w){
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  return c.getContext('2d');
}
function circle(c,x,y,r,fill) {
  c.fillStyle=fill; c.beginPath(); c.arc(x,y,r,0,TAU); c.fill();
}
function halo(c,x,y,r,color,power=1){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(.22,color+'9a');g.addColorStop(.55,color+'36');g.addColorStop(1,color+'00');
  const a=c.globalAlpha;c.globalAlpha=a*power;
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.globalAlpha=a;
}
function flare(c,x,y,r,color){
  halo(c,x,y,r*1.8,color,.28);
  c.fillStyle=color;
  c.beginPath();
  c.moveTo(x-r*.68,y);
  c.quadraticCurveTo(x,y-r*.025,x,y-r);
  c.quadraticCurveTo(x,y-r*.025,x+r*.68,y);
  c.quadraticCurveTo(x,y+r*.025,x,y+r);
  c.quadraticCurveTo(x,y+r*.025,x-r*.68,y);
  c.fill();
  circle(c,x,y,r*.13,'#ffffff');
}
const sky = (()=>{
  const rand=rng(1942);
  const values=Float32Array.from({length:65536},rand);
  function noise(x,y){
    let ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
    u*=u*(3-2*u);v*=v*(3-2*v);
    const p=iy*256+ix;
    return mix(mix(values[p&65535],values[p+1&65535],u),mix(values[p+256&65535],values[p+257&65535],u),v);
  }
  function clouds(x,y){
    let sum=0,a=.54;
    for(let k=0;k<7;k++){
      sum+=noise(x,y)*a;
      const t=x; x=x*1.76-y*1.09;y=y*1.76+t*1.09; a*=.51;
    }
    return sum;
  }
  const glints=[];
  function paint(canvas,w,h,dpr){
    const c=canvas.getContext('2d');
    canvas.width=w*dpr;canvas.height=h*dpr;
    c.setTransform(dpr,0,0,dpr,0,0);
    const r=rng(11175);
    const step=max(1.65,sqrt(w*h/520000)), W=Math.ceil(w/step),H=Math.ceil(h/step);
    const cloud=surface(W,H);
    const data=cloud.createImageData(W,H),p=data.data;
    for(let j=0,i=0;j<H;j++)for(let k=0;k<W;k++,i+=4){
      const x=k/W,y=j/H;
      const a=x*5.4,b=(y+x*.59)*3.4;
      const d=noise(a*.82,b*1.2);
      const n=clouds(a+d*.52,b*1.6+d*1.24);
      const lane=(b-2.65+.52*(n-.45)+.22*sin(5*x))*.86;
      const weight=.3+.86/(1+lane*lane*6);
      const f=weight*(.055+pow(max(0,n-.18),3.6)*14);
      const t=noise(6*x+22,4*y);
      p[i]=1+f*(1.8+2*t);p[i+1]=2+f*3.7;p[i+2]=4+f*6;p[i+3]=255;
    }
    cloud.putImageData(data,0,0);c.drawImage(cloud.canvas,0,0,w,h);
    glints.length=0;
    const density=clamp(sqrt(w*h/1200000),.58,2.1);
    const colors=['#a1cbff','#79bdff','#ffcd99','#ffeede','#e6f7ff','#ffffff'];
    const count=min(w*h/192,24000);
    for(let i=0;i<count;i++){
      const x=r()*w, y=r()*h;
      const band=(y/h+x/w*.59-.78+.08*sin(x/w*5))*6;
      const dust=i>count*.48;
      if(dust&&r()>.92/(1+band*band))continue;
      const lum=r(), sz=(dust?.27+.5*r():.36+1.51*pow(lum,11))*pow(density,.52);
      const color=colors[Math.floor(r()*colors.length)];
      c.globalAlpha=(dust?.09:.13)+.63*lum;
      if(!dust && lum>.988){
        const radius=(2+4*r())*sqrt(density);
        if(i%3===0){
          glints.push({x,y,r:radius,color,s:r()*12,end:35+1255*sqrt(r())});
        }else{
          halo(c,x,y,sz*4,color,.4);
          circle(c,x,y,sz*.56,color);
        }
      }else{
        c.fillStyle=color;c.fillRect(x,y,sz,sz);
      }
    }
    c.globalAlpha=1;
  }
  function twinkle(c,t,level){
    // Distant stars flare blue and go out, as observed by Chert.
    c.globalAlpha=.73*clamp((t-220)/1090)**1.75;
    c.fillStyle='#010306';c.fillRect(0,0,c.canvas.width,c.canvas.height);
    for(const g of glints){
      const age=t-g.end;
      if(age>=7)continue;
      if(age<0){
        c.globalAlpha=(.61+.35*sin(g.s+t*(.54+.1*g.s)))*level;
        flare(c,g.x,g.y,g.r,g.color);
      }else{
        c.globalAlpha=level*(1-age/7);
        halo(c,g.x,g.y,g.r*(2.4+age),'#519afb',.54);
        flare(c,g.x,g.y,g.r*(1+age*.36),'#aff1ff');
      }
    }
    c.globalAlpha=1;
  }
  return {paint,twinkle};
})();
