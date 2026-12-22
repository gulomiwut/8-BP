"use strict";
(async()=>{
 const call=async(action,body)=>{const r=await fetch("/api/auth?action="+action,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error("Sesi tidak tersedia.");return r.json();};
 const logout=document.getElementById("logoutBtn");
 logout.onclick=async()=>{logout.disabled=true;try{await call("logout",{});if(window.NativeOverlay)window.NativeOverlay.postMessage("stop");location.replace("/");}catch{logout.disabled=false;alert("Gagal keluar. Periksa koneksi internet.");}};
 async function check(){try{const {user}=await call("session");document.getElementById("accountName").textContent=user.username+" · "+(user.role==="admin"?"Admin":"Pengguna");document.getElementById("adminLink").hidden=user.role!=="admin";}catch{if(window.NativeOverlay)window.NativeOverlay.postMessage("stop");location.replace("/");}}
 await check();setInterval(check,60000);window.addEventListener("focus",check);
})();
