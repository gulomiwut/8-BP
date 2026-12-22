"use strict";
const crypto=require("node:crypto");
const {promisify}=require("node:util");
const {createBlobStore,StoreConflict,StoreUnavailable}=require("./blob-store.cjs");
const scrypt=promisify(crypto.scrypt);
const COOKIE="__Host-8bp_session", USERNAME=/^[a-z0-9][a-z0-9_-]{2,31}$/;
const TTL=3600000, WINDOW=15*60000, MAX_USERS=250, MAX_SESSIONS_PER_USER=5;
const SCRYPT={N:131072,r:8,p:1,maxmem:256*1024*1024};
const DUMMY={salt:"95ee151e9bd030936d360a618fea9091",hash:"00".repeat(64)};
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
function username(value){
  const u=typeof value==="string"?value.trim().toLowerCase():"";
  if(!USERNAME.test(u))throw new HttpError(400,"Username harus 3–32 karakter: huruf, angka, _ atau -.");
  return u;
}
function password(value){
  if(typeof value!=="string"||value.length<12||Buffer.byteLength(value,"utf8")>72)throw new HttpError(400,"Password minimal 12 karakter dan maksimal 72 byte.");
  return value;
}
const validInputPassword=v=>typeof v==="string"&&v.length>0&&Buffer.byteLength(v,"utf8")<=72;
const digest=value=>crypto.createHash("sha256").update(value).digest("hex");
async function hashPassword(value){
  const salt=crypto.randomBytes(16).toString("hex");
  const hash=(await scrypt(value,Buffer.from(salt,"hex"),64,SCRYPT)).toString("hex");
  return {salt,hash};
}
async function verifyPassword(value,credential){
  const usable=credential&&/^[0-9a-f]{32}$/.test(credential.salt)&&/^[0-9a-f]{128}$/.test(credential.hash);
  const c=usable?credential:DUMMY;
  const hash=await scrypt(value,Buffer.from(c.salt,"hex"),64,SCRYPT);
  return crypto.timingSafeEqual(hash,Buffer.from(c.hash,"hex"))&&!!usable;
}
function publicUser(u){return {id:u.id,username:u.username,role:u.role,active:u.active,createdAt:u.createdAt};}
function cookie(res,token="",age=0){res.setHeader("Set-Cookie",COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age);}
function send(res,status,data){
  res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","no-store, private");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data));
}
function getToken(req){
  const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(COOKIE+"="));
  if(!raw)return null;
  const token=raw.slice(COOKIE.length+1);
  return /^[A-Za-z0-9_-]{43}$/.test(token)?token:null;
}
function verifyOrigin(req){
  let u;try{u=new URL(req.headers.origin);}catch{throw new HttpError(403,"Permintaan tidak sah.");}
  if(u.protocol!=="https:"||u.host!==req.headers.host||req.headers["sec-fetch-site"]==="cross-site")throw new HttpError(403,"Permintaan tidak sah.");
  if(!/^application\/json(?:;|$)/i.test(req.headers["content-type"]||""))throw new HttpError(415,"Gunakan format JSON.");
}
async function readBody(req){
  if(Number(req.headers["content-length"]||0)>8192)throw new HttpError(413,"Permintaan terlalu besar.");
  let body=req.body;
  if(body===undefined){let n=0,parts=[];for await(const part of req){n+=part.length;if(n>8192)throw new HttpError(413,"Permintaan terlalu besar.");parts.push(part);}body=Buffer.concat(parts).toString();}
  if(typeof body==="string")try{if(Buffer.byteLength(body)>8192)throw new HttpError(413,"Permintaan terlalu besar.");body=JSON.parse(body);}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,"JSON tidak valid.");}
  if(!body||typeof body!=="object"||Array.isArray(body))throw new HttpError(400,"Data tidak valid.");
  return body;
}
function ipKey(req){
  // Vercel-supplied proxy header (not the client's arbitrary X-Forwarded-For).
  const ip=String(req.headers["x-vercel-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim().slice(0,128);
  return "ip:"+digest(ip);
}
function prune(db,now){
  db.sessions=db.sessions.filter(s=>s.expiresAt>now);
  for(const [key,item] of Object.entries(db.attempts))if(!item||item.until<=now)delete db.attempts[key];
}
function consumeAttempt(db,req,u,now){
  const ident="user:"+digest(u);
  const keys=[[ident,8],[ipKey(req),30],["global",150]];
  for(const [key,limit] of keys)if((db.attempts[key]?.count||0)>=limit)throw new HttpError(429,"Terlalu banyak percobaan. Tunggu sekitar 15 menit.");
  for(const [key] of keys){
    if(!db.attempts[key])db.attempts[key]={count:0,until:now+WINDOW};
    db.attempts[key].count++;
  }
  return ident;
}
function revokeUser(db,id){db.sessions=db.sessions.filter(s=>s.userId!==id);}
function resolveAuth(db,token,now){
  if(!token)throw new HttpError(401,"Silakan login terlebih dahulu.");
  const hash=digest(token),active=db.sessions.find(s=>s.hash===hash&&s.expiresAt>now);
  if(!active)throw new HttpError(401,"Sesi berakhir. Silakan login kembali.");
  const u=db.users.find(x=>x.id===active.userId);
  if(!u||!u.active||!["admin","user"].includes(u.role))throw new HttpError(403,"Akun tidak memiliki akses.");
  return {user:u,token};
}
function mustAdmin(u){if(u.role!=="admin")throw new HttpError(403,"Khusus administrator.");}
function targetUser(db,id){
  if(typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))throw new HttpError(400,"ID akun tidak valid.");
  const u=db.users.find(x=>x.id===id&&x.role==="user");
  if(!u)throw new HttpError(404,"Akun pengguna tidak ditemukan.");
  return u;
}
function createAuth(store=createBlobStore(),{clock=()=>Date.now(),bootstrap=()=>process.env.ADMIN_PASSWORD}={}){
  async function readOrInitialize(){
    let record=await store.read();
    if(record)return record;
    const initial=bootstrap();
    if(!initial||initial==="CHANGE_THIS_TO_A_UNIQUE_PASSWORD")throw new HttpError(503,"Setup awal: tambahkan ADMIN_PASSWORD di Environment Variables Vercel, lalu redeploy.");
    try{password(initial);}catch{throw new HttpError(503,"ADMIN_PASSWORD harus minimal 12 karakter dan maksimal 72 byte.");}
    const credentials=await hashPassword(initial);
    const db={schema:1,users:[{id:crypto.randomUUID(),username:"admin",role:"admin",active:true,createdAt:new Date(clock()).toISOString(),...credentials}],sessions:[],attempts:{}};
    try{await store.write(db,null);}catch(e){if(!(e instanceof StoreConflict))throw e;}
    record=await store.read();if(!record)throw new StoreUnavailable();
    return record;
  }
  async function mutate(fn,{initialize=false}={}){
    for(let n=0;n<6;n++){
      const record=initialize?await readOrInitialize():await store.read();
      if(!record)throw new HttpError(401,"Silakan login terlebih dahulu.");
      const now=clock(),db=structuredClone(record.data);prune(db,now);
      const result=await fn(db,now);
      if(result?.noWrite)return result;
      try{await store.write(db,record.etag);return result;}
      catch(e){if(!(e instanceof StoreConflict))throw e;}
    }
    throw new HttpError(503,"Akun sedang diperbarui. Silakan coba kembali.");
  }
  async function session(req){
    const token=getToken(req);if(!token)throw new HttpError(401,"Silakan login terlebih dahulu.");
    const record=await store.read();if(!record)throw new HttpError(401,"Silakan login terlebih dahulu.");
    return resolveAuth(record.data,token,clock());
  }
  async function handler(req,res){
    res.setHeader("Cache-Control","no-store, private");
    try{
      const parsed=new URL(req.url,"https://8bp.invalid");
      const action=parsed.searchParams.get("action")||"session";
      if(req.method==="GET"){
        if(action==="session"){const {user}=await session(req);return send(res,200,{user:publicUser(user)});}
        if(action==="list"){
          const token=getToken(req);if(!token)throw new HttpError(401,"Silakan login terlebih dahulu.");
          const record=await store.read();if(!record)throw new HttpError(401,"Silakan login terlebih dahulu.");
          const {user}=resolveAuth(record.data,token,clock());mustAdmin(user);
          const page=Math.min(1000,Math.max(1,Number.parseInt(parsed.searchParams.get("page")||"1",10)||1));
          const offset=(page-1)*50,users=record.data.users.slice(offset,offset+50).map(publicUser);
          return send(res,200,{users,page,hasMore:offset+50<record.data.users.length});
        }
        throw new HttpError(404,"Rute tidak ditemukan.");
      }
      if(req.method!=="POST")throw new HttpError(405,"Metode tidak diizinkan.");
      verifyOrigin(req);const body=await readBody(req);
      if(action==="login"){
        const u=username(body.username);
        if(!validInputPassword(body.password))throw new HttpError(401,"Username atau password salah, atau akun nonaktif.");
        const rawToken=crypto.randomBytes(32).toString("base64url");
        const result=await mutate(async(db,now)=>{
          const attempt=consumeAttempt(db,req,u,now);
          const account=db.users.find(x=>x.username===u);
          const valid=await verifyPassword(body.password,account);
          if(!valid||!account?.active)return {error:"Username atau password salah, atau akun nonaktif.",status:401};
          delete db.attempts[attempt];
          // Bound stored sessions, evict oldest on excess.
          const existing=db.sessions.filter(s=>s.userId===account.id).sort((a,b)=>a.expiresAt-b.expiresAt);
          for(const old of existing.slice(0,Math.max(0,existing.length-MAX_SESSIONS_PER_USER+1)))db.sessions=db.sessions.filter(s=>s.hash!==old.hash);
          db.sessions.push({hash:digest(rawToken),userId:account.id,expiresAt:now+TTL});
          return {user:publicUser(account)};
        },{initialize:true});
        if(result.error)throw new HttpError(result.status,result.error);
        cookie(res,rawToken,TTL/1000);return send(res,200,result);
      }
      const token=getToken(req);
      if(action==="logout"){
        if(token)await mutate(db=>{const before=db.sessions.length;db.sessions=db.sessions.filter(s=>s.hash!==digest(token));return {noWrite:db.sessions.length===before};});
        cookie(res);return send(res,200,{ok:true});
      }
      if(!token)throw new HttpError(401,"Silakan login terlebih dahulu.");
      const result=await mutate(async(db,now)=>{
        const {user}=resolveAuth(db,token,now);
        if(action==="change-password"){
          if(!validInputPassword(body.current))throw new HttpError(400,"Masukkan password lama.");
          const next=password(body.password);
          if(next===body.current)throw new HttpError(400,"Password baru harus berbeda.");
          const attempt=consumeAttempt(db,req,user.username,now);
          if(!await verifyPassword(body.current,user))return {error:"Password lama salah.",status:401};
          const credentials=await hashPassword(next);Object.assign(user,credentials);
          delete db.attempts[attempt];revokeUser(db,user.id);return {ok:true};
        }
        mustAdmin(user);
        if(action==="create"){
          const u=username(body.username),pw=password(body.password);
          if(db.users.some(x=>x.username===u))throw new HttpError(409,"Username sudah digunakan.");
          if(db.users.length>=MAX_USERS)throw new HttpError(409,"Batas akun versi ini sudah tercapai.");
          const newUser={id:crypto.randomUUID(),username:u,role:"user",active:true,createdAt:new Date(now).toISOString(),...await hashPassword(pw)};
          db.users.push(newUser);return {user:publicUser(newUser)};
        }
        if(action==="status"||action==="reset-password"){
          const target=targetUser(db,body.id);
          if(action==="status"){
            if(typeof body.active!=="boolean")throw new HttpError(400,"Status tidak valid.");
            target.active=body.active;
          }else{
            Object.assign(target,await hashPassword(password(body.password)));
            delete db.attempts["user:"+digest(target.username)];
          }
          revokeUser(db,target.id);return {user:publicUser(target)};
        }
        throw new HttpError(404,"Rute tidak ditemukan.");
      });
      if(result.error)throw new HttpError(result.status,result.error);
      if(action==="change-password")cookie(res);
      return send(res,action==="create"?201:200,result);
    }catch(e){
      if(e instanceof StoreUnavailable)return send(res,503,{error:"Vercel Blob Private belum terhubung atau tidak tersedia. Periksa Storage, kuota, dan deployment."});
      return send(res,e instanceof HttpError?e.status:500,{error:e instanceof HttpError?e.message:"Terjadi kesalahan pada server."});
    }
  }
  return {handler,session};
}
const auth=createAuth();
module.exports={...auth,createAuth,HttpError,publicUser,send,username,password,verifyOrigin};
