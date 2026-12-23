import { selectTargetOverlay } from "./targeting.js";
import { championDB } from "/shared/data/championDB.js";
import { cardKind,validateCardDeck,energyCost,ensureCombatantBasics,cardPlayCost,canPlayCardFromView,cardCopyLimit,cardCopyCount,canDiscardCardForTactic,CARD_DOMAINS,CARD_DOMAIN_LABELS,cardDomains,cardFitsDomains,fixedCardDomains,checkCardDomains } from "/shared/engine/match/CardBattleState.js";
import { cardArenaDecks } from "/shared/data/cardArenaCatalog.js";
import { escapeHtml } from "/shared/ui/formatters.js";
import { Champion } from "/shared/core/Champion.js";
import { descriptionParts, narrativeMarkup, installDescriptionMode } from "./descriptionMode.js";
export class CardArenaStore {
 constructor(catalog){this.catalog=catalog;this.userId=null;this.custom=[];this.selectedId=null;try{const v=JSON.parse(localStorage.getItem("csa.card.arena.decks")||"{}");this.custom=Array.isArray(v.custom)?v.custom.filter(d=>d.champions?.every(id=>Boolean(catalog[id]))):[];this.selectedId=v.selectedId??null;}catch{}}
 getPrebuilt(){return cardArenaDecks(this.catalog);}
 getCustom(){return this.custom;}
 getAll(){return [...this.getPrebuilt(),...this.custom];}
 getById(id){return this.getAll().find(t=>t.id===id)||null;}
 getSelectedId(){return this.selectedId;}
 setSelectedId(id){this.selectedId=id;this.save();}
 save(){try{localStorage.setItem("csa.card.arena.decks",JSON.stringify({custom:this.custom,selectedId:this.selectedId}));}catch{}}
 async load(){}
}
export const cardArt=(key)=>championDB[key]?.portrait||"/assets/portraits/placeholder.webp";
const kindLabel=kind=>kind==="supporter"?"APOIADOR":kind==="tactic"?"TÁTICA":"CAMPEÃO";
const domainNames={furia:"Fúria",fluxo:"Fluxo",natureza:"Natureza",montanha:"Montanha",tormenta:"Tormenta",trevas:"Trevas",devocao:"Devoção",neutra:"Neutro"};
const domainColors={furia:["#cf4a20","#4a120a","#e0a862"],fluxo:["#2d7cc4","#0b2448","#c4dcec"],natureza:["#4a9a3c","#12301a","#c9d89a"],montanha:["#8a6b45","#2e2216","#d2bc94"],tormenta:["#9446f2","#1a0a4d","#c9a2f8"],trevas:["#34343a","#030304","#7c7c85"],devocao:["#fffaee","#b8a676","#e6c25a"],neutra:["#7b7a78","#1f1f20","#b49b72"]};
const statGlyphs={
 HP:'<path d="M12 21C9 17.6 3 14.3 3 8.9A4.7 4.7 0 0 1 12 6.9a4.7 4.7 0 0 1 9 2c0 5.4-6 8.7-9 12.1Z" fill="currentColor"/>',
 Attack:'<path d="m19.8 3-1.1 6.2-8.4 8.3-3.8-3.8 8.3-8.4L21 3Z" fill="currentColor"/><path d="m4.8 12.5 6.7 6.7M7.5 16.5l-4 4" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>',
 Defense:'<path d="M12 2.6 21 6v6.2c0 5.1-3.4 8.2-9 10-5.6-1.8-9-4.9-9-10V6Z" fill="currentColor"/><path d="M12 6.1v11.6" stroke="#17212a" stroke-width="2.1" stroke-linecap="round"/>',
 Speed:'<path d="M4 5.5h5l6.5 6.5L9 18.5H4l6.5-6.5Z M12 5.5h5l6 6.5-6 6.5h-5l6.5-6.5Z" fill="currentColor"/>'
};
const statDefs=[["HP","Vida"],["Attack","Ataque"],["Defense","Defesa"],["Speed","Velocidade"]];
const statIcon=key=>'<svg class="stat-glyph stat-glyph-'+key.toLowerCase()+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+statGlyphs[key]+'</svg>';
const iconStats=c=>statDefs.map(([key,label])=>'<span class="cardface-stat" title="'+label+'" aria-label="'+label+' '+escapeHtml(c[key]??0)+'"><i>'+statIcon(key)+'</i><b>'+escapeHtml(c[key]??0)+'</b></span>').join("");
const domainsFor=c=>(Array.isArray(c.domains)?c.domains:[]).map(x=>String(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
export function cardMarkup(key,{cost=true,leader=false}={}){
 const c=championDB[key];if(!c)return "";
 const kind=cardKind(c),emblem=c.subtype==="emblem",unit=kind!=="tactic",domains=domainsFor(c);
 const palette=domainColors[domains[0]]??domainColors.neutra,second=domainColors[domains[1]]??palette;
 const title=leader?"LÍDER":emblem?"TÁTICA – EMBLEMA":kindLabel(kind);
 return '<span class="csa-card-frame '+(unit?'is-unit':'is-tactic')+'" style="--card-top:'+palette[0]+';--card-bottom:'+second[1]+';--card-trim:'+palette[2]+'"><span class="cardface-name">'+escapeHtml(c.name)+'</span>'+(cost?'<span class="cardface-cost" title="Custo de invocação">'+(emblem?20:kind==="supporter"?10:kind==="champion"?15:c.cost??"?")+'</span>':"")+'<span class="cardface-art"><img src="'+escapeHtml(cardArt(key))+'" alt=""></span><span class="cardface-type">'+escapeHtml(title)+'</span><span class="cardface-rules">'+(unit?'<span class="cardface-stats">'+iconStats(c)+'</span><span class="cardface-rule-label">'+escapeHtml(c.passive?.name||"Habilidades")+'</span>':escapeHtml(c.faceText??(emblem?"Emblema permanente":"Tática")))+'</span></span>';
}
function inspectionDescription(entry,unit,fallback){
 try {
   const {mechanics,flavor}=descriptionParts(entry,unit,"pt");
   const plain=mechanics.replace(/<[^>]*>/g,"").trim();
   return narrativeMarkup(flavor.replace(/<[^>]*>/g,""))+'<p>'+escapeHtml(plain||fallback)+'</p>';
 }catch{return '<p>Descrição indisponível nesta prévia.</p>'}
}
export function openCardInspection(key,{leader=false,opening=false,canPlay=false,playPrice=null,onPlay=null}={}){
 const c=championDB[key];if(!c)return;
 document.querySelector(".card-inspect-dialog")?.close();
 const kind=cardKind(c),emblem=c.subtype==="emblem",unit=kind!=="tactic";
 const data=unit?Champion.fromBaseData({...c,skills:ensureCombatantBasics(c.skills)}, "inspect",1):null;
 const skillRows=unit?data.skills.map(skill=>{
   const cost=energyCost(skill),description=inspectionDescription(skill,data,"Sem descrição cadastrada.");
   return '<article class="card-inspect-skill"><header><strong>'+escapeHtml(skill.name||skill.key)+'</strong><span>'+(Number.isFinite(cost)?cost+' Energia':'Não adaptada')+'</span></header>'+description+'</article>';
 }).join(""):"";
 const statList=unit?statDefs.map(([key,label])=>'<div><i>'+statIcon(key)+'</i><span>'+label+'</span><b>'+escapeHtml(c[key]??0)+'</b></div>').join(""):"";
 const extras=unit?[["Evasão","Evasion"],["Crítico","Critical"],["Roubo de Vida","LifeSteal"]].filter(([,k])=>Number(c[k])!==0&&c[k]!=null).map(([label,k])=>'<span>'+label+' '+escapeHtml(c[k])+'%</span>').join(""):"";
 const passive=unit?'<h3>Passiva</h3><article class="card-inspect-skill"><strong>'+escapeHtml(c.passive?.name||"Sem passiva")+'</strong>'+inspectionDescription(c.passive,data,"Nenhuma passiva.")+'</article>':"";
 const dialog=document.createElement("dialog");dialog.className="card-inspect-dialog";
 const price=playPrice??cardPlayCost(c,{opening});
 const emblemRules=emblem?'<small class="card-inspect-emblem-rule">Apenas 1 Emblema ativo. Ao ativar outro, o anterior retorna à mão. Não é possível ativar uma cópia idêntica ao Emblema ativo.</small>':"";
 dialog.innerHTML='<div class="card-inspect-head"><div><span class="ui-eyebrow">'+escapeHtml(leader?"Líder • mão inicial garantida":emblem?"Tática – Emblema":kindLabel(kind))+'</span><h2>'+escapeHtml(c.name)+'</h2><small class="card-inspect-domain">'+escapeHtml(domainsFor(c).map(d=>domainNames[d]||d).join(" · "))+'</small></div><div class="card-inspect-tools"><button type="button" class="ui-btn ui-btn--ghost" data-close>Fechar</button></div></div><div class="card-inspect-body"><div class="card-inspect-preview"><div class="arena-cardface">'+cardMarkup(key,{cost:!opening,leader})+'</div>'+(unit?'<div class="card-inspect-stats">'+statList+'</div><div class="card-inspect-extras">'+extras+'</div>':"")+'</div><div class="card-inspect-details">'+(unit?passive+'<h3>Habilidades</h3>'+skillRows:'<h3>Efeito</h3><article class="card-inspect-skill">'+inspectionDescription(c,null,emblem?"Emblema permanente.":"Tática.")+emblemRules+'</article>')+'</div></div><footer class="card-inspect-footer">'+(onPlay?'<button class="ui-btn ui-btn--primary" data-play '+(canPlay?"":"disabled")+'>'+(opening||unit&&price===0?"Invocar gratuitamente":emblem?"Ativar · "+price+" Momentum":unit?"Invocar · "+price+" Momentum":"Jogar · "+price+" Momentum")+'</button>':"")+'</footer>';
 installDescriptionMode(dialog,dialog.querySelector(".card-inspect-tools"));
 document.body.append(dialog);dialog.querySelector("[data-close]").onclick=()=>dialog.close();
 dialog.querySelector("[data-play]")?.addEventListener("click",()=>{if(!canPlay)return;dialog.close();onPlay?.();});
 dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
export function deckSummary(team){
 const other=team.champions.filter(id=>cardKind(championDB[id])!=="champion").length;
 const domains=checkCardDomains(team.champions,championDB,team.leaderId,team.domains);
 const domainText=domains.domains.map(d=>CARD_DOMAIN_LABELS[d]).join(" + ")||"Sem domínio escolhido";
 return '<div class="card-deck-title">'+escapeHtml(team.name)+'</div><div class="card-deck-meta">'+team.champions.length+'/15 cartas · '+other+' Apoiadores/Táticas</div><div class="card-deck-leader">'+(team.leaderId?"&#9819; Líder: "+escapeHtml(championDB[team.leaderId]?.name||team.leaderId):"Escolha um Líder")+'</div><div class="card-deck-meta">'+escapeHtml(domainText)+'</div>'+(!domains.ok?'<div class="card-deck-domain-error" role="status">Deck incompatível com a regra de domínios</div>':'')+'<div class="card-deck-strip">'+team.champions.map(id=>'<img class="'+(id===team.leaderId?"deck-mini-leader":"")+'" src="'+escapeHtml(cardArt(id))+'" alt="'+escapeHtml(championDB[id]?.name||id)+'" title="'+escapeHtml(championDB[id]?.name||id)+'">').join("")+'</div>';
}
export function openCardDeckEditor(store,onSave,selectedId=store.selectedId){
 const saved=store.getById(selectedId),selected=[...(saved?.champions||[])];
 const editing=store.custom.some(d=>d.id===saved?.id);
 let leaderId=saved?.leaderId??null;
 let domains=checkCardDomains([...selected],store.catalog,leaderId,saved?.domains).domains;
 const panel=document.createElement("dialog");panel.className="card-deck-editor";
 panel.innerHTML='<div class="card-editor-top"><div><span class="ui-eyebrow">COLEÇÃO · DECK</span><h2>Montar deck</h2></div><button class="ui-btn ui-btn--ghost" data-close>Fechar</button></div><input class="card-editor-name" value="Novo deck" maxlength="40"><label class="card-editor-leader"><b>♛ Líder</b><select aria-label="Escolher Líder"></select><small>Este Campeão sempre estará na sua mão inicial.</small></label><div class="card-editor-domains"><label>1º domínio <select data-domain="0"></select></label><label>2º domínio <select data-domain="1"></select></label><small>Até dois domínios, incluindo os do Líder. Neutras são livres. Táticas: até 2 cópias.</small></div><div class="card-editor-catalog"></div><div class="card-editor-footer"><span class="card-editor-status"></span><button class="ui-btn ui-btn--primary" data-save>Salvar deck</button></div>';
 document.body.append(panel);const grid=panel.querySelector(".card-editor-catalog"),status=panel.querySelector(".card-editor-status"),save=panel.querySelector("[data-save]");
 const leaderSelect=panel.querySelector(".card-editor-leader select");
 const selectors=[...panel.querySelectorAll("[data-domain]")];
 if(editing)panel.querySelector(".card-editor-name").value=saved.name;
 const refresh=()=>{
   if(!selected.includes(leaderId))leaderId=null;
   const fixed=fixedCardDomains(store.catalog,leaderId);
   domains=[...fixed,...domains.filter(d=>!fixed.includes(d))].slice(0,2);
   leaderSelect.innerHTML='<option value="">Escolha um Campeão do deck</option>'+[...selected].filter(id=>cardKind(store.catalog[id])==="champion").map(id=>'<option value="'+escapeHtml(id)+'">'+escapeHtml(store.catalog[id].name)+'</option>').join("");
   leaderSelect.value=leaderId??"";
   selectors.forEach((select,i)=>{
     select.innerHTML='<option value="">Escolher domínio</option>'+CARD_DOMAINS.filter(d=>d===domains[i]||!domains.includes(d)).map(d=>'<option value="'+d+'">'+CARD_DOMAIN_LABELS[d]+'</option>').join("");
     select.value=domains[i]??"";select.disabled=i<fixed.length||i>domains.length;
   });
   const allowed=id=>cardFitsDomains(store.catalog[id],domains)||domains.length<2;
   grid.innerHTML=Object.keys(store.catalog).map(id=>{
     const limit=cardCopyLimit(store.catalog[id]),count=cardCopyCount(selected,id),chosen=count>0;
     const addDisabled=!allowed(id)||selected.length>=15||count>=limit;
     const disabled=limit===1?!chosen&&addDisabled:addDisabled;
     const incompatible=chosen&&!cardFitsDomains(store.catalog[id],domains);
     const cardButton='<button type="button" data-id="'+escapeHtml(id)+'" class="arena-cardface '+(chosen?"selected":"")+(id===leaderId?" is-leader":"")+(incompatible?" domain-incompatible":"")+'" '+(disabled?'disabled title="Não pode adicionar mais cópias para estes domínios ou deck cheio"':'')+'>'+cardMarkup(id,{leader:id===leaderId})+'</button>';
     const name=escapeHtml(store.catalog[id].name);
     const inspectButton='<button type="button" class="card-editor-inspect" data-inspect="'+escapeHtml(id)+'" aria-label="Ver detalhes de '+name+'" title="Ver detalhes">ⓘ</button>';
     const inspectable='<div class="card-editor-inspect-wrap">'+cardButton+inspectButton+'</div>';
     if(limit===1)return inspectable;
     return '<div class="card-editor-copy-tile">'+inspectable+
       '<div class="card-editor-copy-controls"><button type="button" data-remove-copy="'+escapeHtml(id)+'" aria-label="Remover uma cópia de '+name+'" '+(!count?"disabled":"")+'>−</button><span class="card-editor-copy-count" aria-label="'+count+' de 2 cópias">'+count+'/2</span><button type="button" data-add-copy="'+escapeHtml(id)+'" aria-label="Adicionar uma cópia de '+name+'" '+(addDisabled?"disabled":"")+'>+</button></div></div>';
   }).join("");
   const other=[...selected].filter(id=>cardKind(store.catalog[id])!=="champion").length,valid=validateCardDeck([...selected],store.catalog,leaderId,domains),dc=checkCardDomains([...selected],store.catalog,leaderId,domains,{allowPartial:true});
   status.textContent=(!leaderId?'Escolha o Líder. ': '')+selected.length+'/15 · '+other+'/5 Apoiadores/Táticas'+(!dc.ok?' · '+dc.error:(!domains.length?' · Escolha um domínio.':''));
   save.disabled=!valid.ok;
 };
 leaderSelect.addEventListener("change",()=>{leaderId=leaderSelect.value||null;domains=checkCardDomains([...selected],store.catalog,leaderId).domains;refresh();});
 selectors.forEach((select,i)=>select.addEventListener("change",()=>{
   if(select.value)domains[i]=select.value;else domains.splice(i,1);
   refresh();
 }));
 grid.addEventListener("click",e=>{
   const info=e.target.closest("[data-inspect]");
   if(info){openCardInspection(info.dataset.inspect,{leader:info.dataset.inspect===leaderId});return;}
   const minus=e.target.closest("[data-remove-copy]");
   if(minus){
     const index=selected.indexOf(minus.dataset.removeCopy);
     if(index>=0){selected.splice(index,1);refresh();}
     return;
   }
   const id=e.target.closest("[data-add-copy]")?.dataset.addCopy??e.target.closest("[data-id]")?.dataset.id;
   if(!id)return;
   const count=cardCopyCount(selected,id),limit=cardCopyLimit(store.catalog[id]);
   if(limit===1&&count){selected.splice(selected.indexOf(id),1);refresh();return;}
   if(selected.length>=15||count>=limit)return;
   if(!cardFitsDomains(store.catalog[id],domains)){
     if(domains.length>=2)return;
     const candidate=cardDomains(store.catalog[id]).find(d=>CARD_DOMAINS.includes(d)&&!domains.includes(d));if(!candidate)return;
     domains.push(candidate);
   }
   selected.push(id);refresh();
 });
 panel.querySelector("[data-close]").onclick=()=>panel.close();
 save.onclick=()=>{const name=panel.querySelector(".card-editor-name").value.trim()||"Novo deck";if(!validateCardDeck([...selected],store.catalog,leaderId,domains).ok)return;const d={id:editing?saved.id:"custom-"+Date.now(),name,leaderId,domains:[...domains],champions:[...selected],emblems:[]};if(editing)store.custom=store.custom.map(old=>old.id===d.id?d:old);else store.custom.push(d);store.setSelectedId(d.id);panel.close();onSave(d);};
 panel.addEventListener("close",()=>panel.remove(),{once:true});refresh();panel.showModal();
}
// Keep visible card DOM nodes and decoded images alive across snapshots. A
// Momentum change normally only toggles playable state, not the hand itself.
const railCache=new WeakMap();
function setHTMLWhenChanged(el,html){
 const prev=railCache.get(el);
 if(prev?.html===html&&prev.first===el.firstChild)return;
 el.innerHTML=html;railCache.set(el,{html,first:el.firstChild});
}
const CONVERSION_CARD="conversao_de_reserva";
let latestRail=null;
let pendingConversion=null;
function conversionOwn(rail){return rail?.view?.teams?.find(t=>t.team===rail.team);}
function canConvert(rail){
 return !!rail&&!rail.locked&&!rail.opening&&
   canPlayCardFromView(rail.view,rail.team,CONVERSION_CARD,championDB,{opening:false});
}
function stillValidConversion(selection,rail){
 const own=conversionOwn(rail);
 return canConvert(rail)&&rail.team===selection.team&&rail.view.turn===selection.turn&&
   (!selection.discardId||(selection.discardId!==own.rotation?.cardId&&canDiscardCardForTactic(own.hand,CONVERSION_CARD,selection.discardId)));
}
async function playConversionWithTargets(playedIndex){
 const rail=latestRail;
 if(!canConvert(rail)||pendingConversion||!rail.selectCardAlly)return;
 const controller=new AbortController();
 const selection={controller,team:rail.team,turn:rail.view.turn,discardId:null};
 pendingConversion=selection;
 try{
   const own=conversionOwn(rail);
   const candidates=[...own.hand];
   const index=candidates[playedIndex]===CONVERSION_CARD?playedIndex:candidates.indexOf(CONVERSION_CARD);
   if(index<0)return;
   candidates.splice(index,1);
   const discard=await selectTargetOverlay(
     candidates.filter(id=>championDB[id]&&id!==own.rotation?.cardId).map(id=>({id,name:championDB[id].name})),
     "Escolha uma carta para descartar — 1/2",
     {signal:controller.signal,variant:"discard",renderCandidate:card=>{
       const button=document.createElement("button");
       button.className="arena-cardface target-discard-card";
       button.setAttribute("aria-label","Descartar "+card.name);
       button.innerHTML=cardMarkup(card.id,{leader:card.id===own.leaderId});
       return button;
     }}
   );
   if(!discard||controller.signal.aborted)return;
   selection.discardId=discard.id;
   if(!stillValidConversion(selection,latestRail))return;
   const fieldIds=conversionOwn(latestRail).field.map(unit=>unit.id);
   const target=await latestRail.selectCardAlly(fieldIds,selection.team,{signal:controller.signal});
   if(!target||controller.signal.aborted||!stillValidConversion(selection,latestRail))return;
   if(!conversionOwn(latestRail).field.some(unit=>unit.id===target.id))return;
   // Single authoritative command; no Momentum, cards or Energy are changed
   // during either selection stage, including cancellation.
   latestRail.summon(CONVERSION_CARD,{discardId:discard.id,targetId:target.id});
 }finally{
   if(pendingConversion===selection)pendingConversion=null;
 }
}

export function renderCardRail(view,playerTeam,{opening=false,locked=false,summon,selectCardAlly}={}){
 if(!view||!playerTeam){pendingConversion?.controller.abort();latestRail=null;return;}
 latestRail={view,team:playerTeam,opening,locked,summon,selectCardAlly};
 if(pendingConversion&&!stillValidConversion(pendingConversion,latestRail))pendingConversion.controller.abort();
 const own=view.teams.find(t=>t.team===playerTeam),opp=view.teams.find(t=>t.team!==playerTeam);
 for(const [side,data] of [["player",own],["opponent",opp]]){
  const local=side==="player",banner=document.getElementById(side+"LineupBanner"),chips=document.getElementById(side+"LineupChips");
  if(!banner||!data||!chips)continue;
  banner.classList.remove("hidden");banner.setAttribute("aria-hidden","false");banner.classList.add("card-arena-rail");
  const value=view.momentum[data.team-1]||0;
  const header=banner.querySelector(".lineup-banner-title");
  if(!header.querySelector(".card-pool b")){
   header.innerHTML='<span></span><span class="card-deck-counter" title="Cartas restantes"></span><span class="card-pool" title="Momentum compartilhado"><b></b> <span></span><i></i></span>';
  }
  const setText=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
  setText(header.firstElementChild,(local?"SUA MÃO":"MÃO ADVERSÁRIA")+" · "+data.handCount+(local&&view.handCap?"/"+view.handCap:""));
  setText(header.querySelector(".card-deck-counter"),"▣ "+data.deckCount);
  setText(header.querySelector(".card-pool b"),String(value));
  setText(header.querySelector(".card-pool span"),"/ "+view.momentumCap);
  const width=(100*value/view.momentumCap)+"%";const fill=header.querySelector(".card-pool i");
  if(fill.style.width!==width)fill.style.width=width;
  chips.classList.add("card-arena-hand");
  const cardsInHand=data.hand||[];
  if(local){
   const signature=JSON.stringify([opening,data.leaderId,cardsInHand]);
   const old=railCache.get(chips);
   if(old?.signature!==signature||old.first!==chips.firstChild){
    chips.innerHTML=cardsInHand.map(id=>{
      const card=championDB[id],kind=cardKind(card),emblem=card?.subtype==="emblem",price=emblem?20:kind==="supporter"?10:kind==="champion"?15:card.cost??0;
      return '<button type="button" class="arena-cardface" data-id="'+escapeHtml(id)+'" title="'+(opening?"Entrada gratuita":"Invocar · "+price+" Momentum")+'">'+cardMarkup(id,{cost:!opening,leader:id===data.leaderId})+'</button>';
    }).join("")||'<span class="card-empty">Mão vazia</span>';
    railCache.set(chips,{signature,first:chips.firstChild});
   }
  }else setHTMLWhenChanged(chips,Array.from({length:data.handCount},()=>'<div class="arena-cardback" aria-label="Carta oculta"><span>?</span></div>').join("")||'<span class="card-empty">Mão vazia</span>');
  let active=banner.querySelector(".card-active-emblem");
  if(!active){active=document.createElement("div");active.className="card-active-emblem";banner.appendChild(active);}
  active.classList.toggle("is-filled",!!data.activeEmblem);
  if(data.activeEmblem){
   const card=championDB[data.activeEmblem];
   setHTMLWhenChanged(active,'<img src="'+escapeHtml(cardArt(data.activeEmblem))+'" alt=""><span>'+escapeHtml(card?.name||"Emblema ativo")+'</span>');
   active.onclick=()=>openCardInspection(data.activeEmblem);
  }else {setHTMLWhenChanged(active,"◇ Emblema vazio");active.onclick=null;}
  if(local){
   const cards=[...chips.querySelectorAll("button[data-id]")], count=cards.length;
   const overlap=count<=4?20:Math.min(57,20+(count-4)*10);
   const setStyle=(el,key,val)=>{if(el.style.getPropertyValue(key)!==val)el.style.setProperty(key,val);};
   setStyle(chips,"--hand-overlap",overlap+"px");
   cards.forEach((btn,i)=>{
     const id=btn.dataset.id,card=championDB[id],kind=cardKind(card),emblem=card?.subtype==="emblem",conversion=id==="conversao_de_reserva",price=cardPlayCost(card,{opening,discountAvailable:data.summonDiscountAvailable});
     const shownCost=btn.querySelector(".cardface-cost");if(shownCost)setText(shownCost,String(price));
     btn.title=kind==="tactic"?"Jogar · "+price+" Momentum":opening||price===0?"Invocar gratuitamente":"Invocar · "+price+" Momentum"+(data.summonDiscountAvailable?" (primeira invocação −10)":"");
     if(data.rotation?.cardId===id)btn.title="Reservada para Revezamento";
     if(emblem&&id===data.activeEmblem)btn.title="Este Emblema já está ativo.";
     const can=!locked&&canPlayCardFromView(view,data.team,id,championDB,{opening});
     const state=String(can);if(btn.dataset.playable!==state)btn.dataset.playable=state;
     const offset=count<=1?0:(i-(count-1)/2)/((count-1)/2);
     setStyle(btn,"--fan-angle",(offset*5).toFixed(2)+"deg");
     setStyle(btn,"--fan-y",(Math.abs(offset)*7).toFixed(1)+"px");
     setStyle(btn,"--fan-z",String(i+1));
     btn.onclick=()=>openCardInspection(id,{leader:id===data.leaderId,opening,canPlay:btn.dataset.playable==="true",playPrice:price,onPlay:conversion?()=>playConversionWithTargets(i):()=>summon(id)});
   });
  }
 }
}
