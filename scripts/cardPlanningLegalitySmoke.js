import assert from "node:assert/strict";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {canPrepareCardEnergyFromView,canPlayCardFromView,hasLegalCardPlanningOption} from "../shared/engine/match/CardBattleState.js";
const catalog=makeCardArenaCatalog(),deck=cardArenaDecks(catalog)[0];
const match=new GameMatch({cardBattle:{catalog}}), b=match.cardBattle;
b.setDeck(1,deck.champions,"ronan",deck.domains);b.setDeck(2,deck.champions,"ronan",deck.domains);
const opening=b.view(1);
assert(canPlayCardFromView(opening,1,"ronan",catalog,{opening:true}));
assert(!hasLegalCardPlanningOption(opening,1,catalog));
const leader=b.summon(1,"ronan",{opening:true});b.summon(2,"ronan",{opening:true});
match.startCombat();
const seat=b.seat(1),view=()=>b.view(1);
const playable=id=>canPlayCardFromView(view(),1,id,catalog);
const remaining=()=>hasLegalCardPlanningOption(view(),1,catalog);
const prep=id=>canPrepareCardEnergyFromView(view(),1,id);
seat.hand=[];b.momentum[0]=15;
assert(prep(leader.id)&&remaining());
b.attachEnergy(1,leader.id);
assert(!prep(leader.id)&&!remaining());
seat.hand=["guerreiro_igneo"];
assert(playable("guerreiro_igneo")&&remaining()); // free first supporter
const newbie=b.summon(1,"guerreiro_igneo");assert(newbie.runtime.takingTheField===true);
assert(!remaining());
b.momentum[0]=15;
assert(prep(newbie.id)&&remaining()); // even though cannot act
b.attachEnergy(1,newbie.id);
assert(!remaining());
seat.hand=["conversao_de_reserva"];b.momentum[0]=5;
assert(!playable("conversao_de_reserva")&&!remaining()); // discard absent
seat.hand.push("formiga_orbital");
assert(playable("conversao_de_reserva")&&remaining());
assert(!playable("formiga_orbital")); // discount already spent
b.playConversion(1,"conversao_de_reserva","formiga_orbital",newbie.id);
assert(!remaining());
seat.hand=["kai","vael","guerreiro_igneo"];b.momentum[0]=60;
assert(playable("kai"));b.summon(1,"kai");assert(playable("vael"));b.summon(1,"vael");
assert(!playable("guerreiro_igneo")); // full field
b.momentum[0]=0;assert(!remaining());
seat.hand=["emblem_fire_lord"];b.momentum[0]=20;
assert(playable("emblem_fire_lord")&&remaining()); // full field does not block emblems
b.playEmblem(1,"emblem_fire_lord");assert(!remaining());
const sample=view();
sample.teams[0].field=[];sample.teams[0].hand=["conversao_de_reserva","emblem_rising_inferno"];sample.momentum[0]=5;
assert(!canPlayCardFromView(sample,1,"conversao_de_reserva",catalog)); // no target
assert(!hasLegalCardPlanningOption(sample,1,catalog));
sample.teams[0].hand=["guerreiro_igneo"];sample.teams[0].summonDiscountAvailable=true;sample.momentum[0]=0;
assert(hasLegalCardPlanningOption(sample,1,catalog)); // empty field and free summon
assert(!hasLegalCardPlanningOption(b.view(2),1,catalog)); // no information leak from private hand
console.log("PASS real CardBattleState planning legality: preparation, protected newcomer, discounted free summon, field cap, conversion target/discard, emblem and private view");
