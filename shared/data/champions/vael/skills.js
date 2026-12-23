import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import totalBlock from "../generic/totalBlock.js";

const vaelSkills = [
  // ========================
  // Total Block (global)
  // ========================
  totalBlock,

  // ========================
  // Special Abilities
  // ========================
  {
    key: "instantaneous_slash",
    energyCost: 1,    name: "Instantaneous Slash",
    bf: 65,
    contact: true,
    damageMode: "standard",
    hitVfx: "slash",
    priority: 0,

    description() {
      return {
        en: `Vael flashes forward in a swift slash, dealing damage to the enemy with a chance to land a critical hit.`,
        pt: `Vael avança num lampejo veloz, causando dano ao inimigo com chance de desferir um acerto crítico.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;

      return new DamageEvent({
        baseDamage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();
    },
  },

  {
    key: "piercing_lunge",
    energyCost: 2,    name: "Piercing Lunge",
    bfPrimary: 55,
    bfSecondary: 60,
    baseFactorLabel() { return `${this.bfPrimary}% ATQ + ${this.bfSecondary}% ATQ adjacente`; },
    baseFactorShortLabel() { return `${this.bfPrimary}% + ${this.bfSecondary}% adj.`; },
    contact: true,
    damageMode: "standard",
    priority: 0,

    description() {
      return {
        en: `Vael lunges through the chosen target with a swift, non-critical strike. The enemy to the target's left is struck as well, if one exists, as a guaranteed critical hit.`,
        pt: `Vael investe através do alvo escolhido com um golpe veloz sem chance de crítico. O inimigo à esquerda do alvo também é atingido, se houver um, com um acerto crítico garantido.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [primary] = targets;

      const baseDamage = (user.Attack * this.bfPrimary) / 100;
      const results = [];

      const primaryResult = new DamageEvent({
        baseDamage,
        attacker: user,
        defender: primary,
        skill: this,
        type: "physical",
        context,
        critOptions: { disable: true },
        allChampions: context?.allChampions,
      }).execute();

      const primaryResults = Array.isArray(primaryResult)
        ? primaryResult
        : [primaryResult];
      results.push(...primaryResults);

      const [secondaryTarget] = context.getAdjacentChampions(primary, {
        side: "left",
      });

      if (!secondaryTarget) return results;

      const secondaryResult = new DamageEvent({
        baseDamage: (user.Attack * this.bfSecondary) / 100,
        attacker: user,
        defender: secondaryTarget,
        skill: this,
        type: "physical",
        context,
        critOptions: { force: true },
        allChampions: context?.allChampions,
      }).execute();

      const secondaryResults = Array.isArray(secondaryResult)
        ? secondaryResult
        : [secondaryResult];
      results.push(...secondaryResults);

      return results;
    },
  },

  {
    key: "verdict_of_the_silent_edge",
    energyCost: 3,    name: "Verdict of the Silent Edge",
    bf: 145,
    contact: true,
    damageMode: "standard",
    hitVfx: "multislash",

    isUltimate: true,
    momentumCost: 55,
    priority: 0,
    killScoreBonus: 2,
    criticalLoss: 25,

    loseCritical(user, context) {
      const change = user.modifyStat({
        statName: "Critical",
        amount: -Math.min(this.criticalLoss, Math.max(0, user.Critical)),
        isPermanent: true,
        context,
        statModifierSrc: user,
      });
      const loss = -(change?.appliedAmount ?? 0);
      if (loss > 0) context?.registerDialog?.({
        message: {
          en: `Vael permanently loses ${loss} percentage points of Critical.`,
          pt: `Vael perde permanentemente ${loss} pontos percentuais de Crítico.`,
        },
        sourceId: user.id,
        targetId: user.id,
        timing: "post",
        endOfAction: true,
      });
    },

    onBlindMiss({ user, context }) {
      this.loseCritical(user, context);
    },

    description() {
      return {
        en: `Vael delivers a devastating strike with his silent blade, dealing massive damage to the chosen target. If this attack kills the target, Vael scores <b>${this.killScoreBonus}</b> bonus points. After resolving, Vael permanently loses ${this.criticalLoss} percentage points of Critical (minimum 0%), even if the hit misses.`,
        pt: `Vael desfere um golpe devastador com sua lâmina silenciosa, causando dano massivo ao alvo escolhido. Se esse ataque matar o alvo, Vael marca <b>${this.killScoreBonus}</b> pontos extras. Após resolver, Vael perde permanentemente ${this.criticalLoss} pontos percentuais de Crítico (mínimo de 0%), mesmo se o golpe errar.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;

      const result = new DamageEvent({
        baseDamage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      // Only the strike on the chosen target counts: `result` also carries
      // reflect/thorns entries, which are aimed back at Vael.
      const results = Array.isArray(result) ? result : [result];
      const didKill = results.some(
        (entry) => entry?.targetId === enemy.id && entry?.killed,
      );

      if (didKill) {
        context.registerScore({
          amount: this.killScoreBonus,
          scoringSlot: user.team - 1,
          reason: "verdict_of_the_silent_edge",
          sourceId: user.id,
        });
      }

      // Resolve all damage and on-critical-hit hooks first, then pay the
      // permanent loss (only the Critical currently available can be lost).
      this.loseCritical(user, context);

      return result;
    },
  },
];

applyDescriptionParts(vaelSkills, {
  instantaneous_slash: {
    flavor: { en: "Vael crosses the distance in a flash, leaving only the cut behind.", pt: "Vael cruza a distância num lampejo, deixando para trás apenas o corte." },
    mechanics: { en: "Deals physical damage equal to 65% of Attack to the chosen enemy. The hit can critically strike normally.", pt: "Causa dano físico igual a 65% do Ataque ao inimigo escolhido. O golpe pode causar crítico normalmente." },
  },
  piercing_lunge: {
    flavor: { en: "Vael's blade passes through the chosen foe and catches the enemy beside them.", pt: "A lâmina de Vael atravessa o inimigo escolhido e alcança quem está ao lado." },
    mechanics() { return { en: `Deals ${this.bfPrimary}% of Attack as physical damage to the chosen enemy; this hit cannot critically strike. The enemy immediately to that target's left takes ${this.bfSecondary}% of Attack as physical damage and is critically hit if present.`, pt: `Causa dano físico igual a ${this.bfPrimary}% do Ataque ao inimigo escolhido; esse acerto não pode ser crítico. O inimigo imediatamente à esquerda do alvo recebe dano físico igual a ${this.bfSecondary}% do Ataque e sofre um crítico garantido, se estiver presente.` }; },
  },
  verdict_of_the_silent_edge: {
    flavor: { en: "Vael's silent blade delivers a verdict that can turn a kill into momentum on the scoreboard.", pt: "A lâmina silenciosa de Vael dá um veredito capaz de transformar uma morte em pontos no placar." },
    mechanics() { return { en: `Deals physical damage equal to ${this.bf}% of Attack to the chosen enemy. If this hit kills the target, score ${this.killScoreBonus} additional points. After resolving, Vael permanently loses ${this.criticalLoss} percentage points of Critical (minimum 0%), even if the hit misses.`, pt: `Causa dano físico igual a ${this.bf}% do Ataque ao inimigo escolhido. Se esse golpe derrotar o alvo, marque ${this.killScoreBonus} pontos adicionais. Após resolver, Vael perde permanentemente ${this.criticalLoss} pontos percentuais de Crítico (mínimo de 0%), mesmo se o golpe errar.` }; },
  },
});

export default vaelSkills;
