import { formatChampionName } from "../../../ui/formatters.js";
import { withDescriptionParts } from "../../../ui/descriptionText.js";

// DamageEvent runs both phases synchronously on the same context. Remember
// the mark consumed by this hit so its after-hook cannot immediately reapply it.
const consumedConductor = new WeakMap();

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

      She gains 1 Energy when entering the arena.`,
      pt: `Voltexz não é alguém que carrega o raio — ela é o raio, uma tempestade com forma de deusa, os cabelos se movendo como nuvens de trovoada prestes a se romper. Toda habilidade que ela lança é arrancada da própria substância dela: ela sofre <b>${this.recoilPercent}%</b> do dano base como recuo <b>Absoluto</b>, acerte ou não.

      Tudo que ela toca guarda a carga: o alvo é marcado como <b>Condutor</b> por <b>${this.conductorDuration}</b> turno(s), e o próximo golpe dela contra um <b>Condutor</b> causa dano <b>${this.conductorBonusPercent}%</b> maior, consumindo a marca.

      Ao entrar em campo, ganha 1 de Energia.`,
    };
  },
  hookScope: {
    onAfterDmgDealing: "attacker",
    onBeforeDmgDealing: "attacker",
  },

  onChampionAdded({ owner, champion }) {
    if(owner!==champion||!owner.runtime?.cardBattle)return;
    owner.runtime ??= {};
    owner.runtime.cardEnergy = (owner.runtime.cardEnergy ?? 0) + 1;
  },

  // Conductor only — the recoil lives in skills.js so a missed shot still pays it.
  onAfterDmgDealing({ attacker, defender, skill, context }) {
    if ((context.damageDepth ?? 0) > 0) return;

    const consumed = consumedConductor.get(context);
    consumedConductor.delete(context);
    if (consumed?.attacker === attacker && consumed?.defender === defender) return;
    if (!defender.alive) return;

    defender.applyStatusEffect("conductor", this.conductorDuration, context, {
      sourceSkill: skill,
    });
  },

  onBeforeDmgDealing({ attacker, defender, damage, context }) {
    consumedConductor.delete(context);
    if (!defender.hasStatusEffect?.("conductor")) return;

    consumedConductor.set(context, { attacker, defender });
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

withDescriptionParts(voltexzPassive, {"en": "Voltexz is not something that carries lightning — she is the lightning, a storm wearing the shape of a goddess.", "pt": "Voltexz não é alguém que carrega o raio — ela é o raio, uma tempestade com forma de deusa."},
  function () { return {
    en: `<b>Enters the field with 1 Energy.</b>\n\nWhenever Voltexz uses one of her three Lightning abilities, she suffers Absolute recoil equal to ${this.recoilPercent}% of its base damage, even if it misses. Direct damage marks the target as a Conductor for ${this.conductorDuration} turns. Her next hit against it deals ${this.conductorBonusPercent}% more damage and consumes the mark.`,
    pt: `<b>Entra em campo com 1 de Energia.</b>\n\nSempre que Voltexz usa uma de suas três habilidades de Relâmpago, sofre Recuo Absoluto igual a ${this.recoilPercent}% do dano-base dela, mesmo se errar. O dano direto marca o alvo como Condutor por ${this.conductorDuration} turnos. O próximo acerto dela contra ele causa ${this.conductorBonusPercent}% mais dano e consome a marca.`
  }; },
);

export default voltexzPassive;
