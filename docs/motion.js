function clock(){return {grab:0,sort:0,playing:true,hold:'',reject:false,A:0,B:0,R:0}}
function step(c,dt,sortRate=1){
 if(!c.playing)return;
 c.grab+=dt;
 if(c.hold)return;
 const before=Math.floor(c.sort/6);
 c.sort+=dt*sortRate;
 for(let i=before+1;i<=Math.floor(c.sort/6);i++){
  const p=i*37%100;
  c[c.reject||p>=94?'R':p<78?'A':'B']++;
  c.reject=false;
 }
}
function travel(t){
 const x=t%8;
 const f=x<3?x/3:x<4?1:x<7?(7-x)/3:0;
 return f*f*f*(10+f*(-15+6*f));
}
if(typeof module!=='undefined')module.exports={clock,step,travel};

