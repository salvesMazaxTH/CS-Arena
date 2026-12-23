import { SpawnProtection } from "../combat/spawnProtection.js";
import basicStrike from "../../data/champions/generic/basicStrike.js";
import basicShot from "../../data/champions/generic/basicShot.js";
import totalBlock from "../../data/champions/generic/totalBlock.js";

/** Rules of the new 15-card arena. Independent of the old fixed-lineup mode. */
export const ROTATION_ACTION_KEY = "card_rotation";
export const ROTATION_PRIORITY = 6;

export const CARD_BATTLE = Object.freeze({
  DECK_SIZE: 15,
  MIN_SUPPORT_OR_TACTICS: 5,
  OPENING_HAND: 3,
  HAND_CAP: 6,
  FIELD_CAP: 4,
  MOMENTUM_CAP: 60,
  ENERGY_COST: 15,
  EMBLEM_COST: 20,
  CHAMPION_SUMMON_COST: 15,
  SUPPORTER_SUMMON_COST: 10,
  FIRST_SUMMON_DISCOUNT: 10,
  MAX_GAIN: 25,
});

const TYPES = new Set(["champion", "supporter", "tactic"]);
function validTeam(team) {
  if (team !== 1 && team !== 2) throw new Error("Equipe inválida.");
  return team - 1;
}
export function momentumGain(turn) {
  return Math.min(CARD_BATTLE.MAX_GAIN, 15 + 5 * (Math.max(1, Math.floor(turn)) - 1));
}
export function cardKind(card) {
  if (!card) return null;
  if (card.cardType) return card.cardType;
  if (card.type === "tactic") return "tactic";
  if (card.entityType === "minion" || card.entityType === "supporter") return "supporter";
  return (card.entityType ?? "champion") === "champion" ? "champion" : null;
}
export function cardPlayCost(card,{opening=false,discountAvailable=false}={}) {
  const kind=cardKind(card);
  if(kind==="champion"||kind==="supporter"){
    if(opening)return 0;
    const base=kind==="champion"?CARD_BATTLE.CHAMPION_SUMMON_COST:CARD_BATTLE.SUPPORTER_SUMMON_COST;
    return Math.max(0,base-(discountAvailable?CARD_BATTLE.FIRST_SUMMON_DISCOUNT:0));
  }
  return card?.subtype==="emblem"?CARD_BATTLE.EMBLEM_COST:Number(card?.cost??0);
}
/** Combatants stay singleton; Tactics (including their Emblem subtype) allow two copies. */
export function cardCopyLimit(card) {
  return cardKind(card)==="tactic"?2:1;
}
export function cardCopyCount(ids,id) {
  return (ids??[]).reduce((count,key)=>count+(key===id?1:0),0);
}
/** Discard must be a physically separate card, not necessarily a different ID. */
export function canDiscardCardForTactic(hand, playedId, discardId) {
  return Boolean(cardCopyCount(hand,playedId) && cardCopyCount(hand,discardId) >= (playedId===discardId?2:1));
}
export function cardAvailable(card) {
  return TYPES.has(cardKind(card)) && card?.selectable !== false &&
    card?.unreleased !== true && card?.disabled !== true && card?.token !== true;
}
/** Public planning legality shared by card rail and the automatic turn gate.
 * A field arrival is eligible for Energy even while it cannot take combat actions. */
