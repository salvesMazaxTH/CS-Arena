import assert from "node:assert/strict";
import {chromium} from "playwright";
import express from "express";
import path from "node:path";
import {execFileSync} from "node:child_process";
const app=express();
app.get("/",(_q,r)=>r.type("html").send("<html><body style='margin:0;background:#14141c'></body></html>"));
app.use("/js",express.static(path.resolve("public/js")));
app.use("/styles",express.static(path.resolve("public/styles")));
app.use("/vendor",express.static(path.resolve("public/vendor")));
app.get("/baseline/arenaBackdrop.js",(_q,r)=>r.type("js").send(execFileSync("git",["show","3b1613aa:public/js/arena/arenaBackdrop.js"],{encoding:"utf8"}).replace('"./scenes.js"','"/js/arena/scenes.js"').replace('"../animation/core/effectQuality.js"','"/js/animation/core/effectQuality.js"')));
app.get("/baseline/champion.css",(_q,r)=>r.type("css").send(execFileSync("git",["show","3b1613aa:public/styles/champion.css"],{encoding:"utf8"})));
const server=app.listen(0,"127.0.0.1");
await new Promise(r=>server.once("listening",r));
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:960,height:440},deviceScaleFactor:2.75,isMobile:true,hasTouch:true});
 await page.goto("http://127.0.0.1:"+server.address().port+"/");
 const data=await page.evaluate(async()=>{
   const lib=await import("/vendor/three/three.module.js");
   const Native=lib.WebGLRenderer;
   let renderer;
   window.THREE={...lib,WebGLRenderer:class extends Native{constructor(...args){super(...args);renderer=this;}}};
   let clock=1000,next=1,queue=new Map();
   window.requestAnimationFrame=fn=>{const id=next++;queue.set(id,fn);return id};
   window.cancelAnimationFrame=id=>queue.delete(id);
   const step=()=>{clock+=36;let pending=[...queue.values()];queue.clear();for(const fn of pending)fn(clock);};
   const snapshots={};
   const results=[];
   for(const mode of ["baseline","current"]){
     const {createArenaBackdrop}=await import(mode==="baseline"?"/baseline/arenaBackdrop.js":"/js/arena/arenaBackdrop.js");
     const host=document.createElement("div");host.style.cssText="position:absolute;inset:0";
     document.body.append(host);
     const arena=createArenaBackdrop(host);
     clock=1000;queue.clear();assertion(arena.start("2"),"WebGL unsupported");
     const originalRender=renderer.render.bind(renderer);
     let renders=0,latticeEnabled=false;
     renderer.render=(scene,camera)=>{renders++;if(scene.children[0]?.material?.uniforms?.uUseHashLattice?.value)latticeEnabled=true;return originalRender(scene,camera);};
     const gl=renderer.getContext();
     const w=renderer.domElement.width,h=renderer.domElement.height;
     const pixel=new Uint8Array(4);
     const times=[];
     for(let i=0;i<65;i++){
       const t=performance.now();step();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);times.push(performance.now()-t);
       if([1,20,64].includes(i)){
         const raster=new Uint8Array(w*h*4);
         gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raster);
         if(mode==="baseline")snapshots[i]=raster;else{
           let err=0,max=0,big=0;
           for(let k=0;k<raster.length;k++){let delta=Math.abs(raster[k]-snapshots[i][k]);err+=delta;max=Math.max(max,delta);if(delta>3)big++}
           results.push({frame:i,mean:err/raster.length,max,above3:big/raster.length});
         }
       }
     }
     results.push({mode,renders,latticeEnabled,median:times.slice(5).sort((a,b)=>a-b)[Math.floor((times.length-5)/2)],width:w,height:h,visible:pixel.some(x=>x!==0)});
     arena.stop();assertion(queue.size===0,"RAF remains after stop");
     if(mode==="current")assertion(host.querySelector("canvas").style.display==="none","Idle canvas not hidden");
     arena.dispose();host.remove();
   }
   return results;
   function assertion(ok,msg){if(!ok)throw Error(msg);}
 });
 console.log(JSON.stringify(data,null,2));
 const diffs=data.filter(x=>x.frame!==undefined);
 assert(diffs.every(x=>x.mean<0.15&&x.above3<0.01),"Raster changed");
 assert(data.find(x=>x.mode==="current").latticeEnabled,"LUT disabled");
 const screenshotData=[];
 for(const mode of ["baseline","current"]){
   await page.setContent("<style>body{margin:0;background:#14141c}.portrait{width:200px;height:250px;--ink-1:#1b2130;--edge:#4e8ac8}.portrait img{display:block;background:linear-gradient(30deg,#141824,#345575)}</style><link rel='stylesheet' href='/"+(mode==="baseline"?"baseline":"styles")+"/champion.css'><div class='portrait'><img alt=''>"+(mode==="current"?"<span class='portrait-sweep-ring'></span>":"")+"</div>");
   await page.evaluate(()=>Promise.all([...document.querySelectorAll("link")].map(link=>link.sheet?Promise.resolve():new Promise(r=>link.onload=r))));
   const anim=await page.evaluate(()=>{const a=document.getAnimations().find(x=>x.animationName==="portrait-sweep");a.pause();a.currentTime=1700;return a.effect.getKeyframes();});
   const b=await page.locator(".portrait").screenshot({animations:"allow"});
   screenshotData.push(b.toString("base64"));console.log(mode,anim);
 }
 const rings=await page.evaluate(async data=>{
   const pixels=[];
   for(const b of data){const img=new Image();img.src="data:image/png;base64,"+b;await img.decode();const c=document.createElement("canvas");c.width=img.width;c.height=img.height;const ctx=c.getContext("2d");ctx.drawImage(img,0,0);pixels.push(ctx.getImageData(0,0,c.width,c.height).data);}
   let err=0,max=0,big=0;
   for(let k=0;k<pixels[0].length;k++){const d=Math.abs(pixels[0][k]-pixels[1][k]);err+=d;max=Math.max(max,d);if(d>5)big++;}
   return {mean:err/pixels[0].length,max,above5:big/pixels[0].length};
 },screenshotData);
 console.log("PORTRAIT",rings);assert(rings.mean<0.6&&rings.above5<0.03,"Ring changed");
 console.log("PASS backdrop raster equivalence, lifecycle, idle compositor sweep");
}finally{await browser.close();await new Promise(r=>server.close(r));}
