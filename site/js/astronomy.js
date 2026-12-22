'use strict';
// Metres, radians, seconds from waking. Sources and conflicting measurements
// are documented in docs/simulation.md. The projection is separate from the ephemeris.
const LOOP=1363.314;
const schedule={
  sandStart:120,sandEnd:1220,departure:405,sails:408,sailsOpen:420,
  dam:780,lowlands:790,isles:810,bridge:820,tower:1230,
  expansion:600,station:690,comet:1188,redGiant:1260,collapse:1320,nova:1330,
  // Relative to the core flash at 01:25.45 in the reference. The overview
  // sees the wave travel farther than the observer in the recording.
  musicEnd:1322.6,whiteout:LOOP-9.5,mask:LOOP-5.7
};
const GD={cloudTop:950,cloudBase:850,tower:760,terrainTop:564,terrainBottom:295,
  ocean:500,current:450,barrier:200,coralTop:210,coralBottom:25};
const seaLevel=GD.ocean/GD.cloudTop;
const metresPerUnit=38;
const mapAngle=-.58;
const solarMu=4e8;
const solarPeriod=r=>TAU*sqrt(r**3/solarMu);
const orbitalAngle=(orbit,t=sim.t)=>orbit.initial+(orbit.direction||-1)*TAU*t/orbit.period;
function solarOrbit(x,z,r){
  return {x,z,r,period:solarPeriod(r),initial:Math.atan2(-z,x)+mapAngle};
}
const orbits={
  sunstation:solarOrbit(0,-2296,2296),
  twins:solarOrbit(-2867.882,4095.762,5000.001),
  timber:solarOrbit(1492.172,-8462.538,8593.086),
  brittle:solarOrbit(11513.28,-2030.102,11690.891),
  giant:solarOrbit(3421.723,-16097.95,16457.587),
  dark:solarOrbit(-3472.959,19696.16,20000.004)
};
// The moon periods and initial directions use velocities relative to the primary.
const satellites={
  rock:{r:900,period:103.24,initial:Math.atan2(-156.283,886.327)+mapAngle},
  lantern:{r:1000,period:114.71,initial:Math.atan2(173.648,984.81)+mapAngle},
  probe:{r:1200,period:51.09,initial:Math.atan2(232.8715-152.4935,156.1848-32.4135)+mapAngle},
  camera:{r:350.1,period:40.16,initial:Math.atan2(221.9856-212.4745,-16.4752-37.465)+mapAngle},
  twins:{r:250,period:55.54,direction:1,initial:Math.atan2(-143.39423676,204.787921675)+mapAngle}
};
// State vectors use Unity coordinates (X, altitude Y, Z). The deep-space
// satellite runs in a polar plane, independent of the ecliptic.
const deepSatellite={period:1317.08,r:26000,position:[24732.53,-6729.303,4361.012],velocity:[31.6156,119.8081,5.5747]};
// The onboard readout counts a full turn from the ascending node. Recover
// the node and phase from the rounded state vector, then use an exact
// circle so the camera stays radial even when viewed along the orbit.
const deepNode=Math.atan2(deepSatellite.position[2],deepSatellite.position[0]);
const deepStart=Math.atan2(deepSatellite.position[1],hypot(deepSatellite.position[0],deepSatellite.position[2]));
const deepAngle=t=>deepStart+Math.sign(deepSatellite.velocity[1])*TAU*t/deepSatellite.period;
const deepDegrees=t=>Math.round((deepAngle(t)/TAU+1)*3600)%3600/10;
function deepPosition(t){
  const a=deepAngle(t),horizontal=deepSatellite.r*cos(a);
  return [horizontal*cos(deepNode),deepSatellite.r*sin(a),horizontal*sin(deepNode)];
}
const deepAxes=[deepPosition(0),deepPosition(deepSatellite.period/4)];
const deepBeacon=[-.19,.97,-.2];
const quantumRadii=[1700,1100,1400,1500,1500];
const interloper={a:13246.31,e:.819375087381,period:solarPeriod(13246.31)};
const strangerStart=11894.5368659;
const strangerTilt=8400/strangerStart;
const strangerYaw=Math.PI/2+Math.atan2(2049.528,8168.197)-mapAngle;
const strangerDistance=t=>strangerStart+.1*max(0,t-schedule.departure)**2;
// Input proxy vertices were normalized by these lengths, not the planets'
// average terrain radii. Multiplying back recovers their original scale.
const modelMetres={sunstation:190,twins:159,ash:159,ember:173,timber:262,rock:81,
  brittle:320,lantern:107,giant:GD.cloudTop,probe:206,dark:760,quantum:110,
  white:94,comet:84,stranger:587,scout:20,deep:3.25};
// Trifid, row 10. Signed rates in the game's Y-up convention, rad/s.
// The Attlerock is synchronous, so its phase follows its actual orbit.
const spin={sun:0,giant:0,timber:-.01,quantum:0,brittle:.02,dark:0,ash:.07,ember:.05,
  lantern:-.2,white:.15};
// These visual longitudes are not measured starting rotations. Keep them
// separate from the signed rates and the FBX alignment of the Twins.
const displayLongitude={timber:-.09,brittle:.66,dark:-.49};
function surfaceLongitude(id,t){
  if(id==='rock')return -Math.PI/2-orbitalAngle(satellites.rock,t);
  // The game and the right-handed renderer have opposite positive yaw.
  return (displayLongitude[id]||0)-spin[id]*t;
}
function sunMetres(t){
  const f=clamp((t-schedule.expansion)/(schedule.redGiant-schedule.expansion));
  const collapse=clamp((t-schedule.collapse)/(schedule.nova-schedule.collapse));
  return mix(2000+2000*f*f*(3-2*f),200,collapse*collapse);
}
function cometState(t){
  const {a,e,period}=interloper;
  const mean=Math.PI+TAU*(t%period)/period;
  let E=mean;
  for(let i=0;i<9;i++)E-=(E-e*sin(E)-mean)/(1-e*cos(E));
  const distance=a*(1-e*cos(E));
  return {E,distance,melt:clamp((8000-distance)/3200)};
}
// Absolute wavefront radii at observed encounters. Interpolate between samples.
const wavefront=[[1330,200],[1342.5,5000],[1347,8593],[1350,11691],[1354.5,16458],
  [1356.2,20000],[1358.1,22538],[1358.4,23000],[1360,25296],[1375,50000]];
function waveRadius(t){
  if(t<schedule.nova)return 0;
  // The bright plasma lags the first, much faster pressure ripple.
  if(t<wavefront[1][0]){
    const u=(t-schedule.nova)/(wavefront[1][0]-schedule.nova);
    return mix(wavefront[0][1],wavefront[1][1],u*u);
  }
  for(let i=1;i<wavefront.length;i++){
    const [end,r1]=wavefront[i],[start,r0]=wavefront[i-1];
    if(t<=end)return mix(r0,r1,(t-start)/(end-start));
  }
  return 50000;
}
