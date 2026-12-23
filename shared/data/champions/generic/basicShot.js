import { withDescriptionParts } from "../../../ui/descriptionText.js";
// Centralized Basic Shot (global ranged)
import { DamageEvent } from "../../../engine/combat/DamageEvent.js";

const basicShot = {
  key: "basic_shot",
  name: "Basic Shot",
  bf: 20,
  bonusDamage: 15,
  contact: false,
  damageMode: "standard",
  priority: 0,
  description() {
    return {
      en: `A plain ranged shot, dealing <b>${this.bf}% of Attack + ${this.bonusDamage}</b> base damage. Physical or magical, depending on the champion.`,
      pt: `Um disparo à distância direto, que causa <b>${this.bf}% do Ataque + ${this.bonusDamage}</b> de dano-base. Físico ou mágico, dependendo do campeão.`,
    };
  },
  targetSpec: ["enemy"],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    // Per-champion override: { ...basicShot, type: "..." }
    const type = this.type || "physical";
    return new DamageEvent({
      baseDamage: (user.Attack * this.bf) / 100,
      bonusDamage: this.bonusDamage,
      attacker: user,
      defender: enemy,
      skill: this,
      type,
      context,
      allChampions: context?.allChampions,
    }).execute();
  },
};

withDescriptionParts(basicShot, {"en": "A quick shot crosses the battlefield.", "pt": "Um disparo rápido atravessa o campo."}, function(){return {en:`Deals ${this.type==="magical"?"magical":"physical"} damage equal to ${this.bf}% of Attack + ${this.bonusDamage} bonus damage.`,pt:`Causa dano ${this.type==="magical"?"mágico":"físico"} igual a ${this.bf}% do Ataque + ${this.bonusDamage} de dano bônus.`};});
export default basicShot;
