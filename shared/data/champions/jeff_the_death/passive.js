import { formatChampionName } from "../../../ui/formatters.js";
import { withDescriptionParts } from "../../../ui/descriptionText.js";

const passive = {
  key: "the_jeff_does_not_end",
  name: "The Jeff Does Not End",
  otherDeathBuffPercent: 5,
  description(champion) {
    const count = champion?.runtime?.deathCounter ?? 0;
    const otherCount = champion?.runtime?.otherDeathCounter ?? 0;
    return {
      en: `When Jeff dies, his card returns to the top of your deck. He loses his attached Energy and must be summoned again as normal. For each of his own deaths (up to 2), he permanently gains <b>+15% of base Attack and Defense</b> when summoned again. Whenever another combatant (ally or enemy) dies while Jeff is in battle, he gains <b>+${this.otherDeathBuffPercent}% of base Attack and Defense</b> permanently, even after leaving the field. His own death does not trigger this second bonus. <b>Own deaths: ${count}/2. Other deaths: ${otherCount}.</b>`,
      pt: `Quando Jeff morre, sua carta retorna ao topo do seu baralho. Perde todas as Energias anexadas e precisa ser invocado novamente normalmente. Para cada morte própria (até 2), ganha <b>+15% do Ataque e da Defesa base</b> permanentemente ao ser invocado novamente. Sempre que outro combatente (aliado ou inimigo) morre enquanto Jeff está em combate, ele ganha <b>+${this.otherDeathBuffPercent}% do Ataque e da Defesa base</b> permanentemente, mesmo após sair de campo. A própria morte não dispara este segundo bônus. <b>Mortes próprias: ${count}/2. Mortes alheias: ${otherCount}.</b>`,
    };
  },
  hookScope:{onChampionAdded:"champion"},
  onChampionAdded({owner, context}) {
    if (!owner.runtime?.cardBattle || owner.runtime.jeffDeathBuffApplied) return;
    owner.runtime.jeffDeathBuffApplied = true;
    const count = Math.min(2, owner.runtime.deathCounter ?? 0);
    for (const statName of ["Attack","Defense"]) {
      if (count > 0) owner.modifyStat({statName, amount:15*count, isPermanent:true,isPercent:true,context});
      // Restore the same rounded modifier per death; aggregation could change Defense rounding.
      for (let i = 0; i < (owner.runtime.otherDeathCounter ?? 0); i++) {
        owner.modifyStat({statName,amount:this.otherDeathBuffPercent,isPermanent:true,isPercent:true,context});
      }
    }
  },
  onChampionDeath({owner,deadChampion,context}) {
    if (!owner.runtime?.cardBattle || !deadChampion) return;
    if (deadChampion !== owner) {
      if (!owner.alive) return;
      owner.runtime.otherDeathCounter = (owner.runtime.otherDeathCounter ?? 0) + 1;
      for (const statName of ["Attack","Defense"]) {
        owner.modifyStat({statName,amount:this.otherDeathBuffPercent,isPermanent:true,isPercent:true,context});
      }
      return;
    }
    if (!owner.runtime?.returnedToDeckOnDeath || !context?.registerDialog) return;
    context.registerDialog({
      message:{
        en:`${formatChampionName(owner)} returns to the top of the deck. Death does not end.`,
        pt:`${formatChampionName(owner)} retorna ao topo do baralho. A Morte não acaba.`,
      },
      sourceId:owner.id,targetId:null,
    });
  },
};
withDescriptionParts(passive, {
  en: "Death does not attend its own funeral.",
  pt: "A Morte não comparece ao próprio funeral.",
}, passive.description);

export default passive;
