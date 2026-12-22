"use strict";
const form=document.getElementById("loginForm"),button=document.getElementById("loginBtn");
const destination=user=>user.role==="admin"?"/admin.html":"/app";
Auth.session().then(u=>location.replace(destination(u))).catch(()=>{});
form.addEventListener("submit",async e=>{
 e.preventDefault();button.disabled=true;button.textContent="Memeriksa akun...";
 Auth.feedback("");
 try{const data=await Auth.call("login",{username:form.username.value,password:form.password.value});form.reset();location.replace(destination(data.user));}
 catch(err){Auth.feedback(err.message);button.disabled=false;button.textContent="Masuk";}
});
