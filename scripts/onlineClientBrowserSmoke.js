import {chromium} from "playwright";
import assert from "node:assert/strict";
import {createOnlineServer} from "../src/onlineMatchServer.js";
import {createCardClientServer} from "./startCardClient.js";
import {buildCardClient} from "./buildCardClient.js";
const online=createOnlineServer({allowLanGuests:true,authenticate:async()=>null});
await new Promise(r=>online.http.listen(0,"127.0.0.1",r));
process.env.CSA_ONLINE_SERVER_URL="http://127.0.0.1:"+online.http.address().port;
await buildCardClient();
const staticServer=createCardClientServer().listen(0,"127.0.0.1");
await new Promise(r=>staticServer.once("listening",r));
const url="http://127.0.0.1:"+staticServer.address().port+"/";
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const a=await browser.newPage({viewport:{width:1024,height:768}}),b=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[]; let invalidStarter=false;
 for(const page of [a,b]){
   page.on("pageerror",e=>errors.push(e.message));
   await page.goto(url);
   const tile=page.locator(".hub-team-card").first();
   await tile.waitFor({timeout:20000});
   assert.equal(await tile.locator(".card-deck-strip img").count(),15);
   await page.waitForFunction(()=>[...document.querySelectorAll(".card-deck-strip img")].every(i=>i.complete&&i.naturalWidth>0));
   const bounds=await tile.locator(".card-deck-strip").evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
   assert(bounds.scroll<=bounds.width+1,JSON.stringify(bounds));
   await tile.click();
   if(await tile.evaluate(el=>el.classList.contains("is-invalid"))){invalidStarter=true;assert(await page.locator("#hubFindMatchBtn").isDisabled());continue;}
   await page.locator("#hubFindMatchBtn").click();
   await page.waitForURL("**/*online=1*");
 }
 if(invalidStarter){assert.equal(online.rooms.size,0);assert.equal(errors.length,0,JSON.stringify(errors));console.log("PASS illegal starter prevented from entering matchmaking.");}else{
 await b.setViewportSize({width:844,height:390});
 await Promise.all([a,b].map(p=>p.locator('#firstChoiceChips [data-champion-key="ronan"]').waitFor({timeout:20000})));
 await Promise.all([a,b].map(async p=>{await p.locator('#firstChoiceChips [data-champion-key="ronan"]').click();await p.locator(".card-inspect-dialog [data-play]").click();}));
 await Promise.all([a,b].map(p=>p.locator(".card-prepare").first().waitFor({timeout:25000})));
 for(const p of [a,b]){
   const geometry=await p.evaluate(()=>{
     const local=document.querySelector(".arena.arena--mirrored")?".team-2":".team-1";
     const y=s=>document.querySelector(s).getBoundingClientRect().top;
     return {self:y(local),other:y(local===".team-1"?".team-2":".team-1"),actions:y(".arena-controls"),hand:y("#playerLineupBanner"),enemyHand:y("#opponentLineupBanner")};
   });
   assert(geometry.self>geometry.other&&geometry.actions>geometry.self&&geometry.hand>geometry.enemyHand,JSON.stringify(geometry));
 }
 assert.equal(online.rooms.size,1);
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log("PASS: actual static UI on desktop and phone viewport, fifteen deck thumbnails, online matchmaking and starting a human-v-human game.");
 }
}finally{
 await browser.close();await new Promise(r=>staticServer.close(r));await online.close();
}
