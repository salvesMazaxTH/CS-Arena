import assert from "node:assert/strict";
import { createMatchStatsPanel } from "../public/js/ui/matchStats.js";
const categories = [
 ["Damage","damage"],["HealingReceived","healingReceived"],["HealingDone","healingDone"],
 ["RawTaken","rawTaken"],["DamageMitigated","damageMitigated"],["Points","points"],
];
const nodes=new Map(categories.map(([id])=>[`matchStats${id}Body`,{innerHTML:""}]));
nodes.set("matchStatsPanel",{dataset:{},classList:{add(){},remove(){}},querySelectorAll:()=>[]});
globalThis.document={getElementById:id=>nodes.get(id)};globalThis.window={playerTeam:1};
const panel=createMatchStatsPanel(),roster=Array.from({length:37},(_,i)=>({id:`c${i}`,name:`Combatant ${i}`,portrait:"",team:i%2+1,matchStats:Object.fromEntries(categories.map(([,key],k)=>[key,(i*(k+1)+k*7)%37]))}));
const assertRankings=(input)=>{
 panel.show(input);
 for(const [id,key] of categories){
  const html=nodes.get(`matchStats${id}Body`).innerHTML;
  const expected=[...input].sort((a,b)=>b.matchStats[key]-a.matchStats[key]).slice(0,20);
  assert.equal([...html.matchAll(/<tr>/g)].length,expected.length||1);
  const names=[...html.matchAll(/title="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(names,expected.map(x=>x.name));
 }
};
assertRankings(roster);assertRankings(roster.slice(0,7));assertRankings([]);
assert.equal(roster.length,37,"render must not truncate source data");
console.log("PASS all six post-match rankings show top 20 individually, smaller and empty lists unaffected.");
