import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { effectConnected } from "../../../engine/combat/effectApplication.js";
import { formatChampionName } from "../../../ui/formatters.js";
import basicStrike from "../generic/basicStrike.js";

const nodeSparckina07Skills = [
  basicStrike,
  // ========================
  // Special Abilities
  // ========================

  {
    key: "sparkling_slash",
    energyCost: 1,
    name: "Sparkling Slash",
    bf: 70,
    contact: true,
    damageMode: "standard",
    hitVfx: "slash",
    priority: 0,
    element: "lightning",
    description() {
      return {
        en: `Node-SPARCKINA-07 carves a live arc through the chosen target, dealing <b>Lightning magical damage</b>.`,
        pt: `Node-SPARCKINA-07 corta um arco vivo através do alvo escolhido, causando <b>dano mágico de Relâmpago</b>.`,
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
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();
    },
  },

  {
    key: "radiant_rush",
    energyCost: 2,
    name: "Radiant Rush",
    speedBuff: 10,
    evasionPercent: 10, // Evasion gain, as a percentage of Speed
    contact: false,

    priority: 3,
    element: "lightning",
    description() {
      return {
        en: `Node-SPARCKINA-07 overclocks its drive and blurs into motion, gaining <b>+${this.speedBuff}</b> <b>Speed</b> and <b>Evasion</b> equal to <b>${this.evasionPercent}%</b> of its Speed.`,
        pt: `Node-SPARCKINA-07 sobrecarrega seu motor e dispara em alta velocidade, ganhando <b>+${this.speedBuff}</b> de <b>Velocidade</b> e <b>Esquiva</b> igual a <b>${this.evasionPercent}%</b> da sua Velocidade.`,
      };
    },
    targetSpec: ["self"],
    resolve({ user, context = {} }) {
      user.modifyStat({
        statName: "Speed",
        amount: this.speedBuff,
        isPermanent: true,
        context,
      });

      // Buff Evasion after Speed so the gain is based on the updated Speed.
      const evasionBuff = user.Speed * (this.evasionPercent / 100);

      user.modifyStat({
        statName: "Evasion",
        amount: evasionBuff,
        isPermanent: true,
        context,
      });

      return {
        log: {
          en: `${formatChampionName(user)} surges into a radiant rush (<b>+${this.speedBuff}</b> Speed, <b>+${evasionBuff}</b> Evasion).`,
          pt: `${formatChampionName(user)} dispara em uma investida radiante (<b>+${this.speedBuff}</b> de Velocidade, <b>+${evasionBuff}</b> de Esquiva).`,
        },
      };
    },
  },

  {
    // Ultimate
    key: "radiant_burst",
    energyCost: 4,
    name: "Radiant Burst",
    bf: 135,
    paralyzeDuration: 2,
    contact: false,
    damageMode: "standard",
    hitVfxPalette: "lightning",
    priority: 0,
    element: "lightning",

    isUltimate: true,

    description() {
      return {
        en: `Node-SPARCKINA-07 dumps its whole charge at once, blasting the chosen target with heavy <b>Lightning magical damage</b> and leaving them <b>Paralyzed</b> for <b>${this.paralyzeDuration}</b> turn(s).`,
        pt: `Node-SPARCKINA-07 descarrega toda a sua carga de uma vez, atingindo o alvo escolhido com pesado <b>dano mágico de Relâmpago</b> e deixando-o <b>Paralisado</b> por <b>${this.paralyzeDuration}</b> turno(s).`,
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
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      if (effectConnected(result, "paralyzed")) {
        enemy.applyStatusEffect("paralyzed", this.paralyzeDuration, context);
      }

      return result;
    },
  },
];

applyDescriptionParts(nodeSparckina07Skills,{
  sparkling_slash:{flavor: {"en": "Node-SPARCKINA-07 carves a live arc through its target.", "pt": "Node-SPARCKINA-07 traça um arco eletrificado através de seu alvo."}, mechanics(){return {en:`Deals magical Lightning damage equal to ${this.bf}% of Attack to the chosen enemy.`,pt:`Causa dano mágico de Relâmpago igual a ${this.bf}% do Ataque ao inimigo escolhido.`};}},
  radiant_rush:{flavor: {"en": "Node overclocks its drive and blurs into motion.", "pt": "Node sobrecarrega seu motor e torna-se um vulto em movimento."}, mechanics(){return {en:`Permanently gains +${this.speedBuff} Speed, then gains permanent Evasion equal to ${this.evasionPercent}% of its increased Speed.`,pt:`Recebe +${this.speedBuff} de Velocidade permanentemente, depois recebe Esquiva permanente igual a ${this.evasionPercent}% de sua Velocidade já aumentada.`};}},
  radiant_burst:{flavor: {"en": "Node dumps its whole charge at once.", "pt": "Node descarrega toda a sua carga de uma vez."}, mechanics(){return {en:`Deals magical Lightning damage equal to ${this.bf}% of Attack. On connection, applies Paralyzed for ${this.paralyzeDuration} turns.`,pt:`Causa dano mágico de Relâmpago igual a ${this.bf}% do Ataque. Se acertar, aplica Paralisado por ${this.paralyzeDuration} turnos.`};}}
});
export default nodeSparckina07Skills;
