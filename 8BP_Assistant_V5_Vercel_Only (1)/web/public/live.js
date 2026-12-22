(()=>{
  "use strict";
  const $=id=>document.getElementById(id), E=window.AimEngine, canvas=$("liveCanvas"), ctx=canvas.getContext("2d");
  const {B,R,pockets,clamp,dist}=E;
  let balls=E.initial(), angle=-.3, enabled=false, mode="ball", drag=null, running=false, frame=0, last=0, acc=0, pocket=2, power=60, floatVisible=true;
  const guide=()=>balls.some(b=>b.potted)?null:E.solve(balls[0],balls[1],pockets[pocket],angle);
  function stroke(a,b,color,w=3,dash=[]){ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dash);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
  function circ(x,y,r,fill,strokeColor){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);if(fill){ctx.fillStyle=fill;ctx.fill();}if(strokeColor){ctx.strokeStyle=strokeColor;ctx.lineWidth=2;ctx.stroke();}}
  function draw(){
    ctx.clearRect(0,0,900,480);ctx.fillStyle="#09130e";ctx.fillRect(0,0,900,480);
    ctx.fillStyle="#614833";ctx.beginPath();ctx.roundRect(18,18,864,444,24);ctx.fill();
    ctx.fillStyle="#164d39";ctx.fillRect(B.x,B.y,B.w,B.h);
    ctx.strokeStyle="#9b7950";ctx.lineWidth=5;ctx.strokeRect(B.x,B.y,B.w,B.h);
    ctx.strokeStyle="#ffffff13";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(450,40);ctx.lineTo(450,440);ctx.stroke();
    pockets.forEach((p,i)=>{circ(p.x,p.y,25,"#050906",i===pocket?"#8ff4b0":null);});
    const g=guide();
    if(enabled&&!running&&g){
      stroke(balls[1],pockets[pocket],"#ffbc65",3,[10,8]);
      stroke(balls[0],g.ghost,"#a2fbbc",3,[8,6]);circ(g.ghost.x,g.ghost.y,R,null,"#a2fbbc");
      stroke(balls[0],g.point||E.edge(balls[0],angle),g.aligned?"#fff":"#55c8ff",4);
      if(g.point)circ(g.point.x,g.point.y,4,"#55c8ff");
    }
    balls.forEach((b,i)=>{if(!b.potted){circ(b.x,b.y,R,i?"#eab54e":"#f2f6f4","#ffffff88");circ(b.x-4,b.y-4,4,"#ffffff70");}});
    $("liveStatus").textContent=enabled?"ON":"OFF";
    $("liveStatus").classList.toggle("aim-on",enabled);
    $("liveToggle").textContent=enabled?"OFF":"ON";$("liveToggle").setAttribute("aria-pressed",String(enabled));
    $("floatAim").hidden=!enabled||!floatVisible;
    $("floatShow").disabled=!enabled||floatVisible;
    $("liveAlign").disabled=!enabled||running||!g;
    $("liveShoot").disabled=!enabled||running||balls.some(b=>b.potted);
    $("modeBall").disabled=running;$("modeAim").disabled=running;
    $("livePocket").disabled=running;$("liveStrength").disabled=running;
    $("floatState").textContent=running?"TEMBAK":g&&g.aligned?"SEJAJAR":"ATUR";
    $("floatError").textContent=running?"Simulasi berjalan":g?Math.abs(g.error*180/Math.PI).toFixed(1)+"° selisih":"Atur ulang bola";
    $("floatPower").textContent=g?"Estimasi tenaga "+g.power+"%":"Tidak ada rute langsung";
    $("aimInstruction").textContent=!enabled?"Aktifkan panduan untuk mulai.":running?"Simulasi tumbukan dan pantulan":mode==="ball"?"Geser bola putih atau kuning":"Ketuk / geser arah bidikan";
  }
  function setMode(v){mode=v;$("modeBall").classList.toggle("selected",v==="ball");$("modeAim").classList.toggle("selected",v==="aim");draw();}
  function pointer(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*900/r.width,y:(e.clientY-r.top)*480/r.height};}
  function applyPointer(p){
    if(mode==="aim"){angle=Math.atan2(p.y-balls[0].y,p.x-balls[0].x);}
    else if(drag!==null){const q={x:clamp(p.x,B.x+R,B.x+B.w-R),y:clamp(p.y,B.y+R,B.y+B.h-R)};if(dist(q,balls[1-drag])>=2*R)Object.assign(balls[drag],q);}
    draw();
  }
  canvas.addEventListener("pointerdown",e=>{
    if(!enabled||running||balls.some(b=>b.potted))return;
    const p=pointer(e);if(mode==="ball"){drag=balls.findIndex(b=>dist(p,b)<R*2.6);if(drag<0){drag=null;return;}}
    canvas.setPointerCapture(e.pointerId);applyPointer(p);
  });
  canvas.addEventListener("pointermove",e=>{if(enabled&&!running&&canvas.hasPointerCapture(e.pointerId))applyPointer(pointer(e));});
  canvas.addEventListener("pointerup",()=>drag=null);canvas.addEventListener("pointercancel",()=>drag=null);
  $("liveToggle").onclick=()=>{enabled=!enabled;floatVisible=true;$("liveResult").textContent=enabled?"Panduan aktif. Atur bola dan arah bidikan; tembak untuk menguji.":"Panduan nonaktif.";draw();};
  $("modeBall").onclick=()=>setMode("ball");$("modeAim").onclick=()=>setMode("aim");
  $("livePocket").onchange=e=>{pocket=Number(e.target.value);draw();};
  $("liveStrength").oninput=e=>{power=Number(e.target.value);$("liveStrengthOut").textContent=power+"%";};
  $("liveAlign").onclick=()=>{const g=guide();if(g){angle=g.ideal;power=g.power;$("liveStrength").value=power;$("liveStrengthOut").textContent=power+"%";draw();}};
  function tick(ts){
    if(!running)return;
    if(last)acc+=Math.min((ts-last)/1000,.07);last=ts;
    const dt=1/240;
    while(acc>=dt){E.step(balls,dt);acc-=dt;}
    if(!E.moving(balls)){running=false;$("liveResult").textContent=(balls[1].potted?"Bola target masuk lubang.":"Bola target belum masuk.")+(balls[0].potted?" Bola putih juga masuk (scratch).":"")+" Reset untuk menguji kembali.";draw();return;}
    draw();frame=requestAnimationFrame(tick);
  }
  $("liveShoot").onclick=()=>{if(!enabled||running||!E.fire(balls,angle,power))return;running=true;last=acc=0;$("liveResult").textContent="Tembakan simulasi sedang berjalan…";draw();frame=requestAnimationFrame(tick);};
  $("liveReset").onclick=()=>{cancelAnimationFrame(frame);running=false;balls=E.initial();angle=-.3;last=acc=0;$("liveResult").textContent="Meja direset. Atur kembali arah bidikan.";draw();};
  $("floatHide").onclick=()=>{floatVisible=false;draw();};$("floatShow").onclick=()=>{floatVisible=true;draw();};
  const panel=$("floatAim"),handle=$("floatHandle");let offset=null;
  handle.addEventListener("pointerdown",e=>{const r=panel.getBoundingClientRect();offset={x:e.clientX-r.left,y:e.clientY-r.top};handle.setPointerCapture(e.pointerId);});
  handle.addEventListener("pointermove",e=>{if(!offset||!handle.hasPointerCapture(e.pointerId))return;const r=panel.parentElement.getBoundingClientRect();panel.style.left=clamp(e.clientX-r.left-offset.x,0,Math.max(0,r.width-panel.offsetWidth))+"px";panel.style.top=clamp(e.clientY-r.top-offset.y,0,Math.max(0,r.height-panel.offsetHeight))+"px";panel.style.right="auto";});
  handle.addEventListener("pointerup",()=>offset=null);handle.addEventListener("pointercancel",()=>offset=null);
  window.addEventListener("resize",()=>{panel.style.left="";panel.style.top="";panel.style.right="";});
  const native=$("nativeToggle"),status=$("nativeStatus");
  window.updateNativeOverlay=function(on,message){native.disabled=false;native.textContent=on?"OFF":"ON";native.setAttribute("aria-pressed",String(on));status.textContent=message||(on?"Aktif • gunakan tombol mengambang di layar":"Nonaktif • izin tampil di atas aplikasi diperlukan");};
  if(window.NativeOverlay&&typeof window.NativeOverlay.postMessage==="function"){
    native.onclick=()=>window.NativeOverlay.postMessage("toggle");window.NativeOverlay.postMessage("status");
  }else{native.disabled=true;status.textContent="Khusus APK Android — web hanya mengambang di halaman.";}
  draw();
})();
