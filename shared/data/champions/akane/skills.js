import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { effectConnected } from "../../../engine/combat/effectApplication.js";
import { formatChampionName } from "../../../ui/formatters.js";
import totalBlock from "../generic/totalBlock.js";

const akaneSkills = [
  totalBlock,

  // ========================
  // Skill 1 — basic attack
  // ========================
  {
    key: "violet_slash",
    name: "Violet Slash",
    energyCost: 1,
    bf: 70,
    bleedingStacks: 1,
    contact: true,
    damageMode: "standard",
    hitVfx: "slash",
    hitVfxPalette: "violet",
    priority: 0,

    description() {
      return {
        en: `Akane unsheathes a single katana and draws it across the chosen target in one clean violet arc, the blade back at her hip before the cut is even felt. Deals physical damage and leaves them <b>Bleeding</b> for <b>${this.bleedingStacks}</b> stack(s).`,
        pt: `Akane desembainha uma única katana e a arrasta pelo alvo escolhido num único arco violeta limpo, a lâmina de volta ao quadril antes mesmo de o corte ser sentido. Causa dano físico e o deixa <b>Sangrando</b> por <b>${this.bleedingStacks}</b> acúmulo(s).`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;

      const result = new DamageEvent({
        baseDamage: (user.Attack * this.bf) / 100,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const arr = Array.isArray(result) ? result : [result];

      if (effectConnected(arr[0], "bleeding")) {
        enemy.applyStatusEffect(
          "bleeding",
          undefined,
          context,
          { sourceId: user.id },
          this.bleedingStacks,
        );
      }

      return arr;
    },
  },

  // ========================
  // Skill 2 — lifesteal
  // ========================
  {
    key: "bloodbath",
    name: "Bloodbath",
    energyCost: 2,
    lifeStealBuff: 50,
    buffDuration: 2,
    edgeDamagePercent: 18,
    baseFactorLabel() { return `+${this.edgeDamagePercent}% ATQ no primeiro golpe`; },
    baseFactorShortLabel() { return `+${this.edgeDamagePercent}% ATQ 1º golpe`; },
    priority: 0,

    description() {
      return {
        en: `The demon beneath Akane's calm surfaces to feed. For <b>${this.buffDuration}</b> turn(s) she gains <b>+${this.lifeStealBuff}%</b> <b>Life Steal</b>, every cut she lands flowing back into her as <b>HP</b>. Her first hit while the fury lasts gains bonus damage.`,
        pt: `O demônio sob a calma de Akane emerge para se alimentar. Por <b>${this.buffDuration}</b> turno(s), ela ganha <b>+${this.lifeStealBuff}%</b> de <b>Roubo de Vida</b>, e cada corte que acerta retorna como <b>HP</b>. Seu primeiro golpe durante o furor causa dano bônus.`,
      };
    },

    targetSpec: ["self"],

    resolve({ user, context = {} }) {
      user.modifyStat({
        statName: "LifeSteal",
        amount: this.lifeStealBuff,
        duration: this.buffDuration,
        context,
        statModifierSrc: user,
      });

      const edgeDamagePercent = this.edgeDamagePercent;

      user.removeHookEffects((hook) => hook.key === "bloodbath_edge");

      user.addHookEffect(
        {
          type: "buff",
          key: "bloodbath_edge",
          name: "Bloodbath",
          expiresAtTurn: context.currentTurn + this.buffDuration,
          hookScope: { onBeforeDmgDealing: "attacker" },
          onBeforeDmgDealing({ attacker }) {
            attacker.removeHookEffects((hook) => hook.key === "bloodbath_edge");

            return { bonusDamage: (attacker.Attack * edgeDamagePercent) / 100 };
          },
        },
        context,
      );

      return {
        log: {
          en: `${formatChampionName(user)} bathes in blood, gaining +${this.lifeStealBuff}% Life Steal for ${this.buffDuration} turn(s) and readying a killing edge.`,
          pt: `${formatChampionName(user)} se banha em sangue, ganhando +${this.lifeStealBuff}% de Roubo de Vida por ${this.buffDuration} turno(s) e preparando um golpe mortal.`,
        },
      };
    },
  },

  // ========================
  // Ultimate
  // ========================
  {
    key: "violet_onslaught",
    name: "Violet Onslaught",
    bf: 140,
    energyCost: 3,
    contact: true,
    damageMode: "standard",
    hitVfx: "multislash",
    hitVfxPalette: "violet",
    isUltimate: true,
    priority: 0,

    description() {
      return {
        en: `Akane draws both katanas and falls upon the chosen target in a furious, perfectly synchronized cadence, every cut and thrust flowing into the next like steps of a dance too fast to follow. Deals physical damage.`,
        pt: `Akane saca as duas katanas e desce sobre o alvo escolhido numa cadência furiosa e perfeitamente sincronizada, cada corte e estocada fluindo para o próximo como passos de uma dança rápida demais para acompanhar. Causa dano físico.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;

      const result = new DamageEvent({
        baseDamage: (user.Attack * this.bf) / 100,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      return Array.isArray(result) ? result : [result];
    },
  },
];

applyDescriptionParts(akaneSkills, {
  violet_slash: {
    flavor: {"en": "Akane unsheathes a single katana and draws it across her target in one clean violet arc.", "pt": "Akane desembainha uma única katana e traça um arco violeta antes que o corte seja sentido."}, mechanics() { return {en: `Deals physical damage equal to ${this.bf}% of Attack. On connection, applies ${this.bleedingStacks} Bleeding stack.`, pt: `Causa dano físico igual a ${this.bf}% do Ataque. Se acertar, aplica ${this.bleedingStacks} acúmulo de Sangramento.`}; }
  },
  bloodbath: {
    flavor: {"en": "The demon beneath Akane's calm surfaces to feed.", "pt": "O demônio sob a calma de Akane emerge para se alimentar."}, mechanics() { return {en: `Gain +${this.lifeStealBuff} percentage points of Life Steal for ${this.buffDuration} turns. The first hit while active gains bonus damage equal to ${this.edgeDamagePercent}% of Attack.`, pt: `Recebe +${this.lifeStealBuff} pontos percentuais de Roubo de Vida por ${this.buffDuration} turnos. O primeiro golpe durante o efeito recebe dano bônus igual a ${this.edgeDamagePercent}% do Ataque.`}; }
  },
  violet_onslaught: {
    flavor: {"en": "Both katanas move in a furious, perfectly synchronized cadence.", "pt": "As duas katanas se movem numa cadência furiosa e perfeitamente sincronizada."}, mechanics() { return {en: `Deals physical damage equal to ${this.bf}% of Attack to the chosen enemy. After resolving, discard 1 attached Energy.`, pt: `Causa dano físico igual a ${this.bf}% do Ataque ao inimigo escolhido. Após resolver, descarta 1 Energia anexada.`}; }
  }
});

export default akaneSkills;
