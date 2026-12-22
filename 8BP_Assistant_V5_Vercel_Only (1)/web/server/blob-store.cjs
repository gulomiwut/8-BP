"use strict";
// Never import this module into public assets. Use a dedicated PRIVATE Blob store.
const PATH="8bp-auth/accounts-v5.json", MAX_BYTES=2*1024*1024;
class StoreUnavailable extends Error { constructor(){super("Penyimpanan akun Vercel tidak tersedia.");} }
class StoreConflict extends Error {}
function createBlobStore(loadSDK=()=>import("@vercel/blob")){
  async function read(){
    try{
      const sdk=await loadSDK();
      const result=await sdk.get(PATH,{access:"private",useCache:false});
      if(result===null)return null;
      if(!result||result.statusCode!==200||!result.blob?.etag||!result.stream)throw new StoreUnavailable();
      if(result.blob.size>MAX_BYTES)throw new StoreUnavailable();
      const raw=await new Response(result.stream).text();
      if(Buffer.byteLength(raw)>MAX_BYTES)throw new StoreUnavailable();
      const data=JSON.parse(raw);
      if(data.schema!==1||!Array.isArray(data.users)||!Array.isArray(data.sessions)||!data.attempts||typeof data.attempts!=="object")throw new StoreUnavailable();
      return {data,etag:result.blob.etag};
    }catch{throw new StoreUnavailable();}
  }
  async function write(data,etag=null){
    const raw=JSON.stringify(data);
    if(Buffer.byteLength(raw)>MAX_BYTES)throw new StoreUnavailable();
    let sdk;
    try{
      sdk=await loadSDK();
      // No blind overwrites: atomic creation, or compare-and-set with exact ETag.
      const options={access:"private",addRandomSuffix:false,contentType:"application/json",allowOverwrite:etag!==null};
      if(etag!==null)options.ifMatch=etag;
      return await sdk.put(PATH,raw,options);
    }catch(error){
      if(error?.name==="BlobPreconditionFailedError"||(typeof sdk?.BlobPreconditionFailedError==="function"&&error instanceof sdk.BlobPreconditionFailedError))throw new StoreConflict();
      // On initial create, verify if another concurrent initializer won.
      if(etag===null){
        const existing=await read().catch(()=>null);
        if(existing)throw new StoreConflict();
      }
      throw new StoreUnavailable();
    }
  }
  return {read,write};
}
module.exports={createBlobStore,StoreConflict,StoreUnavailable};
