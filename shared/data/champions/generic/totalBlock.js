import { withDescriptionParts } from "../../../ui/descriptionText.js";
// Centralized Total Block (global)
import { formatChampionName } from "../../../ui/formatters.js";

const totalBlock = {
  key: "total_block",
  name: "Total Block",
  priority: 5,
  effectDuration: 1,
  description() {
    return {
      en: "On success, fully blocks the next instance of damage this turn and prevents negative status effects until that block is consumed or the turn ends. First attempt succeeds 100%; each consecutive successful use halves the next chance. A failed attempt or a turn without using it resets the streak.",
      pt: "Se tiver sucesso, anula a próxima instância de dano neste turno e impede efeitos de status negativos até consumir o bloqueio ou o turno acabar. A primeira tentativa tem 100% de sucesso; cada uso consecutivo bem-sucedido reduz pela metade a chance seguinte. Uma falha ou um turno sem usar a habilidade reinicia a sequência.",
    };
  },
  targetSpec: ["self"],
  resolve({ user, context = {} }) {
    user.runtime.hookEffects ??= [];
    user.runtime.totalBlockStreak ??= 0;

    // Checked on use, not at turn end: by then the effect is already gone.
    if (user.runtime.lastTotalBlockTurn !== context.currentTurn - 1) {
      user.runtime.totalBlockStreak = 0;
    }

    // Geometric progression, base 2: 100%, 50%, 25%, 12.5%, ...
    console.log(
      `[totalBlock debug] ${formatChampionName(user)} has a current streak of ${user.runtime.totalBlockStreak}.`,
    );
    const streak = user.runtime.totalBlockStreak;
    const chance = 1 / Math.pow(2, streak);
    const roll = Math.random();
    console.log(
      `[totalBlock debug] streak: ${streak}, chance: ${(chance * 100).toFixed(1)}%, roll: ${roll}`,
    );
    const success = roll < chance;

    if (!success) {
      user.runtime.totalBlockStreak = 0;

      const failMessage = {
        en: `${formatChampionName(user)} tries to use <b>Total Block</b>, but fails.`,
        pt: `${formatChampionName(user)} tenta usar <b>Total Block</b>, mas falha.`,
      };

      context.registerDialog?.({
        message: failMessage,
        sourceId: user.id,
        targetId: user.id,
      });

      return {
        log: failMessage,
      };
    }

    user.runtime.totalBlockStreak += 1;

    const effect = {
      type: "buff",
      key: "total_block_effect",
      group: "skill",

      expiresAtTurn: context?.currentTurn + this.effectDuration,

      hookScope: {
        onDamageIncoming: "defender",
        onStatusEffectIncoming: "target",
      },

      onDamageIncoming({ defender }) {
        // Remove the effect once the first instance of damage is negated.
        user.runtime.hookEffects = user.runtime.hookEffects.filter(
          (e) => e.key !== "total_block_effect",
        );
        return {
          cancel: true,
          immune: true,
          message: {
            en: `${formatChampionName(defender)} blocks the attack with <b>Total Block</b>!`,
            pt: `${formatChampionName(defender)} bloqueia o ataque com <b>Total Block</b>!`,
          },
        };
      },

      onStatusEffectIncoming({ target, statusEffect }) {
        if (statusEffect.type !== "debuff") return;
        return {
          cancel: true,
          message: {
            en: `${formatChampionName(target)} blocks a negative effect with <b>Total Block</b>!`,
            pt: `${formatChampionName(target)} bloqueia um efeito negativo com <b>Total Block</b>!`,
          },
        };
      },
    };

    user.addHookEffect(effect, context);
    user.runtime.lastTotalBlockTurn = context.currentTurn;

    const successMessage = {
      en: `${formatChampionName(user)} uses <b>Total Block</b> and is protected against the next attack!`,
      pt: `${formatChampionName(user)} usa <b>Total Block</b> e fica protegido contra o próximo ataque!`,
    };

    context.registerDialog?.({
      message: successMessage,
      sourceId: user.id,
      targetId: user.id,
    });

    return {
      log: successMessage,
    };
  },
};

withDescriptionParts(totalBlock, {"en": "The combatant braces behind an unyielding guard.", "pt": "O combatente se firma atrás de uma guarda inabalável."}, totalBlock.description);
export default totalBlock;
