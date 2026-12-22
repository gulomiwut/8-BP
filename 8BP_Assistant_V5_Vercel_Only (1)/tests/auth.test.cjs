const assert=require("node:assert/strict");
const {createAuth}=require("../web/server/auth.cjs");
const {StoreConflict,StoreUnavailable}=require("../web/server/blob-store.cjs");
const appFactory=require("../web/api/app.js").createAppHandler;
let state=null,version=0,forcedConflict=false,writes=0,fail=false;
const store={
 async read(){if(fail)throw new StoreUnavailable();return state?{data:structuredClone(state),etag:String(version)}:null;},
 async write(data,etag){
   if(forcedConflict){forcedConflict=false;throw new StoreConflict();}
   if((state===null?null:String(version))!==etag)throw new StoreConflict();
   state=structuredClone(data);version++;writes++;
 }
};
let now=Date.now(),initial="test-only-initial-admin-123";
const {handler,session}=createAuth(store,{clock:()=>now,bootstrap:()=>initial});
const app=appFactory(session);
async function call(action,method="GET",body,token,origin="https://test.example",h=handler){
 const req={url:action,method,headers:{host:"test.example","content-type":"application/json",origin,"x-vercel-forwarded-for":"192.0.2.1",...(token?{cookie:"__Host-8bp_session="+token}:{})},body};
 const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},end(v){this.body=v;}};
 await h(req,res);return res;
}
const route=a=>"/api/auth?action="+a;
const login=(username,password)=>call(route("login"),"POST",{username,password});
const tokenFrom=r=>r.headers["Set-Cookie"].match(/^__Host-8bp_session=([A-Za-z0-9_-]+)/)[1];
const data=r=>JSON.parse(r.body);
(async()=>{
 assert.equal((await call(route("session"))).statusCode,401);
 assert.equal((await call("/app","GET",undefined,undefined,undefined,app)).statusCode,302);
 const missingBootstrap=createAuth(store,{bootstrap:()=>undefined});
 assert.equal((await call(route("login"),"POST",{username:"admin",password:"test-only-password"},undefined,undefined,missingBootstrap.handler)).statusCode,503);
 const admin=await login("Admin",initial);assert.equal(admin.statusCode,200);
 const adminToken=tokenFrom(admin);
 assert.match(admin.headers["Set-Cookie"],/HttpOnly; Secure; SameSite=Strict/);
 assert.equal(data(admin).user.role,"admin");
 assert.ok(!admin.body.includes(adminToken));
 assert.ok(!JSON.stringify(state).includes(initial));
 assert.ok(!JSON.stringify(state).includes(adminToken));
 // Once bootstrap completed, deploy without ADMIN_PASSWORD.
 initial=undefined;
 assert.equal((await call(route("session"),"GET",undefined,adminToken)).statusCode,200);
 assert.equal((await call(route("create"),"POST",{username:"test01",password:"short"},adminToken)).statusCode,400);
 assert.equal((await call(route("create"),"POST",{username:"test01",password:"test-only-password"},adminToken,"https://evil.example")).statusCode,403);
 forcedConflict=true;
 const created=await call(route("create"),"POST",{username:"test01",password:"test-only-password",role:"admin"},adminToken);
 assert.equal(created.statusCode,201);assert.equal(data(created).user.role,"user");
 const uid=data(created).user.id;
 assert.equal((await call(route("create"),"POST",{username:"test01",password:"test-only-password"},adminToken)).statusCode,409);
 // Simultaneous updates to the same registry must retain both accounts.
 const [a,b]=await Promise.all(["test02","test03"].map(username=>call(route("create"),"POST",{username,password:"other-test-password"},adminToken)));
 assert.equal(a.statusCode,201);assert.equal(b.statusCode,201);
 assert.equal(state.users.length,4);
 let userLogin=await login("test01","test-only-password");assert.equal(userLogin.statusCode,200);
 let userToken=tokenFrom(userLogin);
 assert.equal((await call(route("list"),"GET",undefined,userToken)).statusCode,403);
 assert.equal((await call(route("create"),"POST",{username:"foo",password:"test-only-password"},userToken)).statusCode,403);
 assert.equal((await call("/app","GET",undefined,userToken,undefined,app)).statusCode,200);
 const previousWrites=writes;
 await call(route("session"),"GET",undefined,userToken);
 assert.equal(writes,previousWrites,"session reads must not write");
 assert.equal((await call(route("status"),"POST",{id:uid,active:false},adminToken)).statusCode,200);
 assert.equal((await call(route("session"),"GET",undefined,userToken)).statusCode,401);
 assert.equal((await login("test01","test-only-password")).statusCode,401);
 assert.equal((await call(route("status"),"POST",{id:uid,active:true},adminToken)).statusCode,200);
 userLogin=await login("test01","test-only-password");userToken=tokenFrom(userLogin);
 const reset=await call(route("reset-password"),"POST",{id:uid,password:"new-test-password"},adminToken);
 assert.equal(reset.statusCode,200);
 assert.equal((await call(route("session"),"GET",undefined,userToken)).statusCode,401);
 assert.equal((await login("test01","test-only-password")).statusCode,401);
 userLogin=await login("test01","new-test-password");userToken=tokenFrom(userLogin);
 const changed=await call(route("change-password"),"POST",{current:"new-test-password",password:"new-test-password-2"},userToken);
 assert.equal(changed.statusCode,200);assert.match(changed.headers["Set-Cookie"],/Max-Age=0/);
 assert.equal((await call(route("session"),"GET",undefined,userToken)).statusCode,401);
 userLogin=await login("test01","new-test-password-2");userToken=tokenFrom(userLogin);
 const out=await call(route("logout"),"POST",{},userToken);
 assert.equal(out.statusCode,200);assert.match(out.headers["Set-Cookie"],/Max-Age=0/);
 assert.equal((await call(route("session"),"GET",undefined,userToken)).statusCode,401);
 const count=await call(route("list"),"GET",undefined,adminToken);
 assert.equal(data(count).users.length,4);
 const adminId=data(count).users.find(u=>u.role==="admin").id;
 assert.equal((await call(route("reset-password"),"POST",{id:adminId,password:"another-test-password"},adminToken)).statusCode,404);
 // Account/IP/global login attempt limits persist and recover after time advances.
 for(let i=0;i<8;i++)assert.equal((await login("unknown","wrong-test-password")).statusCode,401);
 assert.equal((await login("unknown","wrong-test-password")).statusCode,429);
 now+=16*60000;
 assert.equal((await login("unknown","wrong-test-password")).statusCode,401);
 now+=3600000;
 assert.equal((await call(route("session"),"GET",undefined,adminToken)).statusCode,401);
 fail=true;
 assert.equal((await login("admin","random-invalid-password")).statusCode,503);
 console.log("Auth tests passed: bootstrap / hashes / cookies / roles / protected route / CSRF / atomic updates / password change / account revocation / logout / rate limit / expiry / storage errors");
})().catch(e=>{console.error(e);process.exit(1);});
