import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { SkillHits } from "../../../engine/combat/SkillHits.js";
import { formatChampionName } from "../../../ui/formatters.js";
import basicStrike from "../generic/basicStrike.js";
import kindledFists from "./passive.js";

const kaiSkills = [
  {
    ...basicStrike,
    element: "fire",
    hitVfx: "fire_punch",
    description() {
      return {
        en: `Kai throws a plain blow with a fist wrapped in flame, dealing <b>${this.bf}% of Attack + ${this.bonusDamage}</b> base damage. Deals physical damage.`,
        pt: `Kai desfere um golpe simples com o punho envolto em chamas, que causa <b>${this.bf}% do Ataque + ${this.bonusDamage}</b> de dano-base. Causa dano físico.`,
      };
    },
  },
  {
    key: "quick_hook",
    energyCost: 1,    name: "Quick Hook",
    bf: 60,
    contact: true,
    damageMode: "standard",
    priority: 1,
    hitVfx: "quick_fire_punch",
    // A bare hook throws only a few sparks; under Living Ember it is all flame.
    hitVfxPalette: "steel",
    livingEmberHitVfxPalette: "fire",
    description() {
      return {
        en: `Kai snaps a short hook into the chosen target before they can set their guard, dealing <b>Physical Damage</b>.`,
        pt: `Kai desfere um gancho curto no alvo escolhido antes que consiga se defender, causando <b>Dano Físico</b>.`,
      };
    },
    targetSpec: ["enemy"],
    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const baseDamage = (user.Attack * this.bf) / 100;
      // Read at hit time: the client's copy of the stance is end-of-turn state.
      const hitVfxPalette =
        user.runtime?.fireStance === "livingEmber"
          ? this.livingEmberHitVfxPalette
          : this.hitVfxPalette;
      const result = new DamageEvent({
        baseDamage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        hitVfxPalette,
        context,
        allChampions: context?.allChampions,
      }).execute();
      // Ensure targetId is set for animation targeting.
      return { ...result, targetId: enemy.id };
    },
  },

  {
    key: "living_ember_stance",
    energyCost: 1,    name: "Living Ember Stance",
    contact: false,
    damageReduction: 25,
    counterAtkDmg: 35,
    stanceDuration: 2,
    burnDuration: 2,
    priority: 2,
    element: "fire",

    hits: [
      {
        id: "counter",
        label: { en: "Living Ember Counter", pt: "Contra-ataque (Living Ember Stance)" },
        type: "physical",
        element: "fire",
        contact: true,
        damageMode: "absolute",
      },
    ],

    description() {
      return {
        en: `Kai settles into a stance that glows from the inside out, taking <b>${this.damageReduction}%</b> less damage during this turn and the next.

        Anyone who strikes him in contact is answered on the spot with <b>${this.counterAtkDmg}</b> <b>Absolute Damage</b> and left <b>Burning</b>.

        The moment Kai deals damage, the stance catches: <b>Living Ember</b> burns for <b>${this.stanceDuration}</b> turn(s), his attacks deal <b>+${kindledFists.livingEmberBonusDamage}</b> bonus damage and always apply <b>Burning</b>.`,
        pt: `Kai assume uma postura que brilha por dentro, sofrendo <b>${this.damageReduction}%</b> menos dano neste turno e no próximo.

        Quem o atinge em contato é respondido na hora com <b>${this.counterAtkDmg}</b> de <b>Dano Absoluto</b> e fica <b>Queimando</b>.

        No momento em que Kai causa dano, a postura pega fogo: a <b>Brasa Viva</b> arde por <b>${this.stanceDuration}</b> turno(s), seus ataques causam <b>+${kindledFists.livingEmberBonusDamage}</b> de dano bônus e sempre aplicam <b>Queimando</b>.`,
      };
    },

    targetSpec: ["self"],

    resolve({ user, context }) {
      user.runtime.hookEffects ??= [];

      // Retaking the stance renews it rather than adding a second one.
      user.runtime.hookEffects = user.runtime.hookEffects.filter(
        (effect) => effect.key !== this.key,
      );
      user.damageReductionModifiers = user.damageReductionModifiers.filter(
        (mod) => mod.source !== this.key,
      );

      const skill = this;
      const counterAtkDmg = this.counterAtkDmg;
      const stanceDuration = this.stanceDuration;
      const burnDuration = this.burnDuration;

      // Signals to the VFX system that the stance is active.
      user.runtime.fireStance = "emberStance";

      const effect = {
        type: "buff",
        key: "living_ember_stance",
        state: "emberStance", // "emberStance" → "livingEmber"
        expiresAtTurn: context.currentTurn + stanceDuration,

        // His own counter answers from inside a hook, so the stance only
        // catches on it if it can see nested damage.
        hookPolicies: {
          onAfterDmgDealing: { allowOnNestedDamage: true },
        },

        // 🔥 COUNTERATTACK
        onAfterDmgTaking({
          attacker,
          defender,
          skill: incoming,
          hitId,
          contact,
          damage,
          owner,
          context,
        }) {
          if (defender !== owner) return;
          if (!contact) return;
          if (damage <= 0) return;
          // Hit ids are only unique within their own skill.
          if (incoming?.key === skill.key && hitId === "counter") return;
          if (!attacker?.alive) return;

          context.extraDamageQueue ??= [];

          context.extraDamageQueue.push({
            ...SkillHits.params(skill, "counter", {
              user: owner,
              target: attacker,
              baseDamage: counterAtkDmg,
              context,
            }),

            dialog: {
              message: {
                en: `${formatChampionName(owner)} answers with the Living Ember Stance!`,
                pt: `${formatChampionName(owner)} responde com a Postura da Brasa Viva!`,
              },
              duration: 1000,
            },
          });

          attacker.applyStatusEffect("burning", burnDuration, context, {
            sourceId: owner.id,
          });

          return {
            log: {
              en: `${formatChampionName(attacker)} is burned for striking ${formatChampionName(owner)} in contact!`,
              pt: `${formatChampionName(attacker)} é queimado por atacar ${formatChampionName(owner)} em contato!`,
            },
          };
        },

        onAfterDmgDealing({ attacker, owner, damage, context }) {
          if (attacker !== owner) return;
          if (damage <= 0) return;

          // 🔥 TRANSITION
          if (
            this.state === "emberStance" &&
            owner.runtime.fireStance !== "livingEmber"
          ) {
            this.state = "livingEmber";
            owner.runtime.fireStance = "livingEmber";
            this.expiresAtTurn = context.currentTurn + stanceDuration;

            return {
              log: {
                en: "🔥 Living Ember flares to life!",
                pt: "🔥 A Brasa Viva desperta!",
              },
            };
          }
        },

        // 🔥 AUTOMATIC REMOVAL
        onTurnStart({ owner, context }) {
          if (context.currentTurn >= this.expiresAtTurn) {
            // Signals to the VFX system that the stance is gone.
            owner.runtime.fireStance = null;
          }
        },
      };

      user.addHookEffect(effect, context);

      user.applyDamageReduction({
        amount: this.damageReduction,
        duration: this.stanceDuration,
        type: "percent",
        source: this.key,
        context,
      });

      return {
        log: {
          en: `${formatChampionName(user)} takes the Living Ember Stance!`,
          pt: `${formatChampionName(user)} assume a Postura da Brasa Viva!`,
        },
      };
    },
  },
  {
    key: "blazing_fist_barrage",
    energyCost: 3,    name: "Blazing Fist Barrage",
    bf: 0,
    damagePerHit: 40,
    damageMode: "standard",
    punches: 7,
    burningBonus: 10,
    contact: false,

    priority: 0,
    element: "fire",
    hitVfx: "fire_punch",
    isUltimate: true,
    momentumCost: 50,
    description() {
      return {
        en: `Kai plants his feet and punches the empty air: <b>${this.punches}</b> blasts of scorching wind leave his fists like blazing punches and scatter at random across all enemies, each one dealing <b>${this.damagePerHit}</b> physical damage.

        Targets already <b>Burning</b> take <b>${this.burningBonus}</b> bonus damage per blast as the fire finds its way in.`,
        pt: `Kai firma os pés e soca o ar vazio: <b>${this.punches}</b> rajadas de vento escaldante saem dos seus punhos como socos flamejantes e se espalham aleatoriamente entre todos os inimigos, cada uma causando <b>${this.damagePerHit}</b> de dano físico.

        Alvos já <b>Queimando</b> sofrem <b>${this.burningBonus}</b> de dano bônus por rajada conforme o fogo encontra caminho.`,
      };
    },
    targetSpec: ["all:enemy"],
    resolve({ user, targets, context = {} }) {
      const enemies = targets.filter((c) => c.team !== user.team && c.alive);
      const results = [];
      if (!enemies.length) return results;

      for (let i = 0; i < this.punches; i++) {
        const target = enemies[Math.floor(Math.random() * enemies.length)];

        const result = new DamageEvent({
          baseDamage: this.damagePerHit,
          bonusDamage: target.hasStatusEffect("burning") ? this.burningBonus : 0,
          mode: "standard",
          attacker: user,
          defender: target,
          skill: this,
          type: "physical",
          context,
          allChampions: context?.allChampions,
        }).execute();

        results.push({ ...result, targetId: target.id });
      }

      return results;
    },
  },
];

