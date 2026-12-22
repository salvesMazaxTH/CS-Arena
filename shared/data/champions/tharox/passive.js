import { formatChampionName } from "../../../ui/formatters.js";
import { HealEvent } from "../../../engine/combat/HealEvent.js";
import { resolveText } from "../../../i18n/locale.js";
import { withDescriptionParts } from "../../../ui/descriptionText.js";

const tharoxPassive = {
  key: "unyielding_mass",
  name: "Unyielding Mass",
  stacksNeeded: 3,
  defBonus: 15,
  healingPerMaxHP: 0.015,
  defensePerHealingStep: 75,
  shieldPercentage: 0.05,
  sustainHpThreshold: 0.70,
  description() {
    return {
      en: `Whenever Tharox is struck, he gains <b>1</b> Inertia stack. At <b>${this.stacksNeeded}</b>, consume them and gain +<b>${this.defBonus}</b> permanent <b>Defense</b>. If his <b>HP</b> is at <b>${this.sustainHpThreshold * 100}%</b> or below, he additionally heals for <b>${this.healingPerMaxHP * 100}%</b> of his <b>Max HP</b> for every <b>${this.defensePerHealingStep}</b> <b>Defense</b> he has and gains a shield equivalent to <b>${this.shieldPercentage * 100}%</b> of his <b>Max HP</b>.`,
      pt: `Sempre que é golpeado, Tharox ganha <b>1</b> acúmulo de Inércia. Ao atingir <b>${this.stacksNeeded}</b>, ele os consome e ganha +<b>${this.defBonus}</b> de <b>Defesa</b> permanente. Se seu <b>HP</b> estiver em <b>${this.sustainHpThreshold * 100}%</b> ou menos, ele também se cura em <b>${this.healingPerMaxHP * 100}%</b> de seu <b>HP Máximo</b> para cada <b>${this.defensePerHealingStep}</b> de <b>Defesa</b> que possui e ganha um escudo equivalente a <b>${this.shieldPercentage * 100}%</b> de seu <b>HP Máximo</b>.`,
    };
  },

  hookScope: {
    onAfterDmgTaking: "defender",
    onActionResolved: "actionSource",
  },

  onActionResolved({ owner, actionSource, skill, context }) {
    if (actionSource !== owner || skill?.key !== "apotheosis_of_the_monolith") return;

    owner.runtime ??= {};
    const energy = Math.max(0, Number(owner.runtime.cardEnergy) || 0);
    const discarded = Math.min(1, energy);
    if (discarded === 0) return;

    owner.runtime.cardEnergy = energy - discarded;
    context?.registerResourceChange({
      target: owner,
      amount: -discarded,
      sourceId: owner.id,
      resourceType: "energy",
    });
    return {
      log: {
        en: `${formatChampionName(owner)} discards ${discarded} Energy after resolving <b>Apotheosis of the Monolith</b>.`,
        pt: `${formatChampionName(owner)} descarta ${discarded} de Energia após resolver <b>Apoteose do Monólito</b>.`,
      },
    };
  },

  onAfterDmgTaking({ attacker, owner, actualDmg, context }) {
    if (!(actualDmg > 0) || attacker === owner) return;

    owner.runtime.tharoxLastHitTurn = context.currentTurn;

    owner.runtime.tharoxInerciaStacks =
      (owner.runtime.tharoxInerciaStacks || 0) + 1;

    if (owner.runtime.tharoxInerciaStacks < this.stacksNeeded) {
      return {
        log: {
          en: `<b>[Passive - Unyielding Mass]</b> ${formatChampionName(owner)} gained Inertia (${owner.runtime.tharoxInerciaStacks}/${this.stacksNeeded}).`,
          pt: `<b>[Passiva - Unyielding Mass]</b> ${formatChampionName(owner)} ganhou Inércia (${owner.runtime.tharoxInerciaStacks}/${this.stacksNeeded}).`,
        },
      };
    }

    owner.runtime.tharoxInerciaStacks = 0;

    const statResult = owner.modifyStat({
      statName: "Defense",
      amount: this.defBonus,
      context,
      isPermanent: true,
    });

    const ownerName = formatChampionName(owner);
    const log = {
      en: `<b>[Passive - Unyielding Mass]</b> ${ownerName} consumed ${this.stacksNeeded} Inertia and gained +${this.defBonus} permanent Defense! (Defense: ${owner.Defense}).`,
      pt: `<b>[Passiva - Unyielding Mass]</b> ${ownerName} consumiu ${this.stacksNeeded} de Inércia e ganhou +${this.defBonus} de Defesa permanente! (Defesa: ${owner.Defense}).`,
    };

    if (owner.HP / owner.maxHP <= this.sustainHpThreshold) {
      const defenseMultipliers = Math.floor(owner.Defense / this.defensePerHealingStep);
      const healingAmount =
        owner.maxHP * this.healingPerMaxHP * defenseMultipliers;

      if (healingAmount > 0) {
        new HealEvent({
          target: owner,
          amount: healingAmount,
          context,
          source: owner,
        }).execute();

        const healed = Math.floor(healingAmount);
        const percent = this.healingPerMaxHP * 100;
        log.en += `\nHealed ${healed} HP (${defenseMultipliers} × ${percent}% of Max HP).`;
        log.pt += `\nCurou ${healed} de HP (${defenseMultipliers} × ${percent}% do HP Máximo).`;
      }

      const shieldAmount = owner.maxHP * this.shieldPercentage;
      owner.addShield(shieldAmount, 0, context, "regular");

      log.en += `\nGained a shield of ${Math.floor(shieldAmount)} HP.`;
      log.pt += `\nGanhou um Escudo de ${Math.floor(shieldAmount)} de HP.`;
    }

    if (statResult?.log) {
      log.en += `\n${resolveText(statResult.log, "en")}`;
      log.pt += `\n${resolveText(statResult.log, "pt")}`;
    }

    return { log };
  },

  onTurnEnd({ owner, context }) {
    if (context.currentTurn !== owner.runtime.lastTauntTurn) {
      owner.runtime.tauntStreak = 0;
    }
  },
};

withDescriptionParts(tharoxPassive,
  { en: "Every blow adds weight to Tharox's resolve; when his Inertia peaks, the Monolith makes him harder to move.", pt: "Cada golpe aumenta a determinação de Tharox; quando a Inércia chega ao limite, o Monólito o torna ainda mais difícil de derrubar." },
  function () { return { en: `Whenever Tharox takes damage, gain 1 Inertia. At ${this.stacksNeeded} stacks, consume them for +${this.defBonus} permanent Defense. If his HP is at or below ${this.sustainHpThreshold * 100}%, also heal ${this.healingPerMaxHP * 100}% of Max HP per ${this.defensePerHealingStep} Defense and gain a shield equal to ${this.shieldPercentage * 100}% of Max HP.`, pt: `Sempre que Tharox sofre dano, ganha 1 de Inércia. Com ${this.stacksNeeded} acúmulos, consome-os para receber +${this.defBonus} de Defesa permanente. Se o HP estiver em ${this.sustainHpThreshold * 100}% ou menos, também recupera ${this.healingPerMaxHP * 100}% do HP Máximo por cada ${this.defensePerHealingStep} de Defesa e ganha um Escudo igual a ${this.shieldPercentage * 100}% do HP Máximo.` }; },
);

export default tharoxPassive;
