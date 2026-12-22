"use strict";
window.Auth={
 async call(action,body){
  const url="/api/auth?action="+action;
  const response=await fetch(url,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){const err=new Error(data.error||"Server tidak dapat dihubungi.");err.status=response.status;throw err;}
  return data;
 },
 feedback(message,ok=false){const el=document.querySelector("#feedback");if(el){el.textContent=message;el.classList.toggle("ok",ok);}},
 async signout(){await this.call("logout",{});if(window.NativeOverlay)window.NativeOverlay.postMessage("stop");location.replace("/");},
 async session(){return (await this.call("session")).user;},
};
document.querySelectorAll("[data-toggle]").forEach(b=>b.addEventListener("click",()=>{const input=document.getElementById(b.dataset.toggle);const visible=input.type==="password";input.type=visible?"text":"password";b.textContent=visible?"Sembunyikan":"Lihat";}));
