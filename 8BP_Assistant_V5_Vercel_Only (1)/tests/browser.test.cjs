const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const template=require("../web/server/app-template.cjs");
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
 try{
 const page=await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true});
 let logged=false,role="user",list=[];
 const u=()=>({username:role==="admin"?"admin":"pengguna01",role,active:true});
 await page.route("**/api/auth?**",async r=>{
   const action=new URL(r.request().url()).searchParams.get("action");
   if(action==="login"){logged=true;return r.fulfill({json:{user:u()}});}
   if(action==="logout"){logged=false;return r.fulfill({json:{ok:true}});}
   if(!logged)return r.fulfill({status:401,json:{error:"Login diperlukan."}});
   if(action==="session")return r.fulfill({json:{user:u()}});
   if(action==="list")return r.fulfill({json:{users:list,hasMore:false}});
   if(action==="create"){list.push({username:r.request().postDataJSON().username,role:"user",active:true,id:"1"});return r.fulfill({status:201,json:{user:list.at(-1)}});}
   return r.fulfill({status:400,json:{error:"Unexpected mock action"}});
 });
 await page.route("**/app",r=>logged?r.fulfill({contentType:"text/html",body:template}):r.fulfill({status:302,headers:{location:"/"}}));
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:8765");
 await page.locator("#username").fill("pengguna01");await page.locator("#password").fill("test-only-password");await page.locator("#loginBtn").click();
 await page.waitForURL("**/app");assert.equal(await page.locator("#adminLink").isVisible(),false);
 await page.getByRole("button",{name:"BUKA LIVE AIM"}).click();
 await page.locator("#liveToggle").click();assert.equal(await page.locator("#liveStatus").innerText(),"ON");
 await page.locator("#liveAlign").click();assert.equal(await page.locator("#floatError").innerText(),"0.0° selisih");
 await page.locator("#liveShoot").click();await page.waitForFunction(()=>document.querySelector("#liveResult").textContent.includes("Bola target masuk"),{},{timeout:16000});
 await page.locator("#logoutBtn").click();await page.waitForURL("http://127.0.0.1:8765/");
 role="admin";await page.locator("#username").fill("admin");await page.locator("#password").fill("test-only-password");await page.locator("#loginBtn").click();
 await page.waitForURL("**/admin.html");await page.locator("#newUser").fill("pengguna02");await page.locator("#newPass").fill("test-only-password");await page.getByRole("button",{name:"Buat akun"}).click();
 await page.locator("#users").getByText("pengguna02").waitFor();assert.equal(errors.length,0,errors.join(";"));
 console.log("Mocked UI login / role navigation / create user / app simulator passed");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
