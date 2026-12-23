import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { formatChampionName } from "../../../ui/formatters.js";
import { composeDescription } from "../../../ui/descriptionText.js";
import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import totalBlock from "../generic/totalBlock.js";
import { HealEvent } from "../../../engine/combat/HealEvent.js";

const tharoxSkills = [
  // ========================
  // Total block (global)
  // ========================
  totalBlock,
  // ========================
  // Special Abilities
  // ========================

  {
    key: "primeval_taunt",
    energyCost: 3,    name: "Primeval Taunt",
    tauntDuration: 1,
    damageReductionAmount: 12,
    damageReductionDuration: 2,
    contact: false,
    priority: 3,
    flavorText() {
      return {
        en: "Tharox does not chase his enemies. He anchors himself in the field, making every opponent feel that the path forward leads through him.",
        pt: "Tharox não persegue os inimigos. Ele finca seu peso no campo e faz cada adversário sentir que qualquer caminho passa por ele.",
      };
    },
    mechanicsDescription() {
      return {
        en: `Tharox gains ${this.damageReductionAmount}% Damage Reduction for ${this.damageReductionDuration} turns before the taunt check; he keeps it even if the taunt fails. First use has a 100% success chance. Each consecutive use divides that chance by 3; failure or a full turn without using this skill resets the streak. On success, all living enemies eligible to be Taunted are Taunted for ${this.tauntDuration} turn. While Taunted, they cannot use CLAIM, and redirectable skills targeting enemies are redirected to Tharox. Absolute Damage ignores his Damage Reduction.`,
        pt: `Tharox ganha ${this.damageReductionAmount}% de Redução de Dano por ${this.damageReductionDuration} turnos antes da tentativa de Provocação; ele mantém a redução mesmo se ela falhar. A primeira tentativa tem 100% de chance de sucesso. Cada uso consecutivo divide essa chance por 3; uma falha ou um turno inteiro sem usar esta habilidade reinicia a sequência. Se tiver sucesso, todos os inimigos vivos que podem ser afetados ficam Provocados por ${this.tauntDuration} turno. Enquanto estiverem Provocados, não podem usar CLAIM, e habilidades redirecionáveis com alvo inimigo são desviadas para Tharox. Dano Absoluto ignora a Redução de Dano.`,
      };
    },
    description() {
      return composeDescription(this.flavorText(), this.mechanicsDescription());
    },

    targetSpec: ["self"],
    resolve({ user, targets, context = {} }) {
      user.applyDamageReduction({
        amount: this.damageReductionAmount,
        duration: this.damageReductionDuration,
        type: "percent",
        context,
      });

      user.runtime.tauntStreak ??= 0;
      const chance = 1 / Math.pow(3, user.runtime.tauntStreak);
      const sucess = Math.random() < chance;
      if (!sucess) {
        user.runtime.tauntStreak = 0;

        context.registerDialog({
          message: {
            en: `But it failed.`,
            pt: `Mas falhou.`,
          },
          sourceId: user.id,
          targetId: user.id,
        });

        return {
          log: {
            en: `${formatChampionName(user)} used <b>Primeval Taunt</b>, but it failed. Taunt Streak reset.`,
            pt: `${formatChampionName(user)} usou <b>Primeval Taunt</b>, mas falhou. A sequência de Provocação foi zerada.`,
          },
        };
      }

      if (!context.currentTurn) {
        throw new Error("Context must include currentTurn for Primeval Taunt.");
      }

      user.runtime.lastTauntTurn = context.currentTurn;
      user.runtime.tauntStreak += 1;

      const tauntLogs = [];

      const enemyChampions = Array.from(
        context?.allChampions?.values?.() || [],
      ).filter((c) => c.team !== user.team && c.alive);

      enemyChampions.forEach((enemy) => {
        tauntLogs.push(enemy.applyTaunt(user.id, this.tauntDuration, context));
      });

      const userName = formatChampionName(user);
      // Filter out falsy (e.g., if taunt not applied)
      const logs = tauntLogs.filter(Boolean);
      logs.unshift({
        log: {
          en: `${userName} executed <b>Primeval Taunt</b>. All enemies were taunted and ${userName} gained ${this.damageReductionAmount}% Damage Reduction.`,
          pt: `${userName} executou <b>Primeval Taunt</b>. Todos os inimigos foram provocados e ${userName} ganhou ${this.damageReductionAmount}% de Redução de Dano.`,
        },
      });
      return logs;
    },
  },

  {
    key: "carapace_impact",
    energyCost: 1,    name: "Carapace Impact",
    maxDefScaling: 80,
    minDefScaling: 35,
    noRiskPenaltyPercent: 20,
    baseFactorLabel() { return `${this.maxDefScaling}–${this.minDefScaling}% DEF`; },
    baseFactorShortLabel() { return `${this.maxDefScaling}–${this.minDefScaling}% DEF`; },
    damageMode: "standard",
    contact: true,
    priority: 0,
    description() {
      return {
        en: `Tharox crashes into the chosen target with the overwhelming weight of his stone-like frame. The more wounded he becomes, the less force he can bring to bear. If he has taken no damage this turn or the previous one, his own caution costs him <b>${this.noRiskPenaltyPercent}%</b> of that damage.`,
        pt: `Tharox se lança contra o alvo escolhido com o peso avassalador de seu corpo de pedra. Quanto mais ferido fica, menos força consegue empregar. Se não sofreu dano neste turno nem no anterior, sua própria cautela lhe custa <b>${this.noRiskPenaltyPercent}%</b> desse dano.`,
      };
    },
    targetSpec: ["enemy"],
    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const hpRatio = Math.max(0, Math.min(1, user.HP / user.maxHP));
      const defenseConversion =
        (this.minDefScaling +
          (this.maxDefScaling - this.minDefScaling) * hpRatio) /
        100;

      let baseDamage = user.Defense * defenseConversion;

      const lastHitTurn = user.runtime.tharoxLastHitTurn;
      const wasAtRisk =
        lastHitTurn === context.currentTurn ||
        lastHitTurn === context.currentTurn - 1;

      if (!wasAtRisk) {
        baseDamage *= 1 - this.noRiskPenaltyPercent / 100;
      }

      const result = new DamageEvent({
        attacker: user,
        baseDamage,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      return result;
    },
  },

  {
    key: "apotheosis_of_the_monolith",
    energyCost: 3,    name: "Apotheosis of the Monolith",

    effectDuration: 2,
    defBonusWhileShielded: 20,
    healingUponShieldBreakPercent: 25,

    damageMode: "standard",
    contact: false,
    momentumCost: 58,
    isUltimate: true,
    priority: 2,

    description() {
      return {
        en: `Tharox unleashes the Apotheosis of the Monolith, becoming an immovable force of living stone for <b>${this.effectDuration}</b> turn(s). His immense frame hardens further, granting him a <b>SupremeShield</b> and +<b>${this.defBonusWhileShielded}</b> <b>Defense</b> while the shield endures.

        The power of the Monolith restores his strength as it manifests, healing him based on his bonus <b>Defense</b>. When the <b>SupremeShield</b> is broken, that stored power surges back through his body, restoring <b>HP</b> equal to <b>${this.healingUponShieldBreakPercent}%</b> of his bonus <b>Defense</b>. After resolving, Tharox discards <b>1 Energy</b>.`,
        pt: `Tharox libera a Apoteose do Monólito, tornando-se por <b>${this.effectDuration}</b> turno(s) uma força inamovível de pedra viva. Seu corpo imenso se enrijece ainda mais, concedendo-lhe um <b>Escudo Supremo</b> e +<b>${this.defBonusWhileShielded}</b> de <b>Defesa</b> enquanto o escudo perdurar.

        O poder do Monólito restaura suas forças assim que se manifesta, curando-o proporcionalmente à sua <b>Defesa</b> bônus. Quando o <b>Escudo Supremo</b> se rompe, esse poder acumulado retorna com força por seu corpo, restaurando <b>HP</b> igual a <b>${this.healingUponShieldBreakPercent}%</b> de sua <b>Defesa</b> bônus. Após resolver, Tharox descarta <b>1 Energia</b>.`,
      };
    },

    targetSpec: ["self"],
    resolve({ user, context = {} }) {
      const userName = formatChampionName(user);
      const expiresAtTurn = context.currentTurn + this.effectDuration;

      // `this` inside a hookEffect is the hook, not the skill.
      const defBonusWhileShielded = this.defBonusWhileShielded;
      const healingUponShieldBreakPercent = this.healingUponShieldBreakPercent;

      // Remove any previous SupremeShield of the Apotheosis.
      if (Array.isArray(user.runtime?.shields)) {
        user.runtime.shields = user.runtime.shields.filter(
          (shield) => shield?.sourceId !== "apotheosis-of-the-monolith",
        );
      }

      // Remove any previous hook of the Apotheosis.
      user.runtime.hookEffects ??= [];
      user.runtime.hookEffects = user.runtime.hookEffects.filter(
        (hook) => hook.key !== "apotheosis-of-the-monolith",
      );

      // Register the state of the Apotheosis.
      user.runtime.apotheosisOfTheMonolith = {
        active: true,
        expiresAtTurn,
        defenseBonus: this.defBonusWhileShielded,
      };

      // +20 Defense while the effect is active.
      user.modifyStat({
        statName: "Defense",
        amount: this.defBonusWhileShielded,
        duration: this.effectDuration,
        context,
        isPermanent: false,
      });

      // Heal proportional to the current bonus Defense.
      const proportionalHeal = Math.max(0, user.Defense - user.baseDefense);

      if (proportionalHeal > 0) {
        new HealEvent({
          target: user,
          amount: proportionalHeal,
          context,
          source: user,
        }).execute();
      }

      // SupremeShield.
      user.addShield(1, 0, context, "supreme", {
        sourceId: "apotheosis-of-the-monolith",
        expiresAtTurn,
      });

      // Hook of the Apotheosis.
      user.addHookEffect({
        type: "buff",
        key: "apotheosis-of-the-monolith",
        name: "Apotheosis of the Monolith",
        expiresAtTurn,

        // ============================================================
        // BEFORE DAMAGE
        // ============================================================
        // Hook intended for interactions that need to observe the bonus
        // Defense of the Apotheosis before the damage is applied.
        hookScope: {
          onBeforeDmgTaking: "defender",
          onAfterDmgTaking: "defender",
          onShieldBlocked: "defender",
        },

        onBeforeDmgTaking({ defender, context }) {
          if (defender !== user) return;

          const supremeShield = defender.runtime?.shields?.some(
            (shield) =>
              shield?.type === "supreme" &&
              shield?.sourceId === "apotheosis-of-the-monolith",
          );

          if (!supremeShield) return;

          const defenseBonus = defBonusWhileShielded;

          return {
            // Explicitly makes the bonus available for effects that
            // need to consult the Defense granted by the Apotheosis.
            defenseBonus,
            log: null,
          };
        },

        // ============================================================
        // AFTER DAMAGE
        // ============================================================
        // If the damage has just destroyed the SupremeShield, the healing occurs
        // immediately after that damage.
        onShieldBlocked({ defender, shieldType, context }) {
          if (shieldType !== "supreme") return;
          return this.resolveShieldLoss({ defender, context });
        },

        onAfterDmgTaking({ defender, damage, context }) {
          if (damage <= 0) return;
          return this.resolveShieldLoss({ defender, context });
        },

        resolveShieldLoss({ defender, context }) {
          if (defender !== user) return;
          const supremeShield = defender.runtime?.shields?.some(
            (shield) =>
              shield?.type === "supreme" &&
              shield?.sourceId === "apotheosis-of-the-monolith",
          );

          if (supremeShield) return;

          // The shield was broken by damage.
          const state = defender.runtime.apotheosisOfTheMonolith;
          if (!state?.active) return;

          state.brokenByDamage = true;
          state.active = false;

          const healingAmount =
            Math.max(0, defender.Defense - defender.baseDefense) *
            (healingUponShieldBreakPercent / 100);

          if (healingAmount > 0) {
            new HealEvent({
              target: defender,
              amount: healingAmount,
              context,
              source: defender,
            }).execute();
          }

          defender.runtime.hookEffects = defender.runtime.hookEffects.filter(
            (hook) => hook.key !== "apotheosis-of-the-monolith",
          );

          return {
            log: {
              en: `<b>[Apotheosis of the Monolith]</b> ${formatChampionName(defender)} lost the SupremeShield and healed ${Math.floor(healingAmount)} HP.`,
              pt: `<b>[Apotheosis of the Monolith]</b> ${formatChampionName(defender)} perdeu o Escudo Supremo e curou ${Math.floor(healingAmount)} de HP.`,
            },
          };
        },

        // ============================================================
        // NATURAL EXPIRATION
        // ============================================================
        onTurnStart({ owner, context }) {
          if (context.currentTurn < this.expiresAtTurn) return;

          const state = owner.runtime.apotheosisOfTheMonolith;

          // If it was not broken by damage, the healing occurs at the start of the turn, right after the natural expiration.
          if (!state?.brokenByDamage) {
            const healingAmount =
              defBonusWhileShielded * (healingUponShieldBreakPercent / 100);

            if (healingAmount > 0) {
              new HealEvent({
                target: owner,
                amount: healingAmount,
                context,
                source: owner,
              }).execute();
            }
          }

          if (state) {
            state.active = false;
          }

          owner.runtime.hookEffects = owner.runtime.hookEffects.filter(
            (hook) => hook.key !== "apotheosis-of-the-monolith",
          );
        },
      }, context);

      return {
        log: {
          en:
            `${userName} executed <b>Apotheosis of the Monolith</b>, ` +
            `unleashing his war form. ` +
            `Received +${this.defBonusWhileShielded} Defense while the SupremeShield was active ` +
            `and healed ${Math.floor(proportionalHeal)} HP. ` +
            `(Defense: ${user.Defense}, HP: ${user.HP}/${user.maxHP})`,
          pt:
            `${userName} executou <b>Apotheosis of the Monolith</b>, ` +
            `liberando sua forma de guerra. ` +
            `Recebeu +${this.defBonusWhileShielded} de Defesa enquanto o Escudo Supremo estiver ativo ` +
            `e curou ${Math.floor(proportionalHeal)} de HP. ` +
            `(Defesa: ${user.Defense}, HP: ${user.HP}/${user.maxHP})`,
        },
      };
    },
  },
];

applyDescriptionParts(tharoxSkills, {
  carapace_impact: {
    flavor: { en: "Tharox turns the weight of his stone shell into a charge that weakens as he is worn down.", pt: "Tharox transforma o peso da couraça de pedra em uma investida que perde força conforme ele se desgasta." },
    mechanics() { return { en: `Deals physical damage based on Tharox's Defense: from ${this.minDefScaling}% of Defense at 0% HP to ${this.maxDefScaling}% at full HP. If he took no damage this turn or the previous turn, this damage is reduced by ${this.noRiskPenaltyPercent}%.`, pt: `Causa dano físico baseado na Defesa de Tharox: de ${this.minDefScaling}% da Defesa com 0% de HP até ${this.maxDefScaling}% com o HP cheio. Se ele não sofreu dano neste turno nem no anterior, esse dano é reduzido em ${this.noRiskPenaltyPercent}%.` }; },
  },
  apotheosis_of_the_monolith: {
    flavor: { en: "The Monolith raises an unbreakable bulwark around Tharox, then returns some of its force when it falls.", pt: "O Monólito ergue uma barreira suprema ao redor de Tharox e devolve parte da força quando ela cai." },
    mechanics() { return { en: `Gain a Supreme Shield and +${this.defBonusWhileShielded} Defense for ${this.effectDuration} turns. On activation, recover HP equal to all positive Defense above base Defense. When the shield blocks a hit and is consumed, immediately recover ${this.healingUponShieldBreakPercent}% of that bonus Defense at that moment. If it expires unused, instead recover ${this.defBonusWhileShielded * this.healingUponShieldBreakPercent / 100} HP. After resolving, discard 1 attached Energy if available.`, pt: `Recebe Escudo Supremo e +${this.defBonusWhileShielded} de Defesa por ${this.effectDuration} turnos. Ao ativar, recupera HP igual a toda a Defesa acima da Defesa base. Quando o escudo bloqueia um golpe e é consumido, recupera imediatamente ${this.healingUponShieldBreakPercent}% da Defesa bônus naquele momento. Se o escudo expirar intacto, recupera ${this.defBonusWhileShielded * this.healingUponShieldBreakPercent / 100} de HP. Após resolver, descarta 1 Energia anexada, se houver.` }; },
  },
});

export default tharoxSkills;
