import assert from "node:assert/strict";
import {makeCardArenaCatalog} from "../shared/data/cardArenaCatalog.js";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {TurnResolver} from "../shared/engine/combat/TurnResolver.js";
import {purgeExpiredStatModifiers} from "../shared/core/championCombat.js";

const catalog=makeCardArenaCatalog();
const key="verdict_of_the_silent_edge";
const skill=catalog.vael.skills.find(s=>s.key===key);
assert.equal(skill.energyCost,3);
assert.equal(skill.bf,145);
assert.equal(skill.killScoreBonus,2);
assert.match(skill.mechanicsDescription().pt,/25 pontos percentuais de Crítico/);
assert.match(skill.mechanicsDescription().en,/25 percentage points of Critical/);

function fresh({critical=25,enemyHP=1000,enemyEvasion=0,attack=330,blind=false,energy=3}={}) {
 const match=new GameMatch({cardBattle:{catalog}});
 const user=match.combat.spawnChampion({championKey:"vael",team:1,spawnProtection:false});
 const enemy=match.combat.spawnChampion({championKey:"ronan",team:2,spawnProtection:false});
 match.startCombat();
 const r=new TurnResolver(match,{});
 const ctx=r.createBaseContext({sourceId:user.id});
 user.modifyStat({statName:"Critical",amount:critical-user.Critical,isPermanent:true,context:ctx,statModifierSrc:user});
 user.Attack=attack;enemy.HP=enemyHP;enemy.Evasion=enemyEvasion;
 user.runtime.cardEnergy=energy;
 if(blind) user.applyStatusEffect("blind",1,ctx,{sourceId:enemy.id});
 return {user,enemy,ctx,run(roll=.99){
  const random=Math.random; Math.random=()=>roll;
  try {
   return r.executeSkillAction({userId:user.id,skillKey:key,targetIds:{enemy:enemy.id},turn:match.combat.currentTurn,momentumCost:0},new Map(),ctx);
  } finally{Math.random=random;}
 }};
}
for(const {critical,expected} of [{critical:60,expected:35},{critical:10,expected:0},{critical:0,expected:0}]){
 const {user,enemy,run}=fresh({critical});
 const result=run();
 assert(result.executed);
 assert(enemy.HP<1000&&enemy.HP>0);
 assert.equal(user.Critical,expected);
 assert.equal(user.runtime.cardEnergy,3);
 assert(!result.results.some(r=>r.reason===key&&r.type==="score"));
 if(critical>0){
  const last=user.statModifiers.filter(m=>m.statName==="Critical").at(-1);
  assert(last.isPermanent);
  assert.equal(last.amount,-Math.min(25,critical));
 }
 if(critical>0) assert(result.context.visual.globalDialogs.some(e=>e.targetId===user.id&&e.endOfAction&&e.message.pt.includes(`${Math.min(25,critical)} pontos percentuais`)));
}
{
 const {user,enemy,run}=fresh({critical:60,enemyHP:1});
 const result=run();
 assert(result.executed);
 assert(enemy.HP<=0);
 assert.equal(user.Critical,35);
 assert(result.results.some(r=>r.type==="score"&&r.reason===key&&r.amount===2));
}
{
 const {user,enemy,run}=fresh({critical:60});const result=run(0);
 assert(result.executed);
 assert(enemy.HP<1000&&enemy.HP>0);
 assert.equal(user.Critical,50); // +15 for crit before -25
}
{
 const {user,enemy,run}=fresh({critical:60,enemyEvasion:80});
 const result=run(0);
 assert(result.executed);
 assert.equal(enemy.HP,1000);
 assert.equal(user.Critical,35);
}
{
 const {user,enemy,run}=fresh({critical:60,blind:true});
 const result=run(0);
 assert(result.executed);
 assert.equal(enemy.HP,1000);
 assert(result.results.some(r=>r.blindMissed));
 assert.equal(user.Critical,35);
}
{
 const {user,ctx,run}=fresh({critical:10});
 assert(run().executed);
 user.modifyStat({statName:"Critical",amount:15,context:ctx,duration:1});
 assert.equal(user.Critical,15);
 purgeExpiredStatModifiers(user,ctx.currentTurn+1);
 assert.equal(user.Critical,0);
}
{
 const {user,run}=fresh({critical:60,energy:2});
 assert.equal(run().reason,"insufficient_energy");
 assert.equal(user.Critical,60);
}
console.log("PASS Vael ultimate -25pp permanent, floor, kill bonus, nonkill, crit ordering, evasion, blind and energy guard");
