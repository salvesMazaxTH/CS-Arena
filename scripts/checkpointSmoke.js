import {makeTestArenaCatalog} from "./testArenaCatalog.js";
import assert from "node:assert/strict";
import { GameMatch } from "../shared/engine/match/GameMatch.js";
import { STAR_CHECKPOINT_TURNS, STAR_CHECKPOINT_EVERY_TURN_START, STAR_SCORE_THRESHOLD, GENERIC_SCORE_HALVING_THRESHOLD, STARS_TO_WIN, isStarCheckpointTurn, nextStarCheckpointTurn, applyGenericScoreHalving } from "../shared/engine/match/matchRules.js";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {TurnResolver} from "../shared/engine/combat/TurnResolver.js";
import voltexz from "../shared/data/champions/voltexz/passive.js";
assert.deepEqual(STAR_CHECKPOINT_TURNS,[4,8,12]);
assert.equal(STAR_CHECKPOINT_EVERY_TURN_START,14);
assert.equal(STAR_SCORE_THRESHOLD,45);
assert.equal(GENERIC_SCORE_HALVING_THRESHOLD,40);
assert.equal(STARS_TO_WIN,3);
for(let t=1;t<=30;t++) assert.equal(isStarCheckpointTurn(t),[4,8,12].includes(t)||t>=14);
assert.deepEqual([1,4,5,8,9,12,13,14,20].map(t=>nextStarCheckpointTurn(t)),[4,4,8,8,12,12,14,14,20]);
const c=new GameMatch().combat;
c.currentTurn=4;c.playerScores=[10,10];assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[]);
c.currentTurn=8;c.playerScores=[11,10];assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[0]);
c.currentTurn=12;c.playerScores=[11,12];assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[1]);
c.currentTurn=13;assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[]);
c.currentTurn=14;assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[1]);
c.currentTurn=19;assert.deepEqual(c.awardTurnEndStars().checkpointSlots,[1]);
assert.equal(c.checkGameEnd({endOfTurn:true}).winnerSlot,1);
const t=new GameMatch().combat;t.currentTurn=3;t.addPointForSlot(0,45);t.addPointForSlot(1,45);
assert.deepEqual(t.awardTurnEndStars().thresholdSlots,[0,1]);assert.deepEqual(t.awardTurnEndStars().thresholdSlots,[]);
assert.equal(applyGenericScoreHalving(39,4),3);assert.equal(applyGenericScoreHalving(40,4),2);
assert(voltexz.description().pt.startsWith("<b>Entra em campo com 1 de Energia.</b>"));
assert(voltexz.description().en.startsWith("<b>Enters the field with 1 Energy.</b>"));
assert(!voltexz.description().pt.includes("Cataclysmic Discharge"));assert.equal(voltexz.onActionResolved,undefined);
console.log("PASS checkpoint rules, ties, milestone, score halving and Voltexz passive.");

// Exercise the actual ultimate resolver: Energy is a threshold, then the
// ultimate burns exactly two Energy itself, without the old passive hook.
for (const starting of [4,5]) {
  const catalog=makeTestArenaCatalog(),deck=cardArenaDecks(catalog)[0];
  const match=new GameMatch({cardBattle:{catalog}}),battle=match.cardBattle;
  battle.setDeck(1,deck.champions,"voltexz");battle.setDeck(2,deck.champions,"ronan");
  const user=battle.summon(1,"voltexz",{opening:true}),enemy=battle.summon(2,"ronan",{opening:true});
  assert.equal(user.runtime.cardEnergy,1);
  match.startCombat();
  const resolver=new TurnResolver(match,{});
  const action={userId:user.id,skillKey:"cataclysmic_discharge",targetIds:{enemy:enemy.id},turn:1,momentumCost:55};
  assert.equal(resolver.executeSkillAction(action,new Map(),resolver.createBaseContext({sourceId:user.id})).reason,"insufficient_energy");
  assert.equal(user.runtime.cardEnergy,1);
  user.runtime.cardEnergy=starting;
  const result=resolver.executeSkillAction(action,new Map(),resolver.createBaseContext({sourceId:user.id}));
  assert.equal(result.executed,true);
  assert.equal(user.runtime.cardEnergy,starting-2);
  assert.match(user.skills.find(x=>x.key==="cataclysmic_discharge").description().pt,/descarta até 2 Energias/);
}
console.log("PASS Voltexz initial Energy, ultimate threshold and exactly two Energy discarded.");
