import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import basicStrike from "../generic/basicStrike.js";
import { fixateOn } from "./passive.js";

const ronanSkills = [
  basicStrike,

  {
    key: "knuckle_flare",
    name: "Knuckle Flare",

    energyCost: 2,
    bf: 90,

    contact: true,
    damageMode: "standard",
    element: "fire",
    hitVfx: "heavy_fire_punch",
    hitVfxPalette: "ember",
    priority: 0,

    description() {
      return {
        en: `Ronan throws a plain right hand and the air around it catches, because it always does. Deals <b>Fire physical damage</b>.`,
        pt: `Ronan desfere um direto simples e o ar ao redor pega fogo, como sempre acontece. Causa <b>dano físico de Fogo</b>.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;

      return new DamageEvent({
        baseDamage: (user.Attack * this.bf) / 100,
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
    key: "say_that_again",
    name: "Say That Again",

    energyCost: 1,
    bf: 60,
    tauntDuration: 2,

    ignoresTaunt: true,
    contact: true,
    damageMode: "standard",
    element: "fire",
    hitVfx: "heavy_fire_punch",
    hitVfxPalette: "ember",
    priority: 0,

    description() {
      return {
        en: `Ronan picks the fight he wants instead of the one he was handed, and makes very sure the other one wants it too. Deals <b>Fire physical damage</b> and locks the two of them onto each other for <b>${this.tauntDuration}</b> turn(s): he can aim this even while another grudge holds him, any grudge of his own he was already carrying is dropped, he <b>Taunts</b> himself onto this target instead, and they are left <b>Taunted</b> onto him. Nothing he suffers in the meantime moves his attention off them.`,
        pt: `Ronan escolhe a briga que quer em vez da que lhe deram, e faz questão de que o outro também a queira. Causa <b>dano físico de Fogo</b> e prende os dois um no outro por <b>${this.tauntDuration}</b> turno(s): ele pode mirar isso mesmo enquanto outra rixa o segura, qualquer rixa própria que já carregava é descartada, ele se <b>Provoca</b> contra esse alvo, e o alvo fica <b>Provocado</b> contra ele. Nada que sofra enquanto isso desvia sua atenção deles.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;

      fixateOn(user, enemy, this.tauntDuration, context, { chosen: true });

      const result = new DamageEvent({
        baseDamage: (user.Attack * this.bf) / 100,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const results = Array.isArray(result) ? [...result] : [result];
      results.push(enemy.applyTaunt(user.id, this.tauntDuration, context));

      return results.filter(Boolean);
    },
  },

  {
    key: "ignisars_temper",
    name: "Ignisar's Temper",

    energyCost: 3,
    bf: 110,
    ragePercentAsBonus: 50,

    contact: true,
    damageMode: "standard",
    element: "fire",
    hitVfx: "claw",
    hitVfxPalette: "dragon",
    isUltimate: true,
    momentumCost: 55,
    priority: 0,

    description() {
      return {
        en: `For as long as it takes to land one punch, Ronan stops being a man with dragon blood and is only the dragon. Deals <b>Fire physical damage</b>, plus bonus damage equal to <b>${this.ragePercentAsBonus}%</b> of the Attack his temper has built up so far.`,
        pt: `Pelo tempo que leva para desferir um soco, Ronan deixa de ser um homem com sangue de dragão e passa a ser só o dragão. Causa <b>dano físico de Fogo</b>, mais dano bônus igual a <b>${this.ragePercentAsBonus}%</b> do Ataque que sua fúria acumulou até agora.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      const rage = user.runtime.ronanRage ?? 0;

      const result = new DamageEvent({
        baseDamage: (user.Attack * this.bf) / 100,
        bonusDamage: (rage * this.ragePercentAsBonus) / 100,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "physical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      return result;
    },
  },
];

applyDescriptionParts(ronanSkills, {
  knuckle_flare: {
    flavor: {"en": "Ronan throws a plain right hand and the air around it catches, because it always does.", "pt": "Ronan desfere um direto simples e o ar ao redor pega fogo, como sempre acontece."}, mechanics() { return {en: `Deals Fire physical damage equal to ${this.bf}% of Attack to the chosen enemy.`, pt: `Causa dano físico de Fogo igual a ${this.bf}% do Ataque ao inimigo escolhido.`}; }
  },
  say_that_again: {
    flavor: {"en": "Ronan picks the fight he wants instead of the one he was handed.", "pt": "Ronan escolhe a briga que quer em vez da que lhe deram."}, mechanics() { return {en: `Ignores existing Taunts when choosing the target. Ronan replaces his own fixation with the chosen enemy for ${this.tauntDuration} turns, deals Fire physical damage equal to ${this.bf}% of Attack, and Taunts the enemy for the same duration. Other hits cannot replace this chosen fixation while it lasts.`, pt: `Ignora Provocação ao escolher o alvo. Ronan substitui sua fixação pelo inimigo escolhido por ${this.tauntDuration} turnos, causa dano físico de Fogo igual a ${this.bf}% do Ataque e Provoca o inimigo pela mesma duração. Outros golpes não substituem essa fixação escolhida enquanto ela durar.`}; }
  },
  ignisars_temper: {
    flavor: {"en": "For a single punch, Ronan stops being a man with dragon blood and becomes the dragon.", "pt": "Pelo tempo de um soco, Ronan deixa de ser um homem com sangue de dragão e passa a ser só o dragão."}, mechanics() { return {en: `Deals Fire physical damage equal to ${this.bf}% of Attack, plus bonus damage equal to ${this.ragePercentAsBonus}% of the Attack accumulated by Short Fuse.`, pt: `Causa dano físico de Fogo igual a ${this.bf}% do Ataque, mais dano bônus equivalente a ${this.ragePercentAsBonus}% do Ataque acumulado por Short Fuse.`}; }
  }
});

export default ronanSkills;