applyDescriptionParts(kaiSkills, {
  quick_hook: {
    flavor: { en: "Kai slips inside the guard and drives a short hook through the opening.", pt: "Kai passa pela guarda e encaixa um gancho curto na abertura." },
    mechanics: { en: "Deals physical damage equal to 60% of Attack to the chosen enemy.", pt: "Causa dano físico igual a 60% do Ataque ao inimigo escolhido." },
  },
  living_ember_stance: {
    flavor: { en: "Kai holds his ground until the heat in his fists becomes a living flame.", pt: "Kai sustenta a posição até o calor dos punhos se tornar uma chama viva." },
    mechanics() { return { en: `For ${this.stanceDuration} turns, Kai takes ${this.damageReduction}% less damage. Each contact hit that damages him triggers a ${this.counterAtkDmg}-damage Absolute counter and applies Burning for ${this.burnDuration} turns. The first time he deals damage while the stance is active, Living Ember ignites for ${this.stanceDuration} turns: his attacks gain +${kindledFists.livingEmberBonusDamage} damage and apply Burning.`, pt: `Por ${this.stanceDuration} turnos, Kai recebe ${this.damageReduction}% menos dano. Cada golpe de contato que causa dano nele ativa um contra-ataque de ${this.counterAtkDmg} de Dano Absoluto e aplica Queimando por ${this.burnDuration} turnos. Na primeira vez que causa dano enquanto a postura está ativa, a Brasa Viva desperta por ${this.stanceDuration} turnos: os ataques dele recebem +${kindledFists.livingEmberBonusDamage} de dano e aplicam Queimando.` }; },
  },
  blazing_fist_barrage: {
    flavor: { en: "Seven blazing punches scatter across the enemy line like a storm of sparks.", pt: "Sete punhos em chamas se espalham pela linha inimiga como uma tempestade de fagulhas." },
    mechanics() { return { en: `Deals ${this.punches} hits of ${this.damagePerHit} physical damage, distributed randomly among enemies. Each hit deals ${this.burningBonus} bonus damage to a Burning target.`, pt: `Causa ${this.punches} acertos de ${this.damagePerHit} de dano físico, distribuídos aleatoriamente entre os inimigos. Cada acerto causa ${this.burningBonus} de dano adicional contra um alvo Queimando.` }; },
  },
});

export default kaiSkills;