export function canPrepareCardEnergyFromView(view, team, unitId) {
  if (!view || view.turn <= 0 || view.fatigue) return false;
  const field=view.teams?.find(t=>t.team===team)?.field;
  return (view.momentum?.[team-1]??-1)>=CARD_BATTLE.ENERGY_COST &&
    !!field?.some(unit=>unit.id===unitId && !unit.energyPreparedThisTurn);
}
export function canPlayCardFromView(view, team, id, catalog, {opening=false}={}) {
  const own=view?.teams?.find(t=>t.team===team), card=catalog?.[id];
  if (!own?.hand?.includes(id) || own.rotation?.cardId===id || !cardAvailable(card) || view.fatigue) return false;
  const kind=cardKind(card);
  if (opening) return kind!=="tactic" && !own.openingPlayed && own.field.length<(view.fieldCap??CARD_BATTLE.FIELD_CAP);
  if (view.turn<=0 || !own.openingPlayed) return false;
  const price=cardPlayCost(card,{discountAvailable:own.summonDiscountAvailable});
  if ((view.momentum?.[team-1]??-1)<price) return false;
  if(kind==="champion"||kind==="supporter") return own.field.length<(view.fieldCap??CARD_BATTLE.FIELD_CAP);
  if(card.subtype==="emblem") return own.activeEmblem!==id;
  // The conversion handler requires one OTHER card and any living ally.
  return id==="conversao_de_reserva" && own.hand.some(other=>other!==own.rotation?.cardId&&canDiscardCardForTactic(own.hand,id,other)) && own.field.length>0;
}
export function rotationCandidatesFromView(view, team, userId, catalog) {
  const own=view?.teams?.find(t=>t.team===team);
  if(!own || !view.turn || view.fatigue || own.rotation || own.rotationUsed || !own.field.some(u=>u.id===userId&&u.rotationEligible))return [];
  if(!own.field.some(u=>u.id!==userId&&!u.protected))return [];
  return (own.hand??[]).filter(id=>cardAvailable(catalog[id])&&["champion","supporter"].includes(cardKind(catalog[id]))&&
    (view.momentum?.[team-1]??-1)>=cardPlayCost(catalog[id],{discountAvailable:own.summonDiscountAvailable}));
}

export function hasLegalCardPlanningOption(view, team, catalog) {
  const own=view?.teams?.find(t=>t.team===team);
  return Boolean(own && (own.field.some(unit=>canPrepareCardEnergyFromView(view,team,unit.id)) ||
    own.hand?.some(id=>canPlayCardFromView(view,team,id,catalog))));
}

export const CARD_DOMAINS = Object.freeze(["furia","fluxo","natureza","montanha","tormenta","trevas","devocao"]);
export const CARD_DOMAIN_LABELS = Object.freeze({furia:"Fúria",fluxo:"Fluxo",natureza:"Natureza",montanha:"Montanha",tormenta:"Tormenta",trevas:"Trevas",devocao:"Devoção",neutra:"Neutra"});
export function cardDomains(card) {
  return Array.isArray(card?.domains)&&card.domains.length
    ? [...new Set(card.domains.map(d=>String(d).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()))]
    : ["neutra"];
}
export function fixedCardDomains(catalog,leaderId) {
  return cardDomains(catalog[leaderId]).filter(d=>CARD_DOMAINS.includes(d));
}
export function cardFitsDomains(card,domains) {
  const own=cardDomains(card);
  return own.includes("neutra")||own.some(d=>domains.includes(d));
}
/** Same two declared-domain model as UCLA Standard: the Leader's own domains
 * are fixed, neutral cards are free, and a multidomain card needs one match.
 * Old saves without an explicit pair infer the best deterministic legal pair. */
