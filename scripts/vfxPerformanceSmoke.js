import assert from "node:assert/strict";
import {chromium} from "playwright";
import express from "express";
import path from "node:path";
import {execFileSync} from "node:child_process";
const files=["fireStanceCanvas","moltedCanvas","crimsonFrenzyCanvas","deathsEmbraceMarkCanvas","deathsInevitabilityCanvas","shadowstormMarkCanvas"];
const app=express();
app.get("/",(_q,r)=>r.type("html").send("<html><body></body></html>"));
app.use("/shared",express.static(path.resolve("shared")));
app.use("/js",express.static(path.resolve("public/js")));
app.use("/assets",express.static(path.resolve("public/assets")));
// Optional old-source comparison while developing; fixed commit is the previous build.
if(process.argv.includes("--compare")) {
  for(const file of files) app.get("/baseline/"+file+".js",(_q,r)=>r.type("js").send(execFileSync("git",["show","f9da065e:shared/vfx/"+file+".js"],{encoding:"utf8"})));
}
const server=app.listen(0,"127.0.0.1");
await new Promise(r=>server.once("listening",r));
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:960,height:440},deviceScaleFactor:2.75,isMobile:true,hasTouch:true});
 await page.goto("http://127.0.0.1:"+server.address().port+"/");
 const metrics=await page.evaluate(async ({files,compare})=>{
   let seed=1;
   Math.random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
   let clock=1000; Object.defineProperty(performance,"now",{value:()=>clock});
   let queue=new Map(),next=1;
   window.requestAnimationFrame=fn=>{const id=next++;queue.set(id,fn);return id};
   window.cancelAnimationFrame=id=>queue.delete(id);
   function step(){clock+=1000/60;const pending=[...queue.values()];queue.clear();for(const fn of pending)fn(clock);}
   const ctxProto=CanvasRenderingContext2D.prototype,grad=ctxProto.createRadialGradient;
   let grads=0,reallocations=0;
   ctxProto.createRadialGradient=function(...a){grads++;return grad.apply(this,a);};
   for (const key of ["width","height"]){
     const descriptor=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,key);
     Object.defineProperty(HTMLCanvasElement.prototype,key,{...descriptor,set(value){reallocations++;descriptor.set.call(this,value);}});
   }
   const all=[];
   for(const file of files){
     let pixels, oldPixels;
     for(const mode of compare?["baseline","current"]:["current"]){
       seed=41;queue.clear();clock=1000;grads=reallocations=0;
       const host=document.createElement("div");host.style.cssText="position:relative;width:200px;height:250px";
       const canvas=document.createElement("canvas");canvas.style.cssText="position:absolute;width:100%;height:100%";
       host.appendChild(canvas);document.body.appendChild(host);
       const module=await import((mode==="baseline"?"/baseline/":"/shared/vfx/")+file+".js");
       const controller=Object.values(module).find(f=>typeof f==="function")(canvas,{mode:"fireStanceActive"});
       const initial={grads,reallocations};grads=reallocations=0;
       for(let i=0;i<60;i++)step();
       pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
       const row={file,mode,initial,grads,reallocations,visible:pixels.some(x=>x!==0)};
       if(mode==="baseline")oldPixels=pixels;
       else if(compare){
         let err=0,max=0;
         for(let i=0;i<pixels.length;i++){const delta=Math.abs(pixels[i]-oldPixels[i]);err+=delta;max=Math.max(max,delta);}
         row.meanDelta=err/pixels.length;row.maxDelta=max;
       }
       // The current renderer should resize when the layout legitimately changes.
       if(mode==="current" && file!=="fireStanceCanvas"){
         host.style.width="220px";step();row.resizesWhenChanged=canvas.width===220;
       }
       controller.stop();queue.clear();host.remove();
       all.push(row);
     }
   }
   const {EffectCanvasBatch}=await import("/js/animation/core/effectCanvasBatch.js");
   reallocations=0;const batch=new EffectCanvasBatch();
   const points=[{x:150,y:100}];
   const a=batch.run(points,100,()=>({step:()=>false}));
   const allocationsFirst=reallocations;
   const b=batch.run(points,60,()=>({step:()=>false}));
   const allocationsSame=reallocations;
   step();await Promise.all([a,b]);
   const c=batch.run(points,100,()=>({step:()=>false}));
   const remounted=batch.canvas.isConnected;
   step();await c;
   return {layers:all,batch:{allocationsFirst,allocationsSame,remounted,empty:batch.canvas===null}};
 },{files,compare:process.argv.includes("--compare")});
 console.log(JSON.stringify(metrics,null,2));
 for(const row of metrics.layers.filter(row=>row.mode==="current")){
   assert.equal(row.reallocations,0,row.file);
   if(row.file==="fireStanceCanvas")assert.equal(row.grads,60,"Only the moving flame's own gradient remains");
   else assert(row.resizesWhenChanged,row.file);
   assert(row.visible,row.file);
   if(row.meanDelta!==undefined)assert(row.meanDelta<3,row.file+" raster deviation");
 }
 assert.equal(metrics.batch.allocationsSame,metrics.batch.allocationsFirst);
 assert(metrics.batch.remounted&&metrics.batch.empty);
 console.log("PASS VFX no redundant canvas reallocations, cached particles and reusable batch");
}finally{await browser.close();await new Promise(r=>server.close(r));}
