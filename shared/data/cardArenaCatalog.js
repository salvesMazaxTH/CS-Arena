import { championDB } from "./championDB.js";
import { ensureCombatantBasics } from "../engine/match/CardBattleState.js";
import sentinela_coral from "./supporters/sentinela_coral/index.js";
import guerreiro_igneo from "./supporters/guerreiro_igneo/index.js";
import naja_cobradora from "./supporters/naja_cobradora/index.js";
import formiga_orbital from "./supporters/formiga_orbital/index.js";
import cata_vento_ambulante from "./supporters/cata_vento_ambulante/index.js";
import dragao_lanca_aerea from "./supporters/dragao_lanca_aerea/index.js";
import dragao_filhote from "./supporters/dragao_filhote/index.js";
export const championKeys=["kai","ralia","tharox","vael","voltexz","akane","zophirox","ronan","node_sparckina_07","jeff_the_death"];
const supporters={sentinela_coral,guerreiro_igneo,naja_cobradora,formiga_orbital,cata_vento_ambulante,dragao_lanca_aerea,dragao_filhote};
const cardTactics={
  conversao_de_reserva:{name:"Conversão de Recursos",cardType:"tactic",cost:5,domains:["trevas","tormenta"],portrait:"/assets/portraits/tactics/conversao_de_reserva.png",unreleased:false,description:"Descarte 1 outra carta da sua mão. Escolha 1 combatente aliado em campo e prepare 1 Energia nele gratuitamente.",faceText:"Descarte 1 • Prepare 1 Energia."},
  emblem_fire_lord:{name:"Emblema do Senhor do Fogo",cardType:"tactic",subtype:"emblem",cost:20,domains:["furia"],portrait:"/assets/portraits/tactics/firelord-original.png",unreleased:false,emblemKey:"card_fire_lord",description:"Seus ataques de Fogo causam 20 de dano bônus. Sem requisito de campo.",faceText:"Ataques de Fogo: +20 dano."},
  emblem_rising_inferno:{name:"Emblema do Inferno Ascendente",cardType:"tactic",subtype:"emblem",cost:20,domains:["furia"],portrait:"/assets/portraits/tactics/emblem_rising_inferno.webp",unreleased:false,emblemKey:"card_rising_inferno",description:"Enquanto você controlar 2 ou mais combatentes de Fúria, seus ataques de Fogo contra inimigos Queimando causam dano bônus igual a 15% da Vida máxima do alvo.",faceText:"2 Fúria • Fogo contra Queimando: +15% Vida máxima."},
};
const tacticFlavor={
 conversao_de_reserva:{en:"A resource held in reserve becomes a new spark in an ally.",pt:"Um recurso guardado na reserva se torna uma nova centelha em um aliado."},
 emblem_fire_lord:{en:"The Fire Lord's seal lends its heat to every flame.",pt:"O selo do Senhor do Fogo empresta seu calor a cada chama."},
 emblem_rising_inferno:{en:"When fury gathers, a single ember becomes an inferno.",pt:"Quando a fúria se reúne, uma única brasa se torna um inferno."},
};
for(const [id,card] of Object.entries(cardTactics)){
 card.mechanicsDescription=card.description;
 card.flavorText=tacticFlavor[id];
}
export function makeCardArenaCatalog(){
 const cards={};
 for(const key of championKeys){
   const base=championDB[key];if(!base||base.unreleased)continue;
   let skills=ensureCombatantBasics(base.skills,key==="voltexz"?"basic_shot":"basic_strike");
   if(key==="voltexz")skills[0]={...skills[0],type:"magical",element:"lightning"};
   cards[key]={...base,skills,cardType:"champion"};
 }
 for(const [key,base] of Object.entries(supporters)){
   const skills=ensureCombatantBasics(base.skills,key==="cata_vento_ambulante"?"basic_shot":"basic_strike");
   if(key==="guerreiro_igneo")skills[0]={...skills[0],element:"fire"};
   cards[key]={...base,skills,cardType:"supporter"};
 }
 return {...cards,...cardTactics};
}
export function cardArenaDecks(catalog){
 return [{id:"starter_arena",name:"Primeira Legião",leaderId:"ronan",domains:["furia","tormenta"],champions:["kai","ralia","vael","voltexz","akane","ronan","node_sparckina_07","guerreiro_igneo","formiga_orbital","cata_vento_ambulante","dragao_lanca_aerea","dragao_filhote","conversao_de_reserva","emblem_fire_lord","emblem_rising_inferno"].filter(id=>catalog[id]),emblems:[]}];
}
