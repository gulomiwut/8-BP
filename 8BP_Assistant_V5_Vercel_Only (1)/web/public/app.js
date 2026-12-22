(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const canvas = $("tableCanvas");
  const manualCanvas = $("manualCanvas");
  const ctx = canvas.getContext("2d");
  const mctx = manualCanvas.getContext("2d");
  const W = 900, H = 480;
  const state = {
    page: "home", mode: "direct", routeDepth: 1, routeKey: "top", compareDepth: 1,
    pocket: "tr", rail: "top", cueExit: "tangent", english: 0,
    lineLayers: {cueAim:true, objectPath:true, ghost:true, cueExtension:false, cuePath:true, altRoutes:false},
    balls: [], cueId: null, objectId: null, selectedId: null,
    edit: "select", image: null, imageName: "", imageMap: null,
    bounds: {x:40,y:40,w:820,h:400}, angleCorrection: 0,
    power: 60, spin: 0, analysis: null, history: []
  };
  const COLORS = {
    white:"#f7faf8", yellow:"#f3d34a", blue:"#328de0", red:"#e64d54",
    purple:"#9360d9", orange:"#ed8b35", maroon:"#8f334b", black:"#171b1a",
    green:"#2aa36a"
  };
  const pocketNames = {tl:"Kiri atas",tm:"Tengah atas",tr:"Kanan atas",bl:"Kiri bawah",bm:"Tengah bawah",br:"Kanan bawah"};
  const pocketKey = {tl:[0,0],tm:[.5,0],tr:[1,0],bl:[0,1],bm:[.5,1],br:[1,1]};
  const makeId = () => "b" + Math.random().toString(36).slice(2,9);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const norm = (x,y) => { const d=Math.hypot(x,y)||1; return {x:x/d,y:y/d}; };

  function toast(message) {
    const el=$("toast"); el.textContent=message; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove("show"),2200);
  }
  function setPage(page) {
    state.page=page;
    document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));
    document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.nav===page));
    if(page==="manual") drawManual();
    if(page==="analyze") drawMain();
    if(page==="history") renderHistory();
  }
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{
    if(b.dataset.mode) setLineMode(b.dataset.mode==="bank"?"bank1":b.dataset.mode);
    setPage(b.dataset.go);
  }));
  document.querySelectorAll("[data-nav]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.nav)));
  $("settingsQuick").addEventListener("click",()=>setPage("settings"));

  function getBounds() { return state.bounds; }
  function pocketPoint(key) {
    const b=getBounds(), p=pocketKey[key]||pocketKey.tr;
    return {x:b.x+p[0]*b.w,y:b.y+p[1]*b.h};
  }
  function ballById(id) { return state.balls.find(b=>b.id===id); }
  function getCue() { return ballById(state.cueId) || state.balls.find(b=>b.type==="white") || null; }
  function getObject() { return ballById(state.objectId) || state.balls.find(b=>b.id!==state.cueId) || null; }
  function defaultLayout() {
    const b={x:40,y:40,w:820,h:400};
    state.bounds=b;
    state.balls=[
      {id:makeId(),x:235,y:270,r:15,type:"white",role:"cue"},
      {id:makeId(),x:580,y:175,r:15,type:"yellow",role:"object"},
      {id:makeId(),x:610,y:190,r:15,type:"blue"},
      {id:makeId(),x:640,y:165,r:15,type:"red"},
      {id:makeId(),x:670,y:195,r:15,type:"black"}
    ];
    state.cueId=state.balls[0].id; state.objectId=state.balls[1].id; state.selectedId=null;
  }
  defaultLayout();

  function drawTableBase(targetCtx, imageMode=false) {
    targetCtx.clearRect(0,0,W,H);
    targetCtx.fillStyle="#08130d"; targetCtx.fillRect(0,0,W,H);
    if(state.image && imageMode) {
      const iw=state.image.width, ih=state.image.height;
      const scale=Math.min(W/iw,H/ih);
      const dw=iw*scale, dh=ih*scale, x=(W-dw)/2, y=(H-dh)/2;
      targetCtx.drawImage(state.image,x,y,dw,dh);
      state.imageMap={x,y,scale};
      if(state.bounds && state.bounds.w>0) {
        targetCtx.strokeStyle="rgba(32,216,121,.6)"; targetCtx.lineWidth=2;
        targetCtx.setLineDash([8,7]); targetCtx.strokeRect(state.bounds.x,state.bounds.y,state.bounds.w,state.bounds.h); targetCtx.setLineDash([]);
      }
    } else {
      const b=getBounds();
      targetCtx.fillStyle="#533b27"; roundRect(targetCtx,20,20,860,440,22,true);
      targetCtx.fillStyle="#b18a56"; roundRect(targetCtx,b.x-10,b.y-10,b.w+20,b.h+20,17,true);
      targetCtx.fillStyle="#176b47"; roundRect(targetCtx,b.x,b.y,b.w,b.h,9,true);
      targetCtx.strokeStyle="rgba(225,255,235,.13)"; targetCtx.lineWidth=2;
      targetCtx.beginPath(); targetCtx.moveTo(b.x+b.w/2,b.y); targetCtx.lineTo(b.x+b.w/2,b.y+b.h); targetCtx.stroke();
      targetCtx.beginPath(); targetCtx.arc(b.x+b.w/2,b.y+b.h/2,3,0,Math.PI*2); targetCtx.fillStyle="#d8f5df66"; targetCtx.fill();
    }
    const b=getBounds();
    [[0,0],[.5,0],[1,0],[0,1],[.5,1],[1,1]].forEach(([px,py])=>{
      const x=b.x+px*b.w, y=b.y+py*b.h;
      targetCtx.beginPath(); targetCtx.arc(x,y,16,0,Math.PI*2); targetCtx.fillStyle="#050806"; targetCtx.fill();
    });
  }
  function roundRect(c,x,y,w,h,r,fill) {
    c.beginPath(); c.roundRect(x,y,w,h,r); if(fill)c.fill();
  }
  function drawBall(c,ball,selected=false) {
    const color=COLORS[ball.type]||"#d4d9d5";
    c.save();
    c.shadowColor=selected?"#20d879":"#000"; c.shadowBlur=selected?12:4;
    c.beginPath(); c.arc(ball.x,ball.y,ball.r,0,Math.PI*2); c.fillStyle=color; c.fill();
    c.shadowBlur=0; c.strokeStyle=selected?"#b8ffd2":"#ffffff88"; c.lineWidth=selected?3:1.3; c.stroke();
    if(ball.type==="blue"||ball.type==="red"||ball.type==="purple"||ball.type==="orange"||ball.type==="maroon"){
      c.beginPath(); c.arc(ball.x,ball.y,ball.r*.62,0,Math.PI*2); c.fillStyle="#ffffff"; c.fill();
      c.beginPath(); c.arc(ball.x,ball.y,ball.r*.62,0,Math.PI*2); c.strokeStyle="#ffffff88"; c.stroke();
    }
    if(ball.type==="black"||ball.type==="white"){
      c.beginPath(); c.arc(ball.x,ball.y,ball.r*.47,0,Math.PI*2); c.fillStyle=ball.type==="black"?"#f2f4f3":"#dbe4df"; c.fill();
      c.fillStyle=ball.type==="black"?"#171b1a":"#293b31"; c.font="bold 10px Arial"; c.textAlign="center"; c.textBaseline="middle"; c.fillText(ball.type==="black"?"8":"",ball.x,ball.y);
    }
    if(ball.role){
      c.fillStyle="#07110d"; c.font="bold 9px Arial"; c.textAlign="center"; c.textBaseline="middle";
      c.fillText(ball.role==="cue"?"C":"T",ball.x,ball.y+ball.r+9);
    }
    c.restore();
  }
  const railNames = {top:"ATAS",right:"KANAN",bottom:"BAWAH",left:"KIRI"};
  const railOrder = ["top","right","bottom","left"];
  const routeLabel = seq => seq.map(r=>railNames[r]).join(" → ");
  function permutations(depth, prefix=[], used=[]) {
    if(prefix.length===depth) return [prefix.slice()];
    const out=[];
    railOrder.forEach(r=>{
      if(used.includes(r)) return;
      out.push(...permutations(depth,[...prefix,r],[...used,r]));
    });
    return out;
  }
  function routeOptions(depth) {
    return permutations(depth).map(seq=>({key:seq.join(">"),seq,label:routeLabel(seq)}));
  }
  function populateRoutes() {
    const depth = state.mode==="bank2"?2:state.mode==="bank3"?3:1;
    state.routeDepth=depth;
    const options=routeOptions(depth);
    const select=$("bankRouteSelect");
    const previous=state.routeKey;
    select.innerHTML="";
    options.forEach((route,i)=>{
      const option=document.createElement("option");
      option.value=route.key;
      option.textContent=`${String(i+1).padStart(2,"0")} · ${route.label}`;
      select.appendChild(option);
    });
    state.routeKey=options.some(r=>r.key===previous)?previous:options[0].key;
    select.value=state.routeKey;
  }
  function reflectLocal(local, tile, size) {
    return tile*size + (Math.abs(tile)%2===0 ? local : size-local);
  }
  function foldPoint(point, tileX, tileY, b) {
    const localX=point.x-(b.x+tileX*b.w);
    const localY=point.y-(b.y+tileY*b.h);
    return {
      x:b.x+(Math.abs(tileX)%2===0?localX:b.w-localX),
      y:b.y+(Math.abs(tileY)%2===0?localY:b.h-localY)
    };
  }
  function boundaryCandidates(start, end, tileX, tileY, b, afterT) {
    const dx=end.x-start.x, dy=end.y-start.y, candidates=[];
    const eps=1e-7;
    const oddX=Math.abs(tileX)%2===1, oddY=Math.abs(tileY)%2===1;
    if(dx>eps) {
      const t=(b.x+(tileX+1)*b.w-start.x)/dx;
      const y=start.y+t*dy;
      if(t>afterT+eps && y>=b.y+tileY*b.h-eps && y<=b.y+(tileY+1)*b.h+eps)
        candidates.push({rail:oddX?"left":"right",edge:"right",t});
    } else if(dx< -eps) {
      const t=(b.x+tileX*b.w-start.x)/dx;
      const y=start.y+t*dy;
      if(t>afterT+eps && y>=b.y+tileY*b.h-eps && y<=b.y+(tileY+1)*b.h+eps)
        candidates.push({rail:oddX?"right":"left",edge:"left",t});
    }
    if(dy>eps) {
      const t=(b.y+(tileY+1)*b.h-start.y)/dy;
      const x=start.x+t*dx;
      if(t>afterT+eps && x>=b.x+tileX*b.w-eps && x<=b.x+(tileX+1)*b.w+eps)
        candidates.push({rail:oddY?"top":"bottom",edge:"bottom",t});
    } else if(dy< -eps) {
      const t=(b.y+tileY*b.h-start.y)/dy;
      const x=start.x+t*dx;
      if(t>afterT+eps && x>=b.x+tileX*b.w-eps && x<=b.x+(tileX+1)*b.w+eps)
        candidates.push({rail:oddY?"bottom":"top",edge:"top",t});
    }
    return candidates.filter(c=>c.t<=1+eps).sort((a,b)=>a.t-b.t);
  }
  function solveRoute(obj, pocket, sequence) {
    const b=getBounds();
    if(!sequence.length) return {sequence:[],imageTarget:{x:pocket.x,y:pocket.y},bouncePoints:[],points:[obj,pocket],valid:true};
    let tileX=0,tileY=0,lastT=0;
    const dxSign=1;
    const localPocket={x:pocket.x-b.x,y:pocket.y-b.y};
    const imageTarget={
      x:b.x+reflectLocal(localPocket.x,tileXAfter(sequence,"x"),b.w),
      y:b.y+reflectLocal(localPocket.y,tileXAfter(sequence,"y"),b.h)
    };
    const dx=imageTarget.x-obj.x, dy=imageTarget.y-obj.y;
    if(Math.hypot(dx,dy)<1e-6) return null;
    const bouncePoints=[];
    for(const expectedRail of sequence) {
      const candidates=boundaryCandidates(obj,imageTarget,tileX,tileY,b,lastT);
      if(!candidates.length || candidates[0].rail!==expectedRail || candidates[0].t>=1-1e-6) return null;
      const crossing=candidates[0];
      const unfolded={x:obj.x+crossing.t*dx,y:obj.y+crossing.t*dy};
      bouncePoints.push(foldPoint(unfolded,tileX,tileY,b));
      lastT=crossing.t;
      if(crossing.edge==="right")tileX++;
      if(crossing.edge==="left")tileX--;
      if(crossing.edge==="bottom")tileY++;
      if(crossing.edge==="top")tileY--;
    }
    const extra=boundaryCandidates(obj,imageTarget,tileX,tileY,b,lastT).filter(c=>c.t<1-1e-6);
    if(extra.length) return null;
    return {sequence,imageTarget,bouncePoints,points:[obj,...bouncePoints,pocket],valid:true};
  }
  function tileXAfter(sequence, axis) {
    return sequence.reduce((v,r)=>{
      if(axis==="x"&&r==="right")return v+1;
      if(axis==="x"&&r==="left")return v-1;
      if(axis==="y"&&r==="bottom")return v+1;
      if(axis==="y"&&r==="top")return v-1;
      return v;
    },0);
  }
  function getActiveDepth() {
    if(state.mode==="bank2") return 2;
    if(state.mode==="bank3") return 3;
    if(state.mode==="compare") return state.compareDepth;
    return 1;
  }
  function getRouteSequence() {
    if(state.mode==="direct") return [];
    const found=routeOptions(state.routeDepth).find(r=>r.key===state.routeKey);
    return found?found.seq:[railOrder[0]];
  }
  function getValidAlternatives(obj,pocket,depth) {
    return routeOptions(depth).map(route=>solveRoute(obj,pocket,route.seq)).filter(Boolean)
      .map(route=>({...route,length:route.points.reduce((sum,p,i)=>i?sum+distance(route.points[i-1],p):0,0)}))
      .sort((a,b)=>a.length-b.length);
  }
  function rayToTableEdge(start, direction) {
    const b=getBounds(), candidates=[];
    if(direction.x>1e-8)candidates.push((b.x+b.w-start.x)/direction.x);
    if(direction.x< -1e-8)candidates.push((b.x-start.x)/direction.x);
    if(direction.y>1e-8)candidates.push((b.y+b.h-start.y)/direction.y);
    if(direction.y< -1e-8)candidates.push((b.y-start.y)/direction.y);
    const t=candidates.filter(v=>v>0).sort((a,b)=>a-b)[0]||0;
    return {x:start.x+direction.x*t,y:start.y+direction.y*t};
  }
  function calculate() {
    const cue=getCue(), obj=getObject();
    if(!cue||!obj||cue.id===obj.id) return null;
    const pocket=pocketPoint(state.pocket);
    let route;
    if(state.mode==="direct") route=solveRoute(obj,pocket,[]);
    else if(state.mode==="compare") {
      const alternatives=getValidAlternatives(obj,pocket,state.compareDepth);
      route=alternatives[0]||null;
    } else {
      const seq=getRouteSequence();
      route=solveRoute(obj,pocket,seq);
    }
    if(!route) return null;
    const firstTarget=route.bouncePoints[0]||pocket;
    const objDir=norm(firstTarget.x-obj.x,firstTarget.y-obj.y);
    const radius=obj.r||14;
    const ghost={x:obj.x-objDir.x*(radius*2),y:obj.y-objDir.y*(radius*2)};
    const base=norm(ghost.x-cue.x,ghost.y-cue.y);
    const correction=state.angleCorrection*Math.PI/180;
    const aim={x:base.x*Math.cos(correction)-base.y*Math.sin(correction),y:base.x*Math.sin(correction)+base.y*Math.cos(correction)};
    const cueToGhost={x:ghost.x-cue.x,y:ghost.y-cue.y};
    const miss=Math.abs(cueToGhost.x*aim.y-cueToGhost.y*aim.x);
    const along=cueToGhost.x*aim.x+cueToGhost.y*aim.y;
    const dot=clamp(aim.x*objDir.x+aim.y*objDir.y,-1,1);
    const cut=Math.acos(dot)*180/Math.PI;
    const shotAngle=(Math.atan2(aim.y,aim.x)*180/Math.PI+360)%360;
    const cueDistance=distance(cue,ghost);
    const objectDistance=route.points.reduce((sum,p,i)=>i?sum+distance(route.points[i-1],p):0,0);
    const recommended=clamp(20+(cueDistance+objectDistance)*.075+cut*.18,12,95);
    const tangent=norm(aim.x-dot*objDir.x,aim.y-dot*objDir.y);
    let cueExit={x:tangent.x,y:tangent.y};
    if(state.cueExit==="follow") cueExit={x:objDir.x,y:objDir.y};
    if(state.cueExit==="draw") cueExit={x:-objDir.x,y:-objDir.y};
    if(state.cueExit==="left") cueExit={x:-aim.y,y:aim.x};
    if(state.cueExit==="right") cueExit={x:aim.y,y:-aim.x};
    if(state.cueExit==="stop") cueExit={x:0,y:0};
    if(state.cueExit!=="stop" && Math.abs(state.english)>5) {
      const side=state.english/100;
      cueExit=norm(cueExit.x + (-aim.y)*side*.22,cueExit.y + aim.x*side*.22);
    }
    return {
      cue,obj,pocket,route,ghost,aim,objDir,miss,along,cut,shotAngle,recommended,
      hit:miss<radius*.75&&along>0&&cut<90,tangent,cueExit,cueDistance,objectDistance,
      cueExtension:rayToTableEdge(cue,aim)
    };
  }
  function drawRoutePath(c, route, color, width=2, alpha=1, dashed=true) {
    if(!route||!route.points||route.points.length<2)return;
    c.save();c.globalAlpha=alpha;c.strokeStyle=color;c.lineWidth=width;
    c.setLineDash(dashed?[8,7]:[]);
    c.beginPath();c.moveTo(route.points[0].x,route.points[0].y);
    route.points.slice(1).forEach(p=>c.lineTo(p.x,p.y));c.stroke();
    c.setLineDash([]);
    route.bouncePoints.forEach((p,i)=>{
      c.beginPath();c.arc(p.x,p.y,5+i*.4,0,Math.PI*2);c.fillStyle=color;c.fill();
    });
    c.restore();
  }
  function drawAim(c) {
    const a=calculate();
    if(!a) return null;
    const layers=state.lineLayers;
    if((layers.altRoutes || state.mode==="compare") && state.mode!=="direct") {
      const alternatives=getValidAlternatives(a.obj,a.pocket,getActiveDepth());
      const colors=["#f58bff","#55c8ff","#f6bd60","#8de0a4","#ff8c69","#a69bff","#f3df72"];
      alternatives.forEach((route,i)=>{
        const selected=route.sequence.join(">")===a.route.sequence.join(">");
        if(!selected)drawRoutePath(c,route,colors[i%colors.length],2,.35,true);
      });
    }
    if(layers.objectPath) drawRoutePath(c,a.route,"#ffad55",3,.95,true);
    if(layers.cueAim) {
      c.save();c.strokeStyle="#f5d65c";c.lineWidth=3;
      c.setLineDash([7,5]);c.beginPath();c.moveTo(a.cue.x,a.cue.y);c.lineTo(a.ghost.x,a.ghost.y);c.stroke();
      c.setLineDash([]);c.strokeStyle=a.hit?"#a2fbbc":"#55c8ff";c.lineWidth=2;
      const length=Math.max(1,Math.min(a.cueDistance,distance(a.cue,a.cueExtension)));
      c.beginPath();c.moveTo(a.cue.x,a.cue.y);c.lineTo(a.cue.x+a.aim.x*length,a.cue.y+a.aim.y*length);c.stroke();c.restore();
    }
    if(layers.ghost) {
      c.save();c.beginPath();c.arc(a.ghost.x,a.ghost.y,a.obj.r,0,Math.PI*2);
      c.strokeStyle="#f5d65c";c.lineWidth=2;c.setLineDash([4,4]);c.stroke();c.setLineDash([]);
      c.beginPath();c.arc(a.ghost.x,a.ghost.y,3,0,Math.PI*2);c.fillStyle="#f5d65c";c.fill();c.restore();
    }
    if(layers.cueExtension) {
      c.save();c.strokeStyle="#f5f7f5";c.globalAlpha=.7;c.lineWidth=2;c.setLineDash([5,8]);
      c.beginPath();c.moveTo(a.cue.x,a.cue.y);c.lineTo(a.cueExtension.x,a.cueExtension.y);c.stroke();c.setLineDash([]);c.restore();
    }
    if(layers.cuePath && state.cueExit!=="stop") {
      const length=state.cueExit==="tangent"?105:125;
      c.save();c.strokeStyle="#36b9ff";c.lineWidth=3;c.setLineDash([5,5]);
      c.beginPath();c.moveTo(a.ghost.x,a.ghost.y);c.lineTo(a.ghost.x+a.cueExit.x*length,a.ghost.y+a.cueExit.y*length);c.stroke();c.setLineDash([]);c.restore();
    } else if(layers.cuePath && state.cueExit==="stop") {
      c.save();c.beginPath();c.arc(a.ghost.x,a.ghost.y,12,0,Math.PI*2);c.strokeStyle="#36b9ff";c.lineWidth=2;c.stroke();c.restore();
    }
    if(state.mode==="compare") {
      c.save();c.fillStyle="#f5d65c";c.font="bold 13px Arial";c.fillText(`${getValidAlternatives(a.obj,a.pocket,state.compareDepth).length} ROUTES VALID`,58,28);c.restore();
    }
    return a;
  }
  function drawScene(targetCtx, imageMode=false) {
    drawTableBase(targetCtx,imageMode);
    state.balls.forEach(b=>drawBall(targetCtx,b,b.id===state.selectedId));
    return drawAim(targetCtx);
  }
  function drawMain() {
    const a=drawScene(ctx,true);
    $("ballCount").textContent=state.balls.length+" BALLS";
    updateMetrics(a);
  }
  function drawManual() {
    const savedImage=state.image;
    if(savedImage) drawScene(mctx,true);
    else drawScene(mctx,false);
    $("manualCount").textContent=state.balls.length+" BALLS";
  }
  function updateMetrics(a) {
    if(!a) {
      $("metricAngle").textContent="—";$("metricCut").textContent="—";$("metricPower").textContent="—";$("metricHit").textContent="—";
      const hasBalls=!!getCue()&&!!getObject()&&getCue().id!==getObject().id;
      $("analysisNote").textContent=hasBalls
        ? "Rute pantulan ini tidak valid dari posisi bola sekarang. Pilih preset rute lain atau gunakan Direct Shot."
        : "Pilih bola putih dan bola target untuk mendapatkan analisis bidikan yang lebih akurat.";
      return;
    }
    $("metricAngle").textContent=Math.round(a.shotAngle)+"°";
    $("metricCut").textContent=Math.round(a.cut)+"°";
    $("metricPower").textContent=Math.round(a.recommended)+"%";
    $("metricHit").textContent=a.hit?"ON":"OFF";
    $("metricHit").style.color=a.hit?"#20d879":"#ffad55";
    $("metricHitSub").textContent=a.hit?"garis melewati ghost ball":"perlu koreksi";
    const spin=state.spin>25?"Top spin":state.spin< -25?"Back spin":"Stun";
    $("analysisNote").textContent=`${a.hit?"Alignment masuk toleransi simulasi.":"Garis bidikan belum sejajar dengan ghost ball."} Target ${pocketNames[state.pocket]}. Estimasi tenaga ${Math.round(a.recommended)}%. Spin: ${spin}.`;
  }
  function setLineMode(mode) {
    state.mode=mode;
    $("lineModeSelect").value=mode;
    if(mode==="bank1"||mode==="bank2"||mode==="bank3") populateRoutes();
    $("routeRow").hidden=mode==="direct"||mode==="compare";
    $("compareDepthRow").hidden=mode!=="compare";
    drawMain();drawManual();
  }
  $("lineModeSelect").addEventListener("change",e=>setLineMode(e.target.value));
  $("bankRouteSelect").addEventListener("change",e=>{state.routeKey=e.target.value;drawMain();drawManual();});
  $("compareDepthSelect").addEventListener("change",e=>{
    state.compareDepth=Number(e.target.value);
    drawMain();drawManual();
  });
  $("pocketSelect").addEventListener("change",e=>{state.pocket=e.target.value;drawMain();drawManual();});
  $("cueExitSelect").addEventListener("change",e=>{state.cueExit=e.target.value;drawMain();drawManual();});
  $("angleRange").addEventListener("input",e=>{state.angleCorrection=Number(e.target.value);$("angleValue").textContent=(state.angleCorrection>0?"+":"")+state.angleCorrection+"°";drawMain();drawManual();});
  $("powerRange").addEventListener("input",e=>{state.power=Number(e.target.value);$("powerValue").textContent=state.power+"%";});
  $("spinRange").addEventListener("input",e=>{
    state.spin=Number(e.target.value);
    const label=state.spin>25?"TOP":state.spin< -25?"BACK":"STUN";
    $("spinValue").textContent=state.spin+" · "+label;
    drawMain();drawManual();
  });
  $("englishRange").addEventListener("input",e=>{
    state.english=Number(e.target.value);
    $("englishValue").textContent=state.english===0?"0 · CENTER":state.english<0?state.english+" · LEFT":state.english+" · RIGHT";
    drawMain();drawManual();
  });
  [
    ["layerCueAim","cueAim"],["layerObjectPath","objectPath"],["layerGhost","ghost"],
    ["layerCueExtension","cueExtension"],["layerCuePath","cuePath"],["layerAltRoutes","altRoutes"]
  ].forEach(([id,key])=>{
    $(id).addEventListener("change",e=>{state.lineLayers[key]=e.target.checked;drawMain();drawManual();});
  });

  function mapPointer(canvasEl,event) {
    const rect=canvasEl.getBoundingClientRect();
    return {x:(event.clientX-rect.left)/rect.width*W,y:(event.clientY-rect.top)/rect.height*H};
  }
  let draggingBallId=null;
  function nearestBall(point) {
    return state.balls.slice().sort((a,b)=>distance(a,point)-distance(b,point))[0] || null;
  }
  function handleTableTap(event) {
    const p=mapPointer(manualCanvas,event);
    const near=nearestBall(p);
    if(state.edit==="select") {
      const hit=near&&distance(near,p)<Math.max(near.r*2.2,28);
      state.selectedId=hit?near.id:null;
      draggingBallId=hit?near.id:null;
      if(hit && manualCanvas.setPointerCapture) {
        try { manualCanvas.setPointerCapture(event.pointerId); } catch(e) {}
      }
      drawManual();drawMain();return;
    }
    if(state.edit==="erase") {
      if(near&&distance(near,p)<Math.max(near.r*2.2,28)) {
        state.balls=state.balls.filter(b=>b.id!==near.id);
        if(state.cueId===near.id)state.cueId=null;if(state.objectId===near.id)state.objectId=null;
        toast("Bola dihapus");
      }
    } else if(state.edit==="cue"||state.edit==="object") {
      const type=state.edit==="cue"?"white":$("ballColor").value;
      const hit=near&&distance(near,p)<Math.max(near.r*2.2,28);
      state.balls.forEach(b=>{if(b.role===state.edit)b.role=null;});
      let ball;
      if(hit) {
        ball=near;
        ball.role=state.edit;
        if(state.edit==="cue")ball.type="white";
      } else {
        ball={id:makeId(),x:p.x,y:p.y,r:15,type,role:state.edit};
        state.balls.push(ball);
      }
      if(state.edit==="cue")state.cueId=ball.id;else state.objectId=ball.id;
      state.selectedId=ball.id;
    } else if(state.edit==="add") {
      const type=$("ballColor").value;
      const ball={id:makeId(),x:p.x,y:p.y,r:15,type,role:null};
      state.balls.push(ball);state.selectedId=ball.id;
    }
    drawManual();drawMain();
  }
  manualCanvas.addEventListener("pointerdown",handleTableTap);
  let pendingDragEvent=null,dragFrame=0;
  manualCanvas.addEventListener("pointermove",event=>{
    if(!draggingBallId||state.edit!=="select")return;
    pendingDragEvent=event;
    if(dragFrame)return;
    dragFrame=requestAnimationFrame(()=>{
      dragFrame=0;
      if(!pendingDragEvent||!draggingBallId)return;
      const ball=ballById(draggingBallId);if(!ball)return;
      const p=mapPointer(manualCanvas,pendingDragEvent),b=getBounds();
      ball.x=clamp(p.x,b.x+ball.r,b.x+b.w-ball.r);
      ball.y=clamp(p.y,b.y+ball.r,b.y+b.h-ball.r);
      pendingDragEvent=null;
      drawManual();drawMain();
    });
  });
  const stopDragging=()=>{draggingBallId=null;};
  manualCanvas.addEventListener("pointerup",stopDragging);
  manualCanvas.addEventListener("pointercancel",stopDragging);
  document.querySelectorAll("#editSegment button").forEach(b=>b.addEventListener("click",()=>{
    state.edit=b.dataset.edit;
    document.querySelectorAll("#editSegment button").forEach(x=>x.classList.toggle("selected",x===b));
    toast("Mode: "+b.textContent);
  }));
  $("sampleLayoutBtn").addEventListener("click",()=>{state.image=null;state.imageName="";defaultLayout();drawManual();drawMain();toast("Contoh posisi dimuat");});
  $("clearBallsBtn").addEventListener("click",()=>{state.balls=[];state.cueId=null;state.objectId=null;state.selectedId=null;drawManual();drawMain();toast("Semua bola dihapus");});
  $("useManualBtn").addEventListener("click",()=>{setPage("analyze");drawMain();toast("Posisi manual digunakan");});

  function finishImageImport(img,fileName,originalUrl,optimizedUrl="") {
    state.image=img;
    state.imageName=fileName;
    $("imageLabel").textContent=fileName;
    state.balls=[];state.cueId=null;state.objectId=null;
    state.bounds={x:40,y:40,w:820,h:400};
    drawMain();drawManual();
    $("scanMessage").innerHTML='<span class="result-symbol">✓</span><span>Screenshot dimuat dan dioptimalkan untuk perangkat. Tekan SMART SCAN untuk mendeteksi bola.</span>';
    setPage("analyze");
    if(originalUrl)URL.revokeObjectURL(originalUrl);
    if(optimizedUrl)URL.revokeObjectURL(optimizedUrl);
  }

  $("imageInput").addEventListener("change",e=>{
    const file=e.target.files&&e.target.files[0];if(!file)return;
    if(!file.type.startsWith("image/")){toast("Pilih file gambar");return;}
    const originalUrl=URL.createObjectURL(file), img=new Image();
    img.decoding="async";
    img.onload=()=>{
      const maxEdge=1920;
      const largest=Math.max(img.naturalWidth,img.naturalHeight);
      if(largest<=maxEdge){
        finishImageImport(img,file.name,originalUrl);
        return;
      }
      const scale=maxEdge/largest;
      const width=Math.max(1,Math.round(img.naturalWidth*scale));
      const height=Math.max(1,Math.round(img.naturalHeight*scale));
      const bitmap=document.createElement("canvas");
      bitmap.width=width;bitmap.height=height;
      const bitmapCtx=bitmap.getContext("2d");
      if(!bitmapCtx){
        finishImageImport(img,file.name,originalUrl);
        return;
      }
      bitmapCtx.imageSmoothingEnabled=true;
      bitmapCtx.imageSmoothingQuality="high";
      bitmapCtx.drawImage(img,0,0,width,height);
      bitmap.toBlob(blob=>{
        if(!blob){
          finishImageImport(img,file.name,originalUrl);
          return;
        }
        const optimizedUrl=URL.createObjectURL(blob), optimizedImage=new Image();
        optimizedImage.decoding="async";
        optimizedImage.onload=()=>{
          finishImageImport(optimizedImage,file.name,originalUrl,optimizedUrl);
          bitmap.width=1;bitmap.height=1;
        };
        optimizedImage.onerror=()=>{
          URL.revokeObjectURL(optimizedUrl);
          finishImageImport(img,file.name,originalUrl);
        };
        optimizedImage.src=optimizedUrl;
      },"image/jpeg",0.88);
    };
    img.onerror=()=>{URL.revokeObjectURL(originalUrl);toast("Gambar tidak dapat dibuka");};
    img.src=originalUrl;
  });

  function rgbToHsv(r,g,b) {
    r/=255;g/=255;b/=255;const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    let h=0;if(d){if(max===r)h=((g-b)/d)%6;else if(max===g)h=(b-r)/d+2;else h=(r-g)/d+4;h*=60;if(h<0)h+=360;}
    return {h,s:max===0?0:d/max,v:max};
  }
  function scanImage() {
    if(!state.image){toast("Upload screenshot terlebih dahulu");return;}
    const off=document.createElement("canvas"), oc=off.getContext("2d",{willReadFrequently:true});
    off.width=W;off.height=H;
    const iw=state.image.width,ih=state.image.height,scale=Math.min(W/iw,H/ih),dw=iw*scale,dh=ih*scale,ox=(W-dw)/2,oy=(H-dh)/2;
    oc.fillStyle="#08130d";oc.fillRect(0,0,W,H);oc.drawImage(state.image,ox,oy,dw,dh);
    const data=oc.getImageData(0,0,W,H).data;
    let minX=W,minY=H,maxX=0,maxY=0,greenCount=0;
    const green=new Uint8Array(W*H);
    for(let y=0;y<H;y+=2) for(let x=0;x<W;x+=2){
      const i=(y*W+x)*4,hsv=rgbToHsv(data[i],data[i+1],data[i+2]);
      if(hsv.h>72&&hsv.h<175&&hsv.s>.18&&hsv.v>.12&&hsv.v<.82){
        green[y*W+x]=1;greenCount++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
      }
    }
    if(greenCount<100){$("scanMessage").innerHTML='<span class="result-symbol">!</span><span>Area meja hijau tidak terdeteksi dengan yakin. Gunakan mode manual untuk menempatkan bola.</span>';toast("Meja tidak terdeteksi");return;}
    const bounds={x:clamp(minX+5,0,W),y:clamp(minY+5,0,H),w:clamp(maxX-minX-10,100,W),h:clamp(maxY-minY-10,100,H)};
    state.bounds=bounds;
    const mask=new Uint8Array(W*H), visited=new Uint8Array(W*H);
    const x0=Math.floor(bounds.x+bounds.w*.015),x1=Math.ceil(bounds.x+bounds.w*.985);
    const y0=Math.floor(bounds.y+bounds.h*.015),y1=Math.ceil(bounds.y+bounds.h*.985);
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=(y*W+x)*4,hsv=rgbToHsv(data[i],data[i+1],data[i+2]);
      const isFelt=hsv.h>70&&hsv.h<178&&hsv.s>.20&&hsv.v>.10;
      const isForeground=!isFelt&&(hsv.s<.42||hsv.h<65||hsv.h>180);
      if(isForeground)mask[y*W+x]=1;
    }
    const found=[], stack=[];
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const start=y*W+x;if(!mask[start]||visited[start])continue;
      visited[start]=1;stack.length=0;stack.push(start);
      let mincx=x,maxcx=x,mincy=y,maxcy=y,area=0,sumH=0,sumS=0,sumV=0;
      while(stack.length){
        const idx=stack.pop(),px=idx%W,py=(idx/W)|0,i=idx*4,hsv=rgbToHsv(data[i],data[i+1],data[i+2]);
        area++;sumH+=hsv.h;sumS+=hsv.s;sumV+=hsv.v;
        mincx=Math.min(mincx,px);maxcx=Math.max(maxcx,px);mincy=Math.min(mincy,py);maxcy=Math.max(maxcy,py);
        const neighbors=[idx-1,idx+1,idx-W,idx+W];
        for(const ni of neighbors){
          if(ni<0||ni>=W*H||visited[ni]||!mask[ni])continue;
          const nx=ni%W,ny=(ni/W)|0;
          if(Math.abs(nx-px)>1||Math.abs(ny-py)>1)continue;
          visited[ni]=1;stack.push(ni);
        }
      }
      const bw=maxcx-mincx+1,bh=maxcy-mincy+1,ratio=bw/bh,fill=area/(bw*bh),diam=(bw+bh)/2;
      if(area<18||area>2600||diam<7||diam>66||ratio<.52||ratio>1.48||fill<.13)continue;
      const h=sumH/area,s=sumS/area,v=sumV/area;
      let type="white";
      if(v<.22)type="black";
      else if(s<.19)type="white";
      else if(h<16||h>345)type="red";
      else if(h<42)type="orange";
      else if(h<72)type="yellow";
      else if(h<180)type="green";
      else if(h<255)type="blue";
      else if(h<320)type="purple";
      else type="maroon";
      found.push({id:makeId(),x:(mincx+maxcx)/2,y:(mincy+maxcy)/2,r:clamp(diam*.46,7,18),type,score:fill});
    }
    found.sort((a,b)=>b.score-a.score);
    const unique=[];
    found.forEach(ball=>{
      if(!unique.some(other=>distance(other,ball)<Math.min(other.r,ball.r)*1.25))unique.push(ball);
    });
    state.balls=unique;
    const cue=unique.find(b=>b.type==="white");
    state.cueId=cue?cue.id:null;
    const obj=unique.find(b=>b.id!==state.cueId&&b.type!=="black")||unique.find(b=>b.id!==state.cueId);
    state.objectId=obj?obj.id:null;
    state.selectedId=null;
    drawMain();drawManual();
    const cueText=cue?"Bola putih terdeteksi.":"Bola putih belum dikenali; atur manual.";
    $("scanMessage").innerHTML=`<span class="result-symbol">✓</span><span>Smart Scan menemukan <b>${unique.length} kandidat bola</b>. ${cueText} Periksa dan koreksi hasil deteksi sebelum digunakan.</span>`;
    toast(unique.length+" kandidat bola ditemukan");
  }
  $("scanBtn").addEventListener("click",scanImage);
  $("resetTableBtn").addEventListener("click",()=>{state.image=null;state.imageName="";defaultLayout();$("imageLabel").textContent="Contoh meja latihan";$("imageInput").value="";$("scanMessage").innerHTML='<span class="result-symbol">i</span><span>Meja contoh dimuat. Upload screenshot untuk analisis gambar.</span>';drawMain();drawManual();toast("Meja direset");});

  $("saveShotBtn").addEventListener("click",()=>{
    const a=calculate();if(!a){toast("Pilih cue ball dan object ball terlebih dahulu");return;}
    const item={id:makeId(),date:new Date().toISOString(),mode:state.mode.toUpperCase()+(state.mode.startsWith("bank")?" · "+routeLabel(getRouteSequence()):""),pocket:pocketNames[state.pocket],route:state.mode==="compare"?"Compare "+state.compareDepth+" rails":routeLabel(getRouteSequence()),angle:Math.round(a.shotAngle),cut:Math.round(a.cut),power:Math.round(a.recommended),hit:a.hit,balls:state.balls.length};
    if($("localSaveToggle").checked){
      state.history.unshift(item);state.history=state.history.slice(0,50);
      try{localStorage.setItem("8bp_history",JSON.stringify(state.history));}catch(e){}
    }
    toast("Analisis disimpan");renderHistory();
  });
  function loadHistory(){try{state.history=JSON.parse(localStorage.getItem("8bp_history")||"[]");}catch(e){state.history=[];}}
  function renderHistory(){
    const list=$("historyList"),empty=$("emptyHistory");
    $("historyCount").textContent=state.history.length+" SAVED";
    list.innerHTML="";
    empty.style.display=state.history.length?"none":"block";
    state.history.forEach(item=>{
      const el=document.createElement("div");el.className="history-item";
      const date=new Date(item.date).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"});
      const left=document.createElement("div"),right=document.createElement("div");
      const title=document.createElement("b");title.textContent=(item.mode||"AIM")+" · "+(item.pocket||"Pocket");
      const sub=document.createElement("small");sub.textContent=date+" · "+item.balls+" bola · "+(item.route||"Direct")+" · "+(item.hit?"Alignment ON":"Perlu koreksi");
      const score=document.createElement("strong");score.textContent=item.power+"%";
      const label=document.createElement("small");label.textContent="POWER GUIDE";
      left.append(title,sub);right.append(score,label);el.append(left,right);list.append(el);
    });
  }
  $("clearHistoryBtn").addEventListener("click",()=>{state.history=[];localStorage.removeItem("8bp_history");renderHistory();toast("Riwayat dihapus");});
  $("hapticToggle").addEventListener("change",()=>{if($("hapticToggle").checked&&navigator.vibrate)navigator.vibrate(15);});
  $("awakeToggle").addEventListener("change",async e=>{
    if(!("wakeLock" in navigator)){toast("Fitur tidak didukung perangkat ini");e.target.checked=false;return;}
    try{if(e.target.checked)window.wakeLockHandle=await navigator.wakeLock.request("screen");else if(window.wakeLockHandle)await window.wakeLockHandle.release();toast(e.target.checked?"Layar dijaga tetap aktif":"Pengaturan dinonaktifkan");}catch(err){e.target.checked=false;toast("Tidak dapat mengaktifkan keep-awake");}
  });

  populateRoutes();
  $("lineModeSelect").value=state.mode;
  $("routeRow").hidden=true;
  $("compareDepthRow").hidden=true;
  loadHistory();
  drawMain();drawManual();renderHistory();
})(); 
