const assert=require("node:assert/strict");
const {createBlobStore,StoreConflict,StoreUnavailable}=require("../web/server/blob-store.cjs");
let body=null,etag=0,err=false;
class BlobPreconditionFailedError extends Error{}
const sdk={
 BlobPreconditionFailedError,
 async get(path,opt){
   assert.equal(path,"8bp-auth/accounts-v5.json");assert.equal(opt.access,"private");assert.equal(opt.useCache,false);
   if(err)throw Error("unavailable");
   if(body===null)return null;
   return {statusCode:200,blob:{size:Buffer.byteLength(body),etag:String(etag)},stream:new Response(body).body};
 },
 async put(path,value,options){
   assert.equal(path,"8bp-auth/accounts-v5.json");assert.equal(options.access,"private");
   assert.equal(options.addRandomSuffix,false);assert.equal(options.contentType,"application/json");
   if(!options.allowOverwrite&&body!==null)throw Error("already exists");
   if(options.allowOverwrite&&options.ifMatch!==String(etag))throw new BlobPreconditionFailedError();
   body=value;etag++;return {etag:String(etag)};
 }
};
(async()=>{
 const store=createBlobStore(async()=>sdk);
 const sample={schema:1,users:[],sessions:[],attempts:{}};
 assert.equal(await store.read(),null);
 await store.write(sample,null);
 const record=await store.read();assert.deepEqual(record.data,sample);
 await assert.rejects(()=>store.write(sample,null),StoreConflict);
 await store.write(sample,record.etag);
 await assert.rejects(()=>store.write(sample,record.etag),StoreConflict);
 err=true;await assert.rejects(()=>store.read(),StoreUnavailable);
 console.log("Blob adapter mock passed: private no-cache reads, no blind overwrite, ETag conflict and fail-closed");
})().catch(e=>{console.error(e);process.exit(1);});
