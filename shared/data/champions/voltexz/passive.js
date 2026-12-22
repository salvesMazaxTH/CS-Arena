import { formatChampionName } from "../../../ui/formatters.js";
import { withDescriptionParts } from "../../../ui/descriptionText.js";

const voltexzPassive = {
  key: "unstable_overcharge",
  name: "Unstable Overcharge",
  recoilPercent: 8,
  conductorDuration: 2,
  conductorBonusPercent: 15,

  hits: [
    {
      id: "recoil",
      label: { en: "Recoil (Unstable Overcharge)", pt: "Recuo (Unstable Overcharge)" },
      type: "magical",
      contact: false,
      damageMode: "absolute",
      suppressLog: true,
    },
  ],
  description() {
    return {
      en: `Voltexz is not something that carries lightning — she is the lightning, a storm wearing the shape of a goddess, her hair drifting like thunderheads about to break. Every skill she throws is torn out of her own substance: she takes <b>${this.recoilPercent}%</b> of its base damage as <b>Absolute</b> recoil, whether it lands or not.

      Everything she touches keeps the charge: the target is marked as a <b>Conductor</b> for <b>${this.conductorDuration}</b> turn(s), and her next strike against a <b>Conductor</b> deals <b>${this.conductorBonusPercent}%</b> increased damage, consuming the mark.

      She gains 1 Energy when entering the arena. After resolving <b>Cataclysmic Discharge</b>, she discards 2 of her own Energy.`,
      pt: `Voltexz não é alguém que carrega o raio — ela é o raio, uma tempestade com forma de deusa, os cabelos se movendo como nuvens de trovoada prestes a se romper. Toda habilidade que ela lança é arrancada da própria substância dela: ela sofre <b>${this.recoilPercent}%</b> do dano base como recuo <b>Absoluto</b>, acerte ou não.

      Tudo que ela toca guarda a carga: o alvo é marcado como <b>Condutor</b> por <b>${this.conductorDuration}</b> turno(s), e o próximo golpe dela contra um <b>Condutor</b> causa dano <b>${this.conductorBonusPercent}%</b> maior, consumindo a marca.

      Ao entrar em campo, ganha 1 de Energia. Após resolver <b>Cataclysmic Discharge</b>, descarta 2 de Energia própria.`,
    };
  },
  hookScope: {
    onAfterDmgDealing: "attacker",
    onBeforeDmgDealing: "attacker",
    onActionResolved: "actionSource",
  },

  onChampionAdded({ owner, champion }) {
    if(owner!==champion||!owner.runtime?.cardBattle)return;
    owner.runtime ??= {};
    owner.runtime.cardEnergy = (owner.runtime.cardEnergy ?? 0) + 1;
  },

  onActionResolved({ owner, actionSource, skill }) {
    if (actionSource !== owner || skill?.key !== "cataclysmic_discharge") return;

    owner.runtime ??= {};
    const energy = Math.max(0, Number(owner.runtime.cardEnergy) || 0);
    const discarded = Math.min(2, energy);
    if (discarded === 0) return;

    owner.runtime.cardEnergy = energy - discarded;
    return {
      log: {
        en: `${formatChampionName(owner)} discards ${discarded} Energy after resolving <b>Cataclysmic Discharge</b>.`,
        pt: `${formatChampionName(owner)} descarta ${discarded} de Energia após resolver <b>Cataclysmic Discharge</b>.`,
      },
    };
  },

  // Conductor only — the recoil lives in skills.js so a missed shot still pays it.
  onAfterDmgDealing({ defender, skill, context }) {
    if ((context.damageDepth ?? 0) > 0) return;

    if (defender.hasStatusEffect?.("conductor")) {
      defender.removeStatusEffect("conductor");
      return;
    }

    defender.applyStatusEffect("conductor", this.conductorDuration, context, {
      sourceSkill: skill,
    });
  },

  onBeforeDmgDealing({ attacker, defender, damage, context }) {
    if (!defender.hasStatusEffect?.("conductor")) return;

    const bonusDamage = (damage * this.conductorBonusPercent) / 100;

    defender.removeStatusEffect("conductor");

    context.registerDialog({
      message: {
        en: `${formatChampionName(defender)} was consumed by <b>"Conductor"</b>!`,
        pt: `${formatChampionName(defender)} foi consumido pelo <b>"Condutor"</b>!`,
      },
      sourceId: attacker.id,
      targetId: defender.id,
      duration: 1000,
      timing: "post",
    });

    return {
      damage: damage + bonusDamage,
      log: {
        en: `⚡ HIT! ${formatChampionName(attacker)} discharges through the Conductor on ${formatChampionName(defender)} (+${this.conductorBonusPercent}% damage)!`,
        pt: `⚡ ACERTO! ${formatChampionName(attacker)} descarrega através do Condutor em ${formatChampionName(defender)} (+${this.conductorBonusPercent}% de dano)!`,
      },
    };
  },
};

withDescriptionParts(voltexzPassive,
  { en: "Every cast tears a little more of the storm from Voltexz, while each foe she strikes stores a charge for her next attack.", pt: "Cada habilidade arranca um pouco mais da tempestade de Voltexz, enquanto cada inimigo atingido guarda uma carga para o próximo ataque dela." },
  function () { return { en: `Whenever Voltexz uses a skill, she takes Absolute recoil equal to ${this.recoilPercent}% of its base damage, even if it misses. The direct damage marks its target as Conductor for ${this.conductorDuration} turns; her next hit against that target deals ${this.conductorBonusPercent}% more damage and consumes the mark. She enters the field with 1 Energy. After Cataclysmic Discharge resolves, she discards up to 2 remaining Energy.`, pt: `Sempre que Voltexz usa uma habilidade, sofre Recuo Absoluto igual a ${this.recoilPercent}% do dano-base dela, mesmo se errar. O dano direto marca o alvo como Condutor por ${this.conductorDuration} turnos; o próximo acerto dela contra ele causa ${this.conductorBonusPercent}% mais dano e consome a marca. Ela entra em campo com 1 Energia. Depois que Cataclysmic Discharge resolve, descarta até 2 Energias restantes.` }; },
);

export default voltexzPassive;
