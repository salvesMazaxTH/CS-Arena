import assert from "node:assert/strict";
import {io as client} from "socket.io-client";
import {createOnlineServer} from "../src/onlineMatchServer.js";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {cardCopyCount,cardCopyLimit,canDiscardCardForTactic,canPlayCardFromView,hasLegalCardPlanningOption,validateCardDeck,openingDeck} from "../shared/engine/match/CardBattleState.js";
const catalog=makeCardArenaCatalog(),starter=cardArenaDecks(catalog)[0];
const conv="conversao_de_reserva",fire="emblem_fire_lord",inferno="emblem_rising_inferno";
const ids=[conv,conv,fire,fire,inferno,inferno,...starter.champions.filter(id=>![conv,fire,inferno,"kai","ralia","vael"].includes(id))];
const legal={...starter,champions:ids};
assert.equal(ids.length,15);
assert(validateCardDeck(ids,catalog,legal.leaderId,legal.domains).ok);
for(const id of [conv,fire,inferno]){
 assert.equal(cardCopyLimit(catalog[id]),2);
 assert(!validateCardDeck([...ids.slice(0,-1),id],catalog,legal.leaderId,legal.domains).ok);
}
for(const id of ["ronan","guerreiro_igneo"]){
 assert.equal(cardCopyLimit(catalog[id]),1);
 assert(!validateCardDeck([...ids.slice(0,-1),id],catalog,legal.leaderId,legal.domains).ok);
}
let seed=17;const rng=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
for(let i=0;i<300;i++){
 const {hand,deck}=openingDeck(ids,catalog,legal.leaderId,rng,legal.domains);
 assert.equal(hand.length,3);assert.equal(deck.length,12);
 assert(hand.includes(legal.leaderId));
 assert.deepEqual([...hand,...deck].sort(),[...ids].sort());
}
const match=new GameMatch({cardBattle:{catalog,rng:()=>.999999}}),b=match.cardBattle;
b.setDeck(1,ids,legal.leaderId,legal.domains);b.setDeck(2,ids,legal.leaderId,legal.domains);
const self=b.summon(1,legal.leaderId,{opening:true});b.summon(2,legal.leaderId,{opening:true});match.startCombat();
assert.equal(cardCopyCount(b.seat(1).hand,conv),2);
const seat=b.seat(1);
seat.hand=[conv,conv];assert(canPlayCardFromView(b.view(1),1,conv,catalog));
assert(hasLegalCardPlanningOption(b.view(1),1,catalog));
assert(canDiscardCardForTactic(seat.hand,conv,conv));
b.playConversion(1,conv,conv,self.id);
assert.deepEqual(seat.hand,[]);assert.deepEqual(seat.discard,[conv,conv]);assert.equal(self.runtime.cardEnergy,1);
assert.equal(b.momentum[0],10);
seat.hand=[conv];assert.throws(()=>b.playConversion(1,conv,conv,self.id));assert.deepEqual(seat.hand,[conv]);assert.equal(b.momentum[0],10);
seat.hand=[conv,fire,fire];b.playConversion(1,conv,fire,self.id);assert.deepEqual(seat.hand,[fire]);
seat.hand=[conv,conv,fire];b.playConversion(1,conv,fire,self.id);assert.deepEqual(seat.hand,[conv]);assert.equal(b.momentum[0],0);
b.momentum[0]=60;seat.hand=[fire,fire,inferno];
const countAll=()=>[...seat.hand,...seat.discard,...(seat.activeEmblem?[seat.activeEmblem]:[])].sort();
const beforeEmblems=countAll();
b.playEmblem(1,fire);assert.deepEqual(seat.hand,[fire,inferno]);assert.equal(seat.activeEmblem,fire);
assert(!canPlayCardFromView(b.view(1),1,fire,catalog));
assert.throws(()=>b.playEmblem(1,fire),/já está ativo/);
assert.deepEqual(seat.hand,[fire,inferno]);assert.equal(b.momentum[0],40);
b.playEmblem(1,inferno);assert.deepEqual(seat.hand,[fire,fire]);assert.equal(seat.activeEmblem,inferno);assert.equal(b.momentum[0],20);
assert(canPlayCardFromView(b.view(1),1,fire,catalog));
b.playEmblem(1,fire);assert.deepEqual(seat.hand,[fire,inferno]);assert.equal(seat.activeEmblem,fire);
assert.equal(b.momentum[0],0);assert.deepEqual(countAll(),beforeEmblems);

const server=createOnlineServer({allowLanGuests:true,authenticate:async()=>null,cardCatalog:catalog});
await new Promise(r=>server.http.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.http.address().port;
const sockets=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){for(let start=Date.now();Date.now()-start<12000;){const v=fn();if(v)return v;await sleep(15);}throw Error("Timeout: "+label);}
function connect(){const events=[];const socket=client(url,{autoConnect:false,reconnection:false,forceNew:true});socket.onAny((name,...args)=>events.push({name,args}));socket.connect();sockets.push(socket);return {socket,last:name=>events.findLast(e=>e.name===name)?.args[0]};}
const random=Math.random;Math.random=()=>.999999;
try {
 const a=connect(),op=connect();await until(()=>a.last("matchmakingReady")&&op.last("matchmakingReady"),"lobby");
 a.socket.emit("readyWithTeam",{...legal,champions:[...ids.slice(0,-1),conv]});await until(()=>a.last("readyWithTeamRejected"),"3rd copy rejection");
 a.socket.emit("readyWithTeam",legal);op.socket.emit("readyWithTeam",legal);
 await until(()=>a.last("requestFirstChampionSelection")&&op.last("requestFirstChampionSelection"),"start");
 a.socket.emit("chooseFirstChampion",{championKey:legal.leaderId});op.socket.emit("chooseFirstChampion",{championKey:legal.leaderId});
 await until(()=>a.last("gameStateUpdate")?.cardBattle.turn===1,"turn");
 let view=a.last("gameStateUpdate").cardBattle,team=a.last("playerAssigned").team;
 let own=view.teams[team-1],enemy=view.teams[2-team];assert.equal(cardCopyCount(own.hand,conv),2);assert(!("hand" in enemy));
 a.socket.emit("playCardTactic",{cardId:conv,discardId:conv,targetId:own.field[0].id});
 view=await until(()=>{const v=a.last("gameStateUpdate").cardBattle;return v.momentum[team-1]===10?v:null;},"same-id conversion");
 assert.equal(cardCopyCount(view.teams[team-1].hand,conv),0);
 assert.equal(view.teams[team-1].field[0].energy,1);
 assert.equal(view.teams[team-1].handCount,1);
 console.log("PASS validation, 300 multiset shuffles, exact copy consumption, Emblem alternation returns old copy and blocks identical activation and real Socket.IO two-copy private hand + same-ID discard");
}finally{Math.random=random;for(const s of sockets)s.disconnect();await server.close();}
