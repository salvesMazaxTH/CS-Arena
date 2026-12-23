import assert from "node:assert/strict";
import {mkdtemp,writeFile,stat} from "node:fs/promises";
import os from "node:os";import path from "node:path";import {createHash} from "node:crypto";
import {createUpdateServer} from "./serveAndroidApk.js";
import express from "express";import {chromium} from "playwright";
const dir=await mkdtemp(path.join(os.tmpdir(),"arcanexo-update-test-"));
const apk=Buffer.from("mock APK payload");const name="Arcanexo-0.1.2.apk";
await writeFile(path.join(dir,name),apk);const st=await stat(path.join(dir,name));
const meta={package:"com.csa.rpg.cartas",version:"0.1.2",version_code:3,file:name,bytes:st.size,mtime_ms:st.mtimeMs,sha256:createHash("sha256").update(apk).digest("hex")};
await writeFile(path.join(dir,"arcanexo-update.json"),JSON.stringify(meta));
await writeFile(path.join(dir,"Arcanexo-0.1.1.apk"),"previous");
const server=createUpdateServer({directory:dir}).listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const url="http://127.0.0.1:"+server.address().port;
let response=await fetch(url+"/update.json");assert.equal(response.status,200);
const json=await response.json();assert.equal(json.version_code,3);assert(!("file" in json));
response=await fetch(url+"/latest.apk");assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),apk);
assert.equal((await fetch(url+"/Arcanexo-0.1.1.apk")).status,200);
assert.equal((await fetch(url+"/../../package.json")).status,404);
await writeFile(path.join(dir,name),"tampered");
assert.equal((await fetch(url+"/update.json")).status,503);
assert.equal((await fetch(url+"/latest.apk")).status,503);
await new Promise(r=>server.close(r));
const web=express();
web.get("/",(_q,r)=>r.type("html").send(`<!doctype html><section class="settings-card"></section><script>
window.calls=[];window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"android",Plugins:{ArcanexoUpdater:{
check:async()=>{window.calls.push("check");return {available:true,version:"0.1.2",bytes:1000000}},
download:async()=>{window.calls.push("download");return {ready:true}},install:async()=>{window.calls.push("install");return {permissionRequired:true}},
openInstallSettings:async()=>{window.calls.push("settings")}
}}}</script><script type="module" src="/androidUpdater.js"></script>`));
web.get("/androidUpdater.js",(_q,r)=>r.sendFile(path.resolve("public/js/androidUpdater.js")));
const http=web.listen(0,"127.0.0.1");await new Promise(r=>http.once("listening",r));
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const page=await browser.newPage();await page.goto("http://127.0.0.1:"+http.address().port);
 await page.locator(".update-check").waitFor();assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 await page.locator(".update-check").click();assert.deepEqual(await page.evaluate(()=>window.calls),["check"]);
 page.once("dialog",d=>d.dismiss());await page.locator(".update-next").click();assert.deepEqual(await page.evaluate(()=>window.calls),["check"]);
 page.once("dialog",d=>d.accept());await page.locator(".update-next").click();await page.getByText("Instalar atualização").waitFor();
 page.once("dialog",d=>d.accept());await page.locator(".update-next").click();
 await page.waitForFunction(()=>window.calls.includes("settings"));
 assert.deepEqual(await page.evaluate(()=>window.calls),["check","download","install","settings"]);
 console.log("PASS updater server: manifest, prior link, traversal rejected, tamper detection; UI: explicit download and permission consent.");
}finally{await browser.close();await new Promise(r=>http.close(r));}
