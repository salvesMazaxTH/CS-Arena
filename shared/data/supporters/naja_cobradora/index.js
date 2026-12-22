import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["natureza"],
  cardType:"supporter",
  elementalAffinities:["poison"],
  faceText: 'Assassina que aplica Veneno e causa dano extra contra alvos envenenados.',
  name: 'Naja Cobradora', portrait: '/assets/portraits/supporters/naja_cobradora.png',
  HP: 135, Attack: 95, Defense: 15, Speed: 70, entityType: 'minion',


  passive, skills,
  cardText: 'Aplica veneno e pune alvos já envenenados.',
};
