const {session,HttpError}=require("../server/auth.cjs");
const html=require("../server/app-template.cjs");
function createAppHandler(check=session){return async(req,res)=>{
  res.setHeader("Cache-Control","no-store, private");
  if(req.method!=="GET"){res.statusCode=405;return res.end("Metode tidak diizinkan");}
  try{
    await check(req);
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.statusCode=200;res.end(html);
  }catch(e){
    if(e instanceof HttpError&&[401,403].includes(e.status)){res.statusCode=302;res.setHeader("Location","/");return res.end();}
    res.statusCode=503;res.end("Layanan autentikasi belum tersedia. Silakan hubungi admin.");
  }
};}
module.exports=createAppHandler();
module.exports.createAppHandler=createAppHandler;
