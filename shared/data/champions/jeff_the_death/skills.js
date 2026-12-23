import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { SkillHits } from "../../../engine/combat/SkillHits.js";
import { formatChampionName } from "../../../ui/formatters.js";
import totalBlock from "../generic/totalBlock.js";
import { deriveContext } from "../../../engine/combat/deriveContext.js";

const jeffTheDeathSkills = [
  // =========================
  // Total Block (global)
  // =========================
  totalBlock,

  // =========================
  // Special Abilities
  // =========================

  {
    key: "funeral_strike",
    name: "Funeral Strike",

    bf: 70,
    energyCost: 2,
    adjacentBF: 30,
    type: "physical",
    contact: true,
    damageMode: "piercing",
    piercingPercentage: 70, // 70% Piercing Damage
    priority: 0,

    description() {
      return {
        en: `Jeff swings like a man already dead — because he has been, more than once. Deals <b>Piercing Damage</b> (<b>${this.piercingPercentage}%</b> Piercing) to the chosen enemy. If Jeff has already died before, the strike also hits adjacent enemies for <b>30% of Attack</b> base damage each.`,
        pt: `Jeff golpeia como um homem já morto — porque já foi, mais de uma vez. Causa <b>Dano Perfurante</b> (<b>${this.piercingPercentage}%</b> Perfurante) ao inimigo escolhido. Se Jeff já morreu antes, o golpe também atinge inimigos adjacentes, com dano-base de <b>30% do Ataque</b> em cada um.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;

      user.runtime.deathCounter ??= 0;

      const results = [];

      // PRIMARY
      const primaryResult = new DamageEvent({
        baseDamage,
        mode: this.damageMode,
        piercingPercentage: this.piercingPercentage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const primaryResults = Array.isArray(primaryResult)
        ? primaryResult
        : [primaryResult];

      results.push(...primaryResults);

      // No death stacks, so the effect ends here.
      if (user.runtime.deathCounter <= 0) return results;

      const adjacentEnemies =
        (context.getAdjacentChampions(enemy) || []).filter(unit => unit.alive);

      // Deal damage to each adjacent enemy.
      for (const adjacentEnemy of adjacentEnemies) {
        const result = new DamageEvent({
          baseDamage: user.Attack * this.adjacentBF / 100,
          mode: this.damageMode,
          piercingPercentage: this.piercingPercentage,
          attacker: user,
          defender: adjacentEnemy,
          skill: this,
          type: "physical",
          context,
          allChampions: context?.allChampions,
        }).execute();

        const adjacentResults = Array.isArray(result)
          ? result
          : [result];

        results.push(...adjacentResults);
      }

      return results;
    },
  },

  {
    key: "deaths_embrace",
    name: "Death's Embrace",

    bf: 40,
    energyCost: 2,
    type: "magical",
    damageMode: "standard",

    markDuration: 2,
    punishPercent: 0.2,

    contact: false,
    priority: 1,

    hits: [
      {
        id: "punish",
        type: "magical",
        contact: false,
        damageMode: "absolute",
      },
    ],

    description() {
      return {
        en: `Death picks a name and waits to see if it holds. Deals damage to the chosen target and marks them for <b>${this.markDuration}</b> turn(s). The target takes absolute damage equal to <b>${this.punishPercent * 100}%</b> of their current HP at the start of each turn.`,
        pt: `A Morte escolhe um nome e espera para ver se ele se confirma. Causa dano ao alvo escolhido e o marca por <b>${this.markDuration}</b> turno(s). O alvo sofre dano absoluto igual a <b>${this.punishPercent * 100}%</b> do seu HP atual no início de cada turno.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;

      const damageResult = new DamageEvent({
        baseDamage,
        mode: this.damageMode,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const mainDamage = Array.isArray(damageResult) ? damageResult[0] : damageResult;
      if (!mainDamage?.landed || !enemy.alive) return damageResult;

      const skill = this;
      const punishPercent = this.punishPercent;

      enemy.runtime.hookEffects ??= [];

      const effect = {
        type: "debuff",
        key: "deaths_embrace_mark",
        subtypes: ["dot", "magical"],
        expiresAtTurn:
          context.currentTurn + this.markDuration,

        onRemoved({owner}) { owner.runtime.markedByDeathsEmbrace = false; },
        onTurnStart({ owner, context }) {
          if (!owner.runtime.markedByDeathsEmbrace) return;

          // The purge drops this hook right after its last tick, so the mark
          // has to clear itself here or its VFX would never come off.
          if (this.expiresAtTurn <= context.currentTurn) {
            owner.runtime.markedByDeathsEmbrace = false;
          }

          const punishDamage = owner.HP * punishPercent;
          const dotContext = deriveContext(context, {
            isDot: true,
            dotSourceId: user.id,
            dotSourceTeam: user.team,
          });

          const result = SkillHits.run(skill, "punish", {
            user: null,
            target: owner,
            baseDamage: punishDamage,
            context: dotContext,
          });

          if (result?.immune) {
            return {
              log: {
                en: `${formatChampionName(
                  owner,
                )} is immune to Death's Embrace damage!`,
                pt: `${formatChampionName(
                  owner,
                )} é imune ao dano de Abraço da Morte!`,
              },
            };
          }

          return {
            log: {
              en: `${formatChampionName(
                owner,
              )} takes ${
                result?.totalDamage ?? punishDamage
              } <b>Death's Embrace</b> damage.`,
              pt: `${formatChampionName(
                owner,
              )} sofre ${
                result?.totalDamage ?? punishDamage
              } de dano de <b>Abraço da Morte</b>.`,
            },
          };
        },
      };
      // Refresh instead of stacking identical marks; prevented applications
      // leave the existing effect intact.
      if (enemy.addHookEffect(effect, context)) {
        enemy.runtime.hookEffects = enemy.runtime.hookEffects.filter(h => h.key !== effect.key || h === effect);
        enemy.runtime.markedByDeathsEmbrace = true;
      }

      return damageResult;
    },
  },

  {
    key: "deaths_inevitability",
    name: "Death's Inevitability",

    bf: 50,
    energyCost: 3,
    type: "magical",

    contact: false,
    damageMode: "standard",

    isUltimate: true,

    priority: 0,

    threshold: 0.25,

    description() {
      return {
        en: `Some verdicts don't wait for a killing blow — Jeff has already signed this one. Deals moderate damage to the chosen target and marks them for death. At the start of the next turn, if the target is at or below <b>${this.threshold * 100}%</b> of maximum HP, Death claims them.`,
        pt: `Alguns vereditos não esperam pelo golpe final — Jeff já assinou este. Causa dano moderado ao alvo escolhido e o marca para morrer. No início do próximo turno, se o alvo estiver com <b>${this.threshold * 100}%</b> ou menos de seu HP máximo, a Morte o reivindica.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;

      const damageResult = new DamageEvent({
        baseDamage,
        mode: this.damageMode,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const mainDamage = Array.isArray(damageResult) ? damageResult[0] : damageResult;
      if (!mainDamage?.landed || !enemy.alive) return damageResult;
      const threshold = this.threshold;
      const triggerTurn =
        (context.currentTurn ?? 0) + 1;

      // Internal hook for the inevitable execution.
      const hook = {
        type: "debuff",
        key: "death_claim_execution",
        group: "deathClaim",
        triggerTurn,
        expiresAtTurn: triggerTurn,
        onRemoved({owner}) { owner.runtime.markedByDeathsInevitability = false; },

        priority: -999,

        onTurnStart({ owner, context }) {
          if (!owner.alive) {
            owner.runtime.markedByDeathsInevitability = false;

            owner.runtime.hookEffects =
              owner.runtime.hookEffects.filter(
                (effect) =>
                  effect.key !== "death_claim_execution",
              );

            return;
          }

          // Check only once, at the start of the following turn.
          if (context.currentTurn !== this.triggerTurn) return;

          if (owner.HP / owner.maxHP > threshold) {
            owner.runtime.markedByDeathsInevitability = false;
            return;
          }

          owner.runtime.deathClaimTriggered = true;

          owner.HP = 0;
          owner.alive = false;

          // Clear immediately upon execution.
          owner.runtime.markedByDeathsInevitability = false;

          owner.runtime.hookEffects = owner.runtime.hookEffects.filter(
            (effect) => effect.key !== "death_claim_execution",
          );

          context.registerDialog({
            message: {
              en: `Death claims ${formatChampionName(owner)}!`,
              pt: `A Morte reivindica ${formatChampionName(owner)}!`,
            },
            sourceId: owner.id,
            targetId: owner.id,
          });

          return {
            log: {
              en: `<b>Death's Inevitability</b> claims ${formatChampionName(owner)}.`,
              pt: `<b>Inevitabilidade da Morte</b> reivindica ${formatChampionName(owner)}.`,
            },
          };
        },

        onTurnEnd({ owner, context }) {
          // If the execution did not trigger, the mark expires
          // at the end of the same turn.
          if (context.currentTurn !== this.triggerTurn) return;

          owner.runtime.markedByDeathsInevitability = false;
        },
      };

      enemy.runtime.hookEffects ??= [];
      if (enemy.addHookEffect(hook, context)) {
        enemy.runtime.hookEffects = enemy.runtime.hookEffects.filter(effect => effect.key !== hook.key || effect === hook);
        enemy.runtime.markedByDeathsInevitability = true;
      }

      return damageResult;
    },
  },
];

