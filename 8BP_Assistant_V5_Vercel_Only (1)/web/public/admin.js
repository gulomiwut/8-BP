"use strict";
const $=id=>document.getElementById(id);let page=1,resetId=null,busy=false;
const actionButton=(text,fn,kind="secondary")=>{const b=document.createElement("button");b.className="auth-button "+kind;b.type="button";b.textContent=text;b.addEventListener("click",fn);return b;};
function error(e){Auth.feedback(e.message);if(e.status===401||e.status===403)location.replace("/");}
async function load(){
  const data=await Auth.call("list&page="+page);
  $("users").replaceChildren();
  for(const u of data.users){
    const row=document.createElement("tr");
    for(const value of [u.username,u.role==="admin"?"Admin":"Pengguna"]){const td=document.createElement("td");td.textContent=value;row.append(td);}
    const status=document.createElement("td"),pill=document.createElement("span");pill.className="auth-status"+(u.active?"":" off");pill.textContent=u.active?"Aktif":"Nonaktif";status.append(pill);row.append(status);
    const td=document.createElement("td");
    if(u.role==="user"){
      td.append(actionButton(u.active?"Nonaktifkan":"Aktifkan",async()=>{
        if(busy)return;if(!confirm((u.active?"Nonaktifkan ":"Aktifkan ")+u.username+"?"))return;
        busy=true;try{await Auth.call("status",{id:u.id,active:!u.active});await load();Auth.feedback("Status diperbarui.",true);}catch(e){error(e);}finally{busy=false;}
      },u.active?"danger":"secondary"),actionButton("Reset password",()=>{resetId=u.id;$("resetTitle").textContent="Reset password: "+u.username;$("resetCard").hidden=false;$("resetPass").value="";$("resetPass").focus();}));
    }else td.textContent="—";
    row.append(td);$("users").append(row);
  }
  if(!data.users.length){const r=document.createElement("tr");const td=document.createElement("td");td.colSpan=4;td.textContent="Belum ada akun pada halaman ini.";r.append(td);$("users").append(r);}
  $("prev").disabled=page<=1;$("next").disabled=!data.hasMore;
}
$("createForm").addEventListener("submit",async e=>{
 e.preventDefault();if(busy)return;busy=true;const b=e.currentTarget.querySelector("button[type=submit]");b.disabled=true;
 try{await Auth.call("create",{username:$("newUser").value,password:$("newPass").value});e.target.reset();page=1;await load();Auth.feedback("Akun pengguna berhasil dibuat.",true);}catch(e){error(e);}finally{busy=false;b.disabled=false;}
});
$("resetForm").addEventListener("submit",async e=>{e.preventDefault();if(!resetId||busy)return;busy=true;const b=e.currentTarget.querySelector("button[type=submit]");b.disabled=true;
 try{await Auth.call("reset-password",{id:resetId,password:$("resetPass").value});$("resetCard").hidden=true;$("resetPass").value="";resetId=null;Auth.feedback("Password diperbarui.",true);}catch(e){error(e);}finally{busy=false;b.disabled=false;}
});
$("cancelReset").onclick=()=>{resetId=null;$("resetPass").value="";$("resetCard").hidden=true;};
$("prev").onclick=()=>{if(page>1){page--;load().catch(error);}};$("next").onclick=()=>{page++;load().catch(error);};$("refresh").onclick=()=>load().catch(error);
$("logout").onclick=()=>Auth.signout().catch(error);
(async()=>{try{const u=await Auth.session();if(u.role!=="admin"){location.replace("/app");return;}$("adminName").textContent=u.username+" · Administrator";$("adminContent").hidden=false;await load();}catch(e){error(e);}})();
