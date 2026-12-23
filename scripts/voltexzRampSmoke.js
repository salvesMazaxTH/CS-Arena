import assert from "node:assert/strict";
import { makeCardArenaCatalog, cardArenaDecks } from "../shared/data/cardArenaCatalog.js";
import { GameMatch } from "../shared/engine/match/GameMatch.js";
import { TurnResolver } from "../shared/engine/combat/TurnResolver.js";

const catalog = makeCardArenaCatalog();
const deck = cardArenaDecks(catalog)[0].champions;
function fresh() {
  const match = new GameMatch({cardBattle:{catalog}});
  const b = match.cardBattle;
  b.setDeck(1,deck,"voltexz");b.setDeck(2,deck,"ronan");
  const user = b.summon(1,"voltexz",{opening:true});
  const enemy = b.summon(2,"ronan",{opening:true});
  match.startCombat();
  const r = new TurnResolver(match,{});
  assert.equal(user.runtime.cardEnergy,1,"entry Energy");
  user.runtime.cardEnergy=2;
  enemy.Evasion=0;
  const ctx = () => r.createBaseContext({sourceId:user.id});
  const staticShock = () => {
    const result=r.executeSkillAction({userId:user.id,skillKey:"static_shock",targetIds:{enemy:enemy.id},turn:1,momentumCost:0},new Map(),ctx());
    assert(result.executed);
    return result;
  };
  return {match,b,user,enemy,r,ctx,staticShock};
}
const originalRandom=Math.random;
try {
  Math.random=()=>0.99;
  {
    const {b,user,enemy,staticShock}=fresh();
    const momentum=b.momentum[0],hp=user.HP;
    staticShock();
    assert.equal(user.runtime.cardEnergy,2,"first unmarked hit does not ramp");
    assert(enemy.hasStatusEffect("conductor"));
    assert(enemy.hasStatusEffect("paralyzed"));
    assert(user.HP<hp,"recoil remains");
    staticShock();
    assert.equal(user.runtime.cardEnergy,3,"marked hit ramps exactly one");
    assert(!enemy.hasStatusEffect("conductor"),"mark is consumed, not reapplied");
    assert.equal(b.momentum[0],momentum,"no Momentum spent");
    staticShock();
    assert.equal(user.runtime.cardEnergy,3,"unmarked hit cannot keep ramping");
    assert(enemy.hasStatusEffect("conductor"));
  }
  {
    const {user,enemy,ctx,staticShock}=fresh();
    enemy.applyStatusEffect("conductor",2,ctx());
    enemy.Evasion=100;
    Math.random=()=>0;
    const hp=user.HP;
    staticShock();
    assert.equal(user.runtime.cardEnergy,2,"evaded hit cannot ramp");
    assert(enemy.hasStatusEffect("conductor"),"evaded hit preserves existing mark");
    assert(user.HP<hp,"miss still recoils");
    Math.random=()=>0.99;
  }
  {
    const {user,enemy,ctx,r,staticShock}=fresh();
    enemy.applyStatusEffect("conductor",2,ctx());
    assert(r.executeSkillAction({userId:enemy.id,skillKey:"total_block",targetIds:{self:enemy.id},turn:1,momentumCost:0},new Map(),ctx()).executed);
    staticShock();
    assert.equal(user.runtime.cardEnergy,2,"blocked hit cannot ramp");
    assert(enemy.hasStatusEffect("conductor"));
  }
  {
    const {user,enemy,ctx}=fresh();
    user.skills.find(s=>s.key==="twin_lightnings").resolve({user,targets:[enemy,enemy],context:ctx()});
    assert(!enemy.hasStatusEffect("conductor"),"two hits against the same target mark then consume");
    assert.equal(user.runtime.cardEnergy,2,"only Static Shock ramps");
  }
  {
    const {user,enemy,ctx,r}=fresh();
    user.runtime.cardEnergy=4;
    const result=r.executeSkillAction({userId:user.id,skillKey:"cataclysmic_discharge",targetIds:{enemy:enemy.id},turn:1,momentumCost:0},new Map(),ctx());
    assert(result.executed);
    assert.equal(user.runtime.cardEnergy,2,"ultimate still discards two Energy");
  }
} finally { Math.random=originalRandom; }
console.log("PASS Voltexz: entry, unmarked/marked/repeated hit, miss, block, twin, recoil and ultimate discard.");