export function checkCardDomains(ids,catalog,leaderId,selection=null,{allowPartial=false}={}) {
  const fixed=fixedCardDomains(catalog,leaderId),cards=(ids??[]).filter(id=>catalog[id]);
  let domains=fixed.slice(),error="";
  if(fixed.length>2) error="O Líder tem mais de dois domínios.";
  if(selection!==null&&selection!==undefined){
    if(!Array.isArray(selection)||selection.length>2||new Set(selection).size!==selection.length||selection.some(d=>!CARD_DOMAINS.includes(d))||!fixed.every(d=>selection.includes(d))){
      error="Escolha até 2 domínios distintos, incluindo os do Líder.";
    }else domains=[...selection];
  }else{
    const candidates=[fixed];
    for(const d of CARD_DOMAINS) if(!fixed.includes(d)&&fixed.length<2)candidates.push([...fixed,d]);
    if(!fixed.length) for(let i=0;i<CARD_DOMAINS.length;i++)for(let j=i+1;j<CARD_DOMAINS.length;j++)candidates.push([CARD_DOMAINS[i],CARD_DOMAINS[j]]);
    let best=-1;
    for(const pair of candidates){
      const score=cards.filter(id=>cardFitsDomains(catalog[id],pair)).length;
      if(score>best||(score===best&&pair.length<domains.length)){best=score;domains=pair;}
    }
  }
  const incompatible=cards.filter(id=>!cardFitsDomains(catalog[id],domains));
  if(!error&&!allowPartial&&!domains.length)error="Escolha pelo menos 1 domínio não neutro.";
  if(!error&&incompatible.length) error=catalog[incompatible[0]].name+" não compartilha domínio com o deck"+(incompatible.length>1?" (+"+(incompatible.length-1)+" outras cartas)":"")+".";
  return {ok:!error,error,domains,incompatible};
}
export function validateCardDeck(ids, catalog, leaderId, domains=null) {
  const errors = [];
  if (!Array.isArray(ids) || ids.length !== CARD_BATTLE.DECK_SIZE) return {ok:false,errors:["O deck precisa ter exatamente 15 cartas."]};
  for(const id of new Set(ids)){
    const card=catalog[id];
    if(cardAvailable(card)&&cardCopyCount(ids,id)>cardCopyLimit(card))
      errors.push((card.name??id)+": máximo de "+cardCopyLimit(card)+(cardCopyLimit(card)===1?" cópia.":" cópias."));
  }
  let champions = 0, other = 0;
  for (const id of ids) {
    if (typeof id !== "string" || !cardAvailable(catalog[id])) {
      errors.push("Carta indisponível: " + String(id)); continue;
    }
    if (cardKind(catalog[id]) === "champion") champions++;
    else other++;
  }
  if (typeof leaderId !== "string" || !ids.includes(leaderId) || !cardAvailable(catalog[leaderId]) || cardKind(catalog[leaderId]) !== "champion") errors.push("Escolha um Campeão do deck como Líder.");
  if (champions < 1) errors.push("O deck precisa de pelo menos um Campeão.");
  if (other < CARD_BATTLE.MIN_SUPPORT_OR_TACTICS) errors.push("Inclua pelo menos 5 Apoiadores e/ou Táticas.");
  const domainCheck=checkCardDomains(ids,catalog,leaderId,domains);
  if(!domainCheck.ok)errors.push(domainCheck.error);
  return {ok:errors.length===0,errors,domains:domainCheck.domains};
}
function shuffle(ids, rng) {
  const arr = [...ids];
  for (let i=arr.length-1; i>0; i--) {
    const j=Math.max(0, Math.min(i, Math.floor(rng()*(i+1))));
    [arr[i],arr[j]]=[arr[j],arr[i]];
  }
  return arr;
}
/** The chosen Leader is guaranteed; the other two are uniformly drawn from the remaining 14 cards.
 * Shuffle the initial hand so the Leader does not occupy a fixed slot. */
