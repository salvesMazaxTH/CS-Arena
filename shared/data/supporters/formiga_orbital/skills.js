import { DamageEvent } from '../../../engine/combat/DamageEvent.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';

const relativisticPique = {
  key: 'relativistic_pique',
  name: 'Pique Relativístico',
  energyCost: 1,
  bf: 75,
  contact: true,
  damageMode: 'standard',
  priority: 0,
  targetSpec: ['enemy'],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    const slowerTarget = Number(enemy?.Speed) < Number(user.Speed);
    return new DamageEvent({
      baseDamage: (user.Attack * this.bf) / 100,
      bonusDamage: slowerTarget ? 15 : 0,
      attacker: user,
      defender: enemy,
      skill: this,
      type: 'physical',
      context,
      allChampions: context.allChampions,
    }).execute();
  },
};

const tailDrag = {
  key: 'tail_drag',
  name: 'Arrasto de Cauda',
  energyCost: 2,
  bf: 50,
  contact: true,
  damageMode: 'standard',
  priority: 0,
  targetSpec: ['enemy'],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    const result = new DamageEvent({
      baseDamage: (user.Attack * this.bf) / 100,
      attacker: user,
      defender: enemy,
      skill: this,
      type: 'physical',
      context,
      allChampions: context.allChampions,
    }).execute();
    if (enemy?.alive && result?.landed) {
      enemy.modifyStat({ statName: 'Speed', amount: -15, duration: 1, context, statModifierSrc: user });
    }
    return result;
  },
};

const skills = [relativisticPique, tailDrag];

applyDescriptionParts(skills, {
  relativistic_pique: {
    flavor: {
      en: 'She crosses the gap before a slower foe can brace for the impact.',
      pt: 'Ela cruza a distância antes que um inimigo mais lento consiga se preparar para o impacto.',
    },
    mechanics: {
      en: 'Requires 1 Energy. Deals physical damage equal to 75% of Attack, plus 15 bonus damage if the target is slower than this card.',
      pt: 'Requer 1 Energia. Causa dano físico igual a 75% do Ataque, mais 15 de dano bônus se o alvo for mais lento que esta carta.',
    },
  },
  tail_drag: {
    flavor: {
      en: 'A sudden orbital curve pulls the target off its line.',
      pt: 'Uma curva orbital repentina tira o alvo da trajetória.',
    },
    mechanics: {
      en: 'Requires 2 Energy. Deals physical damage equal to 50% of Attack. If the hit lands, reduce the target’s Speed by 15 until the end of the turn.',
      pt: 'Requer 2 Energias. Causa dano físico igual a 50% do Ataque. Se acertar, reduz a Velocidade do alvo em 15 até o fim do turno.',
    },
  },
});

export default skills;
