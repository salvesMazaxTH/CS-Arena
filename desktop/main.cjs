
const { app, BrowserWindow, protocol, session, Menu, dialog } = require("electron");
const path=require("node:path");
const fs=require("node:fs");
const os=require("node:os");
const {spawn}=require("node:child_process");
const appName="Arcanexo";
const legacyStorageName="CSA RPG com Cartas";
const appOrigin="csa://game/";
const smokeFile=process.env.CSA_DESKTOP_SMOKE_RESULT||"";
const smoke=Boolean(smokeFile);
let clientDir=app.isPackaged?path.join(__dirname,"client"):path.resolve(__dirname,"../dist/client");
let clientSource="embedded";
const liveSmoke=process.env.CSA_DESKTOP_SMOKE_LIVE==="1";
function liveProject(){
 if(!app.isPackaged||(smoke&&!liveSmoke))return null;
 const candidate=process.env.PORTABLE_EXECUTABLE_DIR;
 if(!candidate)return null;
 try{
   const root=fs.realpathSync(candidate);
   if(!fs.existsSync(path.join(root,".git"))||!fs.existsSync(path.join(root,".csa-dev-launch")))return null;
   const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
   const script=fs.realpathSync(path.join(root,"scripts","refreshDesktopClient.js"));
   if(pkg.name!=="csa-rpg-com-cartas"||!script.startsWith(root+path.sep))return null;
   const node=path.join(process.env.ProgramFiles||"C:\\Program Files","nodejs","node.exe");
   return fs.existsSync(node)?{root,script,node}:null;
 }catch{return null;}
}
async function refreshProject(project){
 const result=await new Promise(resolve=>{
   const child=spawn(project.node,[project.script],{cwd:project.root,windowsHide:true,stdio:"ignore",env:process.env});
   const timer=setTimeout(()=>{child.kill();resolve(false);},120000);
   child.once("error",()=>{clearTimeout(timer);resolve(false);});
   child.once("exit",code=>{clearTimeout(timer);resolve(code===0);});
 });
 const dir=path.join(project.root,"dist","desktop-live-client");
 if(result&&fs.existsSync(path.join(dir,"client-manifest.json"))&&fs.existsSync(path.join(dir,".source-fingerprint"))){
   clientDir=dir;clientSource="local-project";return true;
 }
 return false;
}
app.setName(appName);
app.setAppUserModelId("com.csa.rpg.cartas.desktop");
if(smoke)app.setPath("userData",fs.mkdtempSync(path.join(os.tmpdir(),"csa-smoke-")));
else app.setPath("userData",path.join(app.getPath("appData"),legacyStorageName));
protocol.registerSchemesAsPrivileged([{scheme:"csa",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
let window;
let externalRequests=[];
let nativeCloseIntercepted=false;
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
 Menu.setApplicationMenu(null);
 window=new BrowserWindow({
   title:appName,width:1280,height:800,minWidth:850,minHeight:500,show:!smoke,
   backgroundColor:"#0d0c14",icon:path.join(__dirname,"icon.ico"),autoHideMenuBar:true,
   webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,paintWhenInitiallyHidden:true}
 });
 window.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 // Electron suppresses Chromium's beforeunload prompt; show a real native
 // confirmation instead so the OS close button never becomes a dead end.
 window.webContents.on("will-prevent-unload",event=>{
   nativeCloseIntercepted=true;
   if(smoke){event.preventDefault();return;}
   const choice=dialog.showMessageBoxSync(window,{
     type:"question",title:"Sair do Arcanexo?",message:"Existe uma partida em andamento.",
     detail:"Se sair agora, a partida pode ser interrompida.",buttons:["Sair","Continuar jogando"],defaultId:1,cancelId:1,noLink:true
   });
   if(choice===0)event.preventDefault();
 });
 window.webContents.on("will-navigate",(event,url)=>{if(!url.startsWith(appOrigin))event.preventDefault();});
 window.on("closed",()=>{window=null;});
 if(!smoke)window.maximize();
 const project=liveProject();
 if(project){
   await window.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent('<body style="background:#111019;color:#eec891;font:20px system-ui;display:grid;place-items:center;height:95vh"><p>Verificando atualização do jogo...</p></body>'));
   const updated=await refreshProject(project);
   if(!updated&&liveSmoke)throw Error("Local client refresh failed");
   if(!updated&&!smoke)dialog.showMessageBoxSync(window,{type:"warning",message:"Não foi possível atualizar o cliente local.",detail:"Será usada a versão embutida no Jogar.exe.",buttons:["OK"]});
 }
 if(!window)return;
 if(!fs.existsSync(path.join(clientDir,"index.html")))throw Error("Cliente local não foi compilado.");
 // Native Electron file delivery; no HTTP/game server or Chrome installation.
 protocol.registerSource("csa",{routes:[{match:{host:"game"},source:{type:"directory",root:clientDir,index:"index.html"}}]});
 const permitted=configuredNetworkOrigins();
 session.defaultSession.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*","ws://*/*","wss://*/*"]},(details,callback)=>{
   externalRequests.push(details.url);
   callback({cancel:smoke||!permitted.has(new URL(details.url).origin)});
 });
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
   window.once("closed",()=>writeSmoke({ok:result.three==="160"&&externalRequests.length===0&&nativeCloseIntercepted,result:{...result,nativeCloseIntercepted,clientSource},externalRequests}));
   window.close();
 }
}).catch(error=>{
 console.error(error);
 if(smoke)writeSmoke({ok:false,error:error.stack||String(error),externalRequests});else app.exit(1);
});
app.on("window-all-closed",()=>app.quit());
