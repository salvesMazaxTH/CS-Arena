
const { app, BrowserWindow, protocol, session, Menu } = require("electron");
const path=require("node:path");
const fs=require("node:fs");
const os=require("node:os");
const appName="CSA RPG com Cartas";
const appOrigin="csa://game/";
const smokeFile=process.env.CSA_DESKTOP_SMOKE_RESULT||"";
const smoke=Boolean(smokeFile);
const clientDir=app.isPackaged?path.join(__dirname,"client"):path.resolve(__dirname,"../dist/client");
app.setName(appName);
app.setAppUserModelId("com.csa.rpg.cartas.desktop");
if(smoke)app.setPath("userData",fs.mkdtempSync(path.join(os.tmpdir(),"csa-smoke-")));
else app.setPath("userData",path.join(app.getPath("appData"),appName));
protocol.registerSchemesAsPrivileged([{scheme:"csa",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
let window;
let externalRequests=[];
function configuredNetworkOrigins(){
 const config=fs.readFileSync(path.join(clientDir,"config.js"),"utf8");
 const allowed=new Set();
 const payload=config.match(/Object\.freeze\((\{.*\})\);/);
 if(payload){const data=JSON.parse(payload[1]);
   for(const value of [data.onlineServerUrl,data.supabaseUrl,data.onlineServerPort?"http://127.0.0.1:"+data.onlineServerPort:""]){
      if(value){const url=new URL(value);allowed.add(url.origin);allowed.add(url.origin.replace(/^http/,"ws"));}
   }
 }
 return allowed;
}
function writeSmoke(result){
 if(smoke){fs.writeFileSync(smokeFile,JSON.stringify(result,null,2),"utf8");app.exit(result.ok?0:1);}
}
app.whenReady().then(async()=>{
 if(!fs.existsSync(path.join(clientDir,"index.html")))throw Error("Cliente local não foi compilado.");
 // Native Electron file delivery; no HTTP/game server or Chrome installation.
 protocol.registerSource("csa",{routes:[{match:{host:"game"},source:{type:"directory",root:clientDir,index:"index.html"}}]});
 const permitted=configuredNetworkOrigins();
 session.defaultSession.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*","ws://*/*","wss://*/*"]},(details,callback)=>{
   externalRequests.push(details.url);
   callback({cancel:smoke||!permitted.has(new URL(details.url).origin)});
 });
 Menu.setApplicationMenu(null);
 window=new BrowserWindow({
   title:appName,width:1280,height:800,minWidth:850,minHeight:500,show:!smoke,
   backgroundColor:"#0d0c14",icon:path.join(__dirname,"icon.ico"),autoHideMenuBar:true,
   webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,paintWhenInitiallyHidden:true}
 });
 window.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 window.webContents.on("will-navigate",(event,url)=>{if(!url.startsWith(appOrigin))event.preventDefault();});
 window.on("closed",()=>{window=null;});
 if(!smoke)window.maximize();
 await window.loadURL(appOrigin);
 if(smoke){
   const result=await window.webContents.executeJavaScript("(async()=>{"
     +"const wait=async(fn,label,ms=25000)=>{let t=Date.now()+ms;while(Date.now()<t){let r=fn();if(r)return r;await new Promise(r=>setTimeout(r,80));}throw Error('Timeout '+label)};"
     +"const click=async(s)=>{let e=await wait(()=>{let e=document.querySelector(s);return e&&!e.disabled&&e.getBoundingClientRect().width>0?e:null},s);e.click()};"
     +"await wait(()=>document.querySelector('.hub-team-card'),'lobby');"
     +"await click('.hub-team-card');await click('#hubPlayAiBtn');await click('.hub-team-card');await click('#hubAiStartBtn');"
     +"await click('#firstChoiceChips [data-champion-key=ronan]');await click('.card-inspect-dialog [data-play]');"
     +"await click('.card-prepare');await wait(()=>document.querySelector('#playerLineupBanner .card-pool b')?.textContent==='0','energy');"
     +"await click('#skip-slot-btn');await wait(()=>Number(document.querySelector('#playerLineupBanner .card-pool b')?.textContent)>=20,'next turn',55000);"
     +"return {title:document.title,three:window.THREE?.REVISION,origin:location.origin,worker:typeof Worker==='function',momentum:document.querySelector('#playerLineupBanner .card-pool b')?.textContent};})()",true);
   writeSmoke({ok:result.three==="160"&&externalRequests.length===0,result,externalRequests});
 }
}).catch(error=>{
 console.error(error);
 if(smoke)writeSmoke({ok:false,error:error.stack||String(error),externalRequests});else app.exit(1);
});
app.on("window-all-closed",()=>app.quit());
