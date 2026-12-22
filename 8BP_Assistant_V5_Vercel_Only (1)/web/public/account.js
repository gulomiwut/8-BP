"use strict";
const $=id=>document.getElementById(id);
Auth.session().then(u=>{$("accountHint").textContent=u.username+" · "+(u.role==="admin"?"Administrator":"Pengguna");$("accountCard").hidden=false;}).catch(()=>location.replace("/"));
$("changeForm").addEventListener("submit",async e=>{e.preventDefault();if($("newPassword").value!==$("confirmPassword").value){Auth.feedback("Konfirmasi password tidak sama.");return;}const b=e.target.querySelector("button[type=submit]");b.disabled=true;try{await Auth.call("change-password",{current:$("current").value,password:$("newPassword").value});e.target.reset();if(window.NativeOverlay)window.NativeOverlay.postMessage("stop");location.replace("/");}catch(err){Auth.feedback(err.message);b.disabled=false;}});
