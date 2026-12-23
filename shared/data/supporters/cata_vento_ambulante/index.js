import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["tormenta"],
  cardType:"supporter",
  faceText: 'Apoiador que prepara Energia sem custo e cresce ao acumular Momentum.',
  name: 'Cata-Vento Ambulante', portrait: '/assets/portraits/supporters/cata_vento_ambulante.png',
  HP: 175, Attack: 55, Defense: 35, Speed: 90, entityType: 'minion',


  passive, skills,
  cardText: 'Ganha Momentum com novas chegadas, cresce com a reserva de Momentum e prepara Energia em aliados.',
};
