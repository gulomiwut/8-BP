/* Original, dependency-free two-ball training physics. Coordinates are table units. */
(function(root,factory){
  const engine=factory();
  if(typeof module==="object"&&module.exports)module.exports=engine;
  else root.AimEngine=engine;
})(typeof globalThis!=="undefined"?globalThis:this,()=>{
  "use strict";
  const B={x:40,y:40,w:820,h:400}, R=15, pocketRadius=33;
  const pockets=[[0,0],[.5,0],[1,0],[0,1],[.5,1],[1,1]].map(([x,y])=>({x:B.x+x*B.w,y:B.y+y*B.h}));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
  function solve(cue,obj,pocket,angle){
    const len=dist(obj,pocket);
    if(len<1||dist(cue,obj)<2*R-.01)return null;
    const nx=(pocket.x-obj.x)/len,ny=(pocket.y-obj.y)/len;
    const ghost={x:obj.x-2*R*nx,y:obj.y-2*R*ny};
    const d=dist(cue,ghost); if(d<1)return null;
    const ideal=Math.atan2(ghost.y-cue.y,ghost.x-cue.x);
    if(Math.cos(ideal-Math.atan2(ny,nx))<=0)return null;
    const error=wrapAngle(angle-ideal);
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const x=obj.x-cue.x,y=obj.y-cue.y;
    const along=x*dx+y*dy, miss=Math.abs(x*dy-y*dx);
    const contact=along>0&&miss<2*R;
    const t=contact?along-Math.sqrt(Math.max(0,4*R*R-miss*miss)):Infinity;
    const point=Number.isFinite(t)?{x:cue.x+dx*t,y:cue.y+dy*t}:null;
    const power=clamp(Math.round(20+(d+len)*.08+Math.abs(wrapAngle(ideal-Math.atan2(ny,nx)))*12),15,100);
    return {ghost,ideal,error,aligned:Math.abs(error)<Math.atan2(3,d),contact,point,power};
  }
  function initial(){return [{x:250,y:295,vx:0,vy:0,potted:false},{x:580,y:200,vx:0,vy:0,potted:false}];}
  function fire(balls,angle,power){
    if(balls[0].potted||balls[1].potted)return false;
    const speed=90+clamp(power,1,100)*11;
    balls[0].vx=Math.cos(angle)*speed;balls[0].vy=Math.sin(angle)*speed;return true;
  }
  function step(balls,dt){
    // Solve the first swept ball contact at its exact time within the tick.
    // This avoids a frame-rate-dependent contact angle on fine cuts.
    const a=balls[0], b=balls[1];
    const advance=t=>{for(const q of balls)if(!q.potted){q.x+=q.vx*t;q.y+=q.vy*t;}};
    let impact=null;
    if(!a.potted&&!b.potted){
      const x=b.x-a.x,y=b.y-a.y, vx=b.vx-a.vx,vy=b.vy-a.vy;
      const aa=vx*vx+vy*vy,bb=2*(x*vx+y*vy),cc=x*x+y*y-4*R*R;
      const disc=bb*bb-4*aa*cc;
      if(aa>0&&bb<0&&disc>=0){
        const t=(-bb-Math.sqrt(disc))/(2*aa);
        if(t>=-1e-7&&t<=dt)impact=Math.max(0,t);
        else if(cc<=0)impact=0;
      }
    }
    if(impact!==null){
      advance(impact);
      const d=dist(a,b);
      if(d>0){
        const nx=(b.x-a.x)/d,ny=(b.y-a.y)/d,over=Math.max(0,2*R-d)/2;
        a.x-=nx*over;a.y-=ny*over;b.x+=nx*over;b.y+=ny*over;
        const rel=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
        if(rel>0){const j=rel*.98;a.vx-=j*nx;a.vy-=j*ny;b.vx+=j*nx;b.vy+=j*ny;}
      }
      advance(dt-impact);
    }else advance(dt);
    for(const q of balls){
      if(q.potted)continue;
      if(pockets.some(p=>dist(q,p)<pocketRadius)){q.potted=true;q.vx=q.vy=0;continue;}
      if(q.x<B.x+R){q.x=B.x+R;q.vx=Math.abs(q.vx)*.83;}
      if(q.x>B.x+B.w-R){q.x=B.x+B.w-R;q.vx=-Math.abs(q.vx)*.83;}
      if(q.y<B.y+R){q.y=B.y+R;q.vy=Math.abs(q.vy)*.83;}
      if(q.y>B.y+B.h-R){q.y=B.y+B.h-R;q.vy=-Math.abs(q.vy)*.83;}
      const speed=Math.hypot(q.vx,q.vy), next=Math.max(0,speed-105*dt);
      if(speed>0){q.vx*=next/speed;q.vy*=next/speed;}
    }
  }
  function moving(balls){return balls.some(b=>!b.potted&&Math.hypot(b.vx,b.vy)>1);}
  function edge(cue,angle){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const ts=[dx>0?(B.x+B.w-cue.x)/dx:dx<0?(B.x-cue.x)/dx:Infinity,
      dy>0?(B.y+B.h-cue.y)/dy:dy<0?(B.y-cue.y)/dy:Infinity];
    const t=Math.min(...ts.filter(x=>x>=0));return {x:cue.x+dx*t,y:cue.y+dy*t};
  }
  return {B,R,pockets,dist,clamp,solve,initial,fire,step,moving,edge};
});
