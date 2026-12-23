import { DamageEvent } from '../../../engine/combat/DamageEvent.js';
import { effectConnected } from '../../../engine/combat/effectApplication.js';
import { attack } from '../kit_helpers.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';

const piercingSpark = {
  key: 'piercing_spark',
  name: 'Fagulha Perfurante',
  energyCost: 1,
  bf: 35,
  contact: false,
  damageMode: 'piercing',
  piercingPercentage: 25,
  priority: 0,
  element: 'fire',
  targetSpec: ['enemy'],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    const result = new DamageEvent({
      baseDamage: (user.Attack * this.bf) / 100,
      mode: DamageEvent.Modes.PIERCING,
      piercingPercentage: this.piercingPercentage,
      attacker: user,
      defender: enemy,
      skill: this,
      type: 'magical',
      context,
      allChampions: context.allChampions,
    }).execute();
    const hit = Array.isArray(result) ? result[0] : result;
    if (enemy?.alive && effectConnected(hit, 'burning')) {
      enemy.applyStatusEffect('burning', 1, context, { sourceId: user.id });
    }
    return result;
  },
};

const emberClaws = attack('ember_claws', 'Garras Incandescentes', 65, 1, {
  condition: target => target.hasStatusEffect('burning'),
  conditionalBonus: 10,
  element: 'fire',
  hitVfx: 'claw',
  hitVfxPalette: 'fire',
});
const skills = [piercingSpark, emberClaws];

applyDescriptionParts(skills, {
  piercing_spark: {
    flavor: { en: 'A quick ember slips through a gap in the enemy’s guard and clings to its target.', pt: 'Uma brasa veloz atravessa uma brecha na guarda inimiga e se prende ao alvo.' },
    mechanics: { en: 'Requires 1 Energy. Deals Fire magical damage equal to 35% of Attack, ignores 25% of the target’s Defense, and Burns the target for 1 turn if the hit connects.', pt: 'Requer 1 Energia. Causa dano mágico de Fogo igual a 35% do Ataque, ignora 25% da Defesa do alvo e o deixa Queimando por 1 turno se o golpe acertar.' },
  },
  ember_claws: {
    flavor: { en: 'The hatchling follows a spark with a quick rake of burning claws.', pt: 'O filhote acompanha a fagulha com um golpe rápido de garras em brasa.' },
    mechanics: { en: 'Requires 1 Energy. Deals physical Fire damage equal to 65% of Attack. Deals 10 bonus damage if the target is Burning.', pt: 'Requer 1 Energia. Causa dano físico de Fogo igual a 65% do Ataque. Causa 10 de dano bônus se o alvo estiver Queimando.' },
  },
});

export default skills;
