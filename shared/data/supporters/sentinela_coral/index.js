import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["fluxo"],
  cardType:"supporter",
  elementalAffinities:["water"],
  faceText: 'Tanque de apoio que cura e protege aliados com Escudo.',
  name: 'Sentinela Coral', portrait: '/assets/portraits/supporters/sentinela_coral.png',
  HP: 175, Attack: 50, Defense: 70, Speed: 50, entityType: 'minion',


  passive, skills,
  cardText: 'Sustenta aliados com cura e Escudo.',
};
