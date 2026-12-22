import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["furia"],
  cardType:"supporter",
  elementalAffinities:["fire"],
  faceText: 'Brawler ígneo que ganha Ataque quando aliados entram em campo e pode pontuar ao derrotar.',
  name: 'Guerreiro Ígneo', portrait: '/assets/portraits/supporters/guerreiro_igneo.png',
  HP: 170, Attack: 75, Defense: 35, Speed: 60, entityType: 'minion',


  passive, skills,
  cardText: 'Atacante que aproveita inimigos em chamas.',
};
