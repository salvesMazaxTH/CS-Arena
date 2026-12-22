
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root=fileURLToPath(new URL("../",import.meta.url));
const modules=path.join(root,"node_modules");
const vendor=path.join(root,"public","vendor");
const exists=async p=>fs.access(p).then(()=>true,()=>false);
const copy=async(src,dst)=>{
  await fs.mkdir(path.dirname(dst),{recursive:true});
  await fs.copyFile(src,dst);
};
const copyPackage=async(pkg,rel,dest=rel)=>copy(path.join(modules,pkg,rel),path.join(vendor,dest));
const license=async(pkg,dst)=>{
  for(const filename of ["LICENSE","LICENSE.md","LICENSE.txt","COPYING"]){
    const from=path.join(modules,pkg,filename);
    if(await exists(from)){await copy(from,path.join(vendor,"licenses",dst));return;}
  }
  throw new Error("License not found for "+pkg);
};
async function walk(dir){
 const result=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  if(entry.name==="vendor"||entry.name==="node_modules")continue;
  const file=path.join(dir,entry.name);
  if(entry.isDirectory())result.push(...await walk(file));else result.push(file);
 }
 return result;
}
async function copyThreeAddons(){
 const src=path.join(modules,"three","examples","jsm");
 const dst=path.join(vendor,"three","addons");
 const seen=new Set();
 async function visit(rel){
   const from=path.resolve(src,rel);
   if(!from.startsWith(src+path.sep))throw new Error("Unexpected Three.js addon path: "+rel);
   if(seen.has(from))return;
   seen.add(from);
   const code=await fs.readFile(from,"utf8");
   await copy(from,path.join(dst,path.relative(src,from)));
   // Relative imports and re-exports of the installed official addon modules.
   for(const match of code.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"](\.{1,2}\/[^'"]+\.js)['"]/g)){
     const ref=path.relative(src,path.resolve(path.dirname(from),match[1]));
     await visit(ref);
   }
 }
 const needed=new Set();
 for(const file of [...await walk(path.join(root,"public","js")),...await walk(path.join(root,"shared"))]){
   if(!file.endsWith(".js"))continue;
   const code=await fs.readFile(file,"utf8");
   for(const match of code.matchAll(/['"]three\/addons\/([^'"]+\.js)['"]/g))needed.add(match[1]);
 }
 for(const rel of [...needed].sort())await visit(rel);
 return seen.size;
}

export async function prepareClientVendor(){
 await fs.mkdir(vendor,{recursive:true});
 await copyPackage("three","build/three.min.js","three/three.min.js");
 await copyPackage("three","build/three.module.min.js","three/three.module.js");
 const addonCount=await copyThreeAddons();
 await copyPackage("boxicons","css/boxicons.min.css","boxicons/css/boxicons.min.css");
 await fs.cp(path.join(modules,"boxicons","fonts"),path.join(vendor,"boxicons","fonts"),{recursive:true});
 const fontsDir=path.join(vendor,"fonts");
 await fs.mkdir(fontsDir,{recursive:true});
 const rules=[];
 for(const weight of [500,600,700]){
  const file="chakra-petch-latin-"+weight+"-normal.woff2";
  await copyPackage("@fontsource/chakra-petch","files/"+file,"fonts/"+file);
  rules.push("@font-face{font-family:'Chakra Petch';font-style:normal;font-weight:"+weight+";font-display:swap;src:url('./"+file+"') format('woff2');}");
 }
 for(const style of ["normal","italic"]){
   const cssFile=style==="normal"?"wght.css":"wght-italic.css";
   let css=await fs.readFile(path.join(modules,"@fontsource-variable/montserrat",cssFile),"utf8");
   // Keep the original CSS family name used by COHA. Include all original subsets.
   css=css.replaceAll("Montserrat Variable","Montserrat").replaceAll("./files/","./");
   for(const match of css.matchAll(/url\(\.\/([^)]*\.woff2)\)/g))
     await copyPackage("@fontsource-variable/montserrat","files/"+match[1],"fonts/"+match[1]);
   rules.push(css);
 }
 await fs.writeFile(path.join(fontsDir,"fonts.css"),rules.join("\n"),"utf8");
 // Supabase is online-only at runtime, but the library is bundled so it never
 // needs esm.sh or any CDN when the player chooses online services.
 await build({
   stdin:{contents:"export * from '@supabase/supabase-js';",resolveDir:root,sourcefile:"supabase-entry.js"},
   bundle:true,platform:"browser",format:"esm",target:["es2022"],minify:true,
   legalComments:"eof",outfile:path.join(vendor,"supabase","supabase.js"),
 });
 await copyPackage("socket.io","client-dist/socket.io.min.js","socketio/socket.io.min.js");
 await copyPackage("socket.io","client-dist/socket.io.min.js.map","socketio/socket.io.min.js.map");
 for(const [pkg,name] of [
   ["three","three.txt"],["boxicons","boxicons.txt"],["@fontsource/chakra-petch","chakra-petch.txt"],
   ["@fontsource-variable/montserrat","montserrat.txt"],["@supabase/supabase-js","supabase.txt"],
   ["socket.io","socket.io.txt"]
 ])await license(pkg,name);
 const versions={};
 for(const name of ["three","boxicons","@fontsource/chakra-petch","@fontsource-variable/montserrat","@supabase/supabase-js","socket.io","esbuild"]){
   versions[name]=JSON.parse(await fs.readFile(path.join(modules,name,"package.json"),"utf8")).version;
 }
 await fs.writeFile(path.join(vendor,"manifest.json"),JSON.stringify({versions,threeAddons:addonCount},null,2)+"\n","utf8");
 return {versions,addonCount};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 console.log("Local vendor ready:",await prepareClientVendor());
}
