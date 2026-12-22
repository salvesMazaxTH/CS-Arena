import { hasElement } from "../../engine/combat/elements.js";
const ally=(unit,owner)=>unit?.alive&&unit.team===owner?.team;
const countFury=(owner,context)=>Array.from(context?.allChampions?.values?.()??[]).filter(c=>ally(c,owner)&&c.domains?.includes("furia")).length;
export const CARD_ARENA_EMBLEMS=[
  {key:"card_fire_lord",name:"Emblema do Senhor do Fogo",onBeforeDmgDealing({attacker,element,owner}){if(ally(attacker,owner)&&hasElement(element,"fire"))return {bonusDamage:20};}},
  {key:"card_rising_inferno",name:"Emblema do Inferno Ascendente",onBeforeDmgDealing({attacker,defender,element,owner,context}){if(ally(attacker,owner)&&hasElement(element,"fire")&&defender?.hasStatusEffect("burning")&&countFury(owner,context)>=2)return {bonusDamage:Math.floor(defender.maxHP*.15)};}},
];