export function openingDeck(ids, catalog, leaderId, rng = Math.random, domains=null) {
  if (!validateCardDeck(ids,catalog,leaderId,domains).ok) throw new Error("Deck ou Líder inválido.");
  const rest=[...ids];rest.splice(rest.indexOf(leaderId),1);
  const deck=shuffle(rest,rng);
  const hand=shuffle([leaderId,...deck.splice(0,CARD_BATTLE.OPENING_HAND-1)],rng);
  return {hand,deck};
}
/** Mandatory zero-Energy actions, without altering the old arena or authored overrides. */
export function ensureCombatantBasics(skills = [], preferredBasic = null) {
  const list=Array.isArray(skills)?skills:[];
  const existing=list.find(s=>s.key==="basic_strike"||s.key==="basic_shot");
  const attack=list.find(s=>s.targetSpec?.includes("enemy")&&typeof s.contact==="boolean");
  const basic=existing??((preferredBasic==="basic_shot"||(!preferredBasic&&attack?.contact===false))?basicShot:basicStrike);
  const block=list.find(s=>s.key==="total_block")??totalBlock;
  return [{...basic,energyCost:0},{...block,energyCost:0},...list.filter(s=>!["basic_strike","basic_shot","total_block"].includes(s.key))];
}
export function energyCost(skill) {
  if (!skill) return Infinity;
  if (["basic_strike","basic_shot","total_block","claim"].includes(skill.key)) return 0;
  return Number.isInteger(skill.energyCost) && skill.energyCost >= 0 ? skill.energyCost : Infinity;
}
export function currentEnergy(unit) {
  return Math.max(0,Math.floor(Number(unit?.runtime?.cardEnergy)||0));
}
export class CardBattleState {
  constructor(combat, {catalog, rng=Math.random}={}) {
    this.combat=combat;
    this.catalog=catalog ?? {};
    this.rng=rng;
    this.reset();
  }
  reset() {
    this.seats=[null,null];
    this.momentum=[0,0];
    this.turn=0;
    this.fatigueResult=null;
    this.rotatedOut=new Map();
  }
  setDeck(team, ids, leaderId, domains=null) {
    const slot=validTeam(team);
    if (this.turn!==0 || this.seats[slot]?.openingPlayed) throw new Error("Partida já iniciada.");
    const validation=validateCardDeck(ids,this.catalog,leaderId,domains);
    if (!validation.ok) throw new Error(validation.errors.join(" "));
    const shuffled=openingDeck(ids,this.catalog,leaderId,this.rng,validation.domains);
    this.seats[slot]={...shuffled,leaderId,domains:validation.domains,openingPlayed:false,summonDiscountTurn:0,rotation:null,rotationUsedTurn:0,cardDeathCounts:new Map(),cardOtherDeathCounts:new Map(),discard:[],activeEmblem:null};
    return this.view(team);
  }
  get ready() { return this.seats.every(Boolean); }
  seat(team) {
    const s=this.seats[validTeam(team)];
    if (!s) throw new Error("Deck ainda não preparado.");
    return s;
  }
  #requirePlanning() {
    if (!this.ready || this.fatigueResult || this.combat.gameEnded || this.combat.phase !== "planning")
      throw new Error("Não é possível agir nesta fase.");
  }
  draw(team) {
    const seat=this.seat(team);
    // A full hand does not consume or reveal the top card. No overdraw penalty.
    if (seat.hand.length >= CARD_BATTLE.HAND_CAP || !seat.deck.length) return null;
    const key=seat.deck.shift();
    seat.hand.push(key);
    return key;
  }
  beginTurn(turn) {
    if (!this.ready || this.fatigueResult || this.combat.gameEnded || !this.seats.every(s=>s.openingPlayed)) return false;
    if (!Number.isInteger(turn) || turn!==this.turn+1) return false;
    for(const team of [1,2]){const pending=this.seat(team).rotation;if(pending)this.cancelRotation(team,pending.userId);}
    this.turn=turn;
    this.rotatedOut.clear();
    for (const team of [1,2]) {
      this.changeMomentum(team,momentumGain(turn));
      this.draw(team); // one draw at each start, including turn 1, after the free opening deployment
    }
    return true;
  }
  changeMomentum(team, amount) {
    if (!Number.isInteger(amount)) throw new Error("Momentum inválido.");
    const slot=validTeam(team),before=this.momentum[slot];
    this.momentum[slot]=Math.max(0,Math.min(CARD_BATTLE.MOMENTUM_CAP,before+amount));
    return this.momentum[slot]-before;
  }
  availableMomentum(team) { return Math.max(0,this.momentum[validTeam(team)]-(this.seats[validTeam(team)]?.rotation?.cost??0)); }
  spendMomentum(team, amount) {
    if (!Number.isInteger(amount)||amount<0||this.availableMomentum(team)<amount) return false;
    this.changeMomentum(team,-amount);
    return true;
  }
  /** Compatibility bridge: authored kit gains/drains address a combatant, but adjust its team's pool.
   * The private card Energy remains local to this specific instance. */
  bindCombatant(unit) {
    unit.runtime ||= {};
    unit.runtime.cardBattle = true;
    unit.skills=ensureCombatantBasics(unit.skills);
    unit.runtime.cardEnergy = currentEnergy(unit);
    unit.momentumMax=CARD_BATTLE.MOMENTUM_CAP;
    const team=unit.team, battle=this;
    Object.defineProperty(unit,"momentum",{
      configurable:true,enumerable:true,
      get(){return battle.momentum[validTeam(team)];},
      set(value){
        const n=Math.floor(Number(value)||0);
        battle.momentum[validTeam(team)]=Math.max(0,Math.min(CARD_BATTLE.MOMENTUM_CAP,n));
      },
    });
    return unit;
  }
  living(team) {
    return [...this.combat.activeChampions.values()].filter(unit=>unit.team===team&&unit.alive);
  }
  summonDiscountAvailable(team) {
    return this.turn>0&&this.seat(team).summonDiscountTurn!==this.turn&&!this.seat(team).rotation?.discount;
  }
  summonCost(team,id,{opening=false}={}) {
    return cardPlayCost(this.catalog[id],{opening,discountAvailable:this.summonDiscountAvailable(team)});
  }
  summon(team,id,{opening=false,combatSlot=null}={}) {
    this.#requirePlanning();
    const s=this.seat(team), index=s.hand.indexOf(id), card=this.catalog[id], kind=cardKind(card);
    if (index<0 || s.rotation?.cardId===id || !cardAvailable(card) || !["champion","supporter"].includes(kind)) throw new Error("Combatente não está na sua mão.");
    if (opening !== !s.openingPlayed || (opening && this.turn!==0) || (!opening && this.turn===0))
      throw new Error("Invocação fora da fase de entrada inicial.");
    if (this.living(team).length>=CARD_BATTLE.FIELD_CAP) throw new Error("Campo cheio (4 combatentes).");
    const cost=this.summonCost(team,id,{opening});
    if (!this.spendMomentum(team,cost)) throw new Error("Momentum insuficiente para invocar.");
    let unit;
    // Remove before spawn: on-entry effects must not see this card still in hand.
    s.hand.splice(index,1);
    try {
      unit=this.combat.spawnChampion({
        championKey:id,team,combatSlot,asEntityType:kind==="supporter"?"minion":"champion",
        spawnProtection:!opening,runtime:{cardBattle:true,cardEnergy:0,deckCard:true,deckCardId:id,...(card.returnToDeckOnDeath?{deathCounter:s.cardDeathCounts.get(id)??0,otherDeathCounter:s.cardOtherDeathCounts.get(id)??0}:{})},
      });
    } catch(error) {
      s.hand.splice(index,0,id);this.changeMomentum(team,cost);throw error;
    }
    if (!unit) {s.hand.splice(index,0,id);this.changeMomentum(team,cost);throw new Error("Não foi possível invocar.");}
    if(!opening)s.summonDiscountTurn=this.turn;
    s.openingPlayed=true;
    return unit;
  }
  reserveRotation(team,userId,cardId) {
    this.#requirePlanning();
    const seat=this.seat(team),unit=this.combat.activeChampions.get(userId),card=this.catalog[cardId];
    if(!this.turn||seat.rotation||seat.rotationUsedTurn===this.turn||this.combat.pendingActions.some(a=>a.userId===userId)||!unit?.alive||unit.team!==team||!unit.runtime?.deckCard||SpawnProtection.isActive(unit)||unit.hasActedThisTurn)throw new Error("Revezamento indisponível.");
    if(!this.living(team).some(c=>c.id!==userId&&!SpawnProtection.isActive(c)))throw new Error("O último combatente disponível não pode revezar.");
    if(!cardAvailable(card)||!["champion","supporter"].includes(cardKind(card))||!seat.hand.includes(cardId))throw new Error("Escolha um combatente da sua mão.");
    const discount=this.summonDiscountAvailable(team),cost=this.summonCost(team,cardId);
    if(this.availableMomentum(team)<cost)throw new Error("Momentum insuficiente.");
    seat.rotation={userId,cardId,discount,cost,turn:this.turn};
    return seat.rotation;
  }
  cancelRotation(team,userId) {
    const seat=this.seat(team),r=seat.rotation;
    if(!r||r.userId!==userId)return false;
    seat.rotation=null;
    // If a later normal invocation paid full price because the discount was
    // reserved here, restore exactly its first-invocation discount on cancel.
    if(r.discount&&seat.summonDiscountTurn===this.turn)this.changeMomentum(team,CARD_BATTLE.FIRST_SUMMON_DISCOUNT);
    return true;
  }
  resolveRotation(team,userId) {
    const seat=this.seat(team),r=seat.rotation,unit=this.combat.activeChampions.get(userId);
    if(!r||r.userId!==userId||r.turn!==this.turn)return null;
    if(!unit?.alive||unit.team!==team||!this.living(team).some(c=>c.id!==userId&&!SpawnProtection.isActive(c))||!seat.hand.includes(r.cardId)||this.momentum[team-1]<r.cost){this.cancelRotation(team,userId);return null;}
    const index=seat.hand.indexOf(r.cardId),kind=cardKind(this.catalog[r.cardId]);
    const slot=unit.combatSlot;
    // Swap out without death hooks or kill points; only the card identity is
    // recycled. A later summon creates an entirely fresh instance.
    const originalCardId=unit.runtime.deckCardId??unit.championKey;
    this.combat.swapOut(unit.id);
    seat.hand.splice(index,1);
    // Pay before the arrival hooks so ramp effects see the real pool.
    this.changeMomentum(team,-r.cost);
    let incoming;
    try{incoming=this.combat.spawnChampion({championKey:r.cardId,team,combatSlot:slot,asEntityType:kind==="supporter"?"minion":"champion",spawnProtection:true,runtime:{cardBattle:true,cardEnergy:0,deckCard:true,deckCardId:r.cardId,...(this.catalog[r.cardId].returnToDeckOnDeath?{deathCounter:seat.cardDeathCounts.get(r.cardId)??0,otherDeathCounter:seat.cardOtherDeathCounts.get(r.cardId)??0}:{})}});}catch(error){console.error("Rotation spawn failed",error);}
    if(!incoming){this.combat.restoreInactive(unit.id);seat.hand.splice(index,0,r.cardId);this.changeMomentum(team,r.cost);this.cancelRotation(team,userId);return null;}
    unit.runtime.cardEnergy=0;
    unit.runtime.recycledCard=true;
    if(this.catalog[originalCardId]?.returnToDeckOnDeath)seat.cardOtherDeathCounts.set(originalCardId,unit.runtime.otherDeathCounter??0);
    seat.deck.push(originalCardId);
    seat.rotation=null;
    seat.rotationUsedTurn=this.turn;
    seat.summonDiscountTurn=this.turn;
    this.rotatedOut.set(unit.id,team);
    return {outgoing:unit,incoming,cost:r.cost};
  }
  attachEnergy(team,unitId) {
    this.#requirePlanning();
    if (this.turn===0) throw new Error("Aguarde o primeiro turno.");
    const unit=this.combat.activeChampions.get(unitId);
    if (!unit?.alive||unit.team!==team) throw new Error("Combatente inválido.");
    if (unit.runtime?.energyPreparedTurn===this.turn) throw new Error("Este combatente já recebeu Energia preparada neste turno.");
    if (!this.spendMomentum(team,CARD_BATTLE.ENERGY_COST)) throw new Error("Momentum insuficiente para preparar Energia.");
    unit.runtime.cardEnergy=currentEnergy(unit)+1;
    unit.runtime.energyPreparedTurn=this.turn;
    return currentEnergy(unit);
  }
  canUseSkill(team,unitId,skill) {
    const unit=this.combat.activeChampions.get(unitId);
    return Boolean(unit?.alive && unit.team===team && currentEnergy(unit)>=energyCost(skill));
  }
  /** Tactics are validated and discarded once their future explicit effect handler finishes.
   * No cost is invented here: the handler must be supplied by the tactic implementation. */
  playTactic(team,id,resolve) {
    this.#requirePlanning();
    if(!this.turn) throw new Error("Aguarde o primeiro turno.");
    const s=this.seat(team),index=s.hand.indexOf(id),card=this.catalog[id];
    if(index<0||!cardAvailable(card)||cardKind(card)!=="tactic"||typeof resolve!=="function")
      throw new Error("Tática inválida.");
    s.hand.splice(index,1);
    try {if(resolve(card,this,team)!==true) throw new Error("Tática não resolvida.");}
    catch(error){s.hand.splice(index,0,id);throw error;}
    s.discard.push(id);
    return true;
  }
  playConversion(team,id,discardId,targetId){
    this.#requirePlanning();
    if(!this.turn)throw new Error("Aguarde o primeiro turno.");
    const seat=this.seat(team),card=this.catalog[id],unit=this.combat.activeChampions.get(targetId);
    if(id!=="conversao_de_reserva"||!seat.hand.includes(id)||cardKind(card)!=="tactic")throw new Error("Tática inválida.");
    if(seat.rotation?.cardId===discardId||!canDiscardCardForTactic(seat.hand,id,discardId))throw new Error("Escolha outra carta da mão para descartar.");
    if(!unit?.alive||unit.team!==team)throw new Error("Escolha um combatente aliado em campo.");
    if(!this.spendMomentum(team,card.cost))throw new Error("Momentum insuficiente.");
    // Remove one played copy, then one discarded copy; equal IDs are valid
    // only when two copies were actually present before the transaction.
    seat.hand.splice(seat.hand.indexOf(id),1);
    seat.hand.splice(seat.hand.indexOf(discardId),1);
    seat.discard.push(id,discardId);
    unit.runtime.cardEnergy=currentEnergy(unit)+1;
    return currentEnergy(unit);
  }
  playEmblem(team,id){
    this.#requirePlanning();
    if(this.turn===0)throw new Error("Aguarde o primeiro turno.");
    const s=this.seat(team),index=s.hand.indexOf(id),card=this.catalog[id];
    if(index<0||!cardAvailable(card)||cardKind(card)!=="tactic"||card.subtype!=="emblem")throw new Error("Emblema inválido.");
    if(s.activeEmblem===id)throw new Error("Este Emblema já está ativo.");
    if(!this.spendMomentum(team,CARD_BATTLE.EMBLEM_COST))throw new Error("Momentum insuficiente para ativar o Emblema.");
    s.hand.splice(index,1);
    if(s.activeEmblem)s.hand.push(s.activeEmblem);
    s.activeEmblem=id;
    return card;
  }
  recordDeath(unit) {
    if(!unit?.runtime?.cardBattle)return;
    unit.runtime.cardEnergy=0;
    const id=unit.runtime.deckCardId;
    // Only the original physical card can return. No manufactured tokens,
    // ordinary retreats, or duplicate death processing can recycle it.
    if(!unit.runtime.deckCard||unit.runtime.leavesNoDeath||
       unit.runtime.returnedToDeckOnDeath||!this.catalog[id]?.returnToDeckOnDeath||
       (unit.alive&&unit.HP>0))return;
    const seat=this.seat(unit.team);
    if(seat.hand.includes(id)||seat.deck.includes(id))return;
    const count=Math.min(2,(seat.cardDeathCounts.get(id)??0)+1);
    seat.cardDeathCounts.set(id,count);
    seat.cardOtherDeathCounts.set(id,unit.runtime.otherDeathCounter??0);
    unit.runtime.deathCounter=count;
    unit.runtime.returnedToDeckOnDeath=true;
    seat.deck.unshift(id);
  }
  checkFatigue() {
    if (!this.ready || !this.seats.every(s=>s.openingPlayed)) return null;
    if(this.fatigueResult) return this.fatigueResult;
    const lost=[1,2].filter(team=>{
      const s=this.seat(team);
      return !s.hand.length&&!s.deck.length&&!this.living(team).length;
    });
    if(lost.length) this.fatigueResult={ended:true,winnerSlot:lost.length===2?null:2-lost[0],reason:"fatigue",lostTeams:lost};
    return this.fatigueResult;
  }
  view(viewerTeam) {
    return {
      turn:this.turn,momentum:this.momentum.map((value,index)=>viewerTeam===index+1&&this.seats[index]?this.availableMomentum(viewerTeam):value),momentumCap:CARD_BATTLE.MOMENTUM_CAP,
      fieldCap:CARD_BATTLE.FIELD_CAP,handCap:CARD_BATTLE.HAND_CAP,
      teams:[1,2].map(team=>{
        const s=this.seats[team-1];
        return {team,deckCount:s?.deck.length??0,handCount:s?.hand.length??0,
          openingPlayed:s?.openingPlayed??false,activeEmblem:s?.activeEmblem??null,
          ...(viewerTeam===team?{hand:[...(s?.hand??[])],leaderId:s?.leaderId??null,summonDiscountAvailable:!!s&&this.summonDiscountAvailable(team),rotation:s?.rotation?{...s.rotation}:null,rotationUsed:s?.rotationUsedTurn===this.turn}:{}),
          field:this.living(team).map(unit=>({id:unit.id,cardId:unit.championKey,name:unit.name,energy:currentEnergy(unit),energyPreparedThisTurn:unit.runtime?.energyPreparedTurn===this.turn,...(viewerTeam===team?{protected:SpawnProtection.isActive(unit),rotationEligible:!!unit.runtime?.deckCard&&!SpawnProtection.isActive(unit)&&!unit.hasActedThisTurn&&!this.combat.pendingActions.some(a=>a.userId===unit.id)}:{})}))};
      }),
      fatigue:this.fatigueResult,
    };
  }
}