applyDescriptionParts(jeffTheDeathSkills, {
  funeral_strike: {
    flavor: {en:"Jeff swings like a man already dead — because he has been, more than once.",pt:"Jeff golpeia como um homem já morto — porque já foi, mais de uma vez."},
    mechanics(){return {en:`Deals physical damage equal to ${this.bf}% of Attack, ignoring ${this.piercingPercentage}% of Defense. If Jeff has died before, also hits adjacent enemies for ${this.adjacentBF}% of Attack each with the same piercing.`,pt:`Causa dano físico igual a ${this.bf}% do Ataque, ignorando ${this.piercingPercentage}% da Defesa. Se Jeff já morreu antes, atinge também os inimigos adjacentes com ${this.adjacentBF}% do Ataque em cada um, com a mesma perfuração.`};}
  },
  deaths_embrace: {
    flavor: {en:"Death picks a name and waits to see if it holds.",pt:"A Morte escolhe um nome e espera para ver se ele se confirma."},
    mechanics(){return {en:`Deals magical damage equal to ${this.bf}% of Attack. On a hit, marks the target for ${this.markDuration} turns; at each subsequent turn start, it takes Absolute damage equal to ${this.punishPercent*100}% of its current HP. Reapplication refreshes the mark instead of stacking.`,pt:`Causa dano mágico igual a ${this.bf}% do Ataque. Se acertar, marca o alvo por ${this.markDuration} turnos; no início de cada turno subsequente, ele sofre dano Absoluto igual a ${this.punishPercent*100}% do HP atual. Reaplicar renova a marca em vez de acumulá-la.`};}
  },
  deaths_inevitability: {
    flavor: {en:"Some verdicts don't wait for a killing blow — Jeff has already signed this one.",pt:"Alguns vereditos não esperam pelo golpe final — Jeff já assinou este."},
    mechanics(){return {en:`Deals magical damage equal to ${this.bf}% of Attack. On a hit, marks the target. At the start of the next turn, if its HP is at or below ${this.threshold*100}% of Max HP, executes it. The mark expires after the check.`,pt:`Causa dano mágico igual a ${this.bf}% do Ataque. Se acertar, marca o alvo. No início do próximo turno, se o HP dele estiver em ${this.threshold*100}% ou menos do HP Máximo, executa-o. A marca expira após essa verificação.`};}
  }
});
export default jeffTheDeathSkills;
