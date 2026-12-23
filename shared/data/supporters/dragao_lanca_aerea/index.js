import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["tormenta"],
  cardType:"supporter",
  faceText: 'Dragão quadrúpede veloz que mergulha sobre a presa e perfura sua guarda com a cabeça em forma de lança.',
  name: 'Lança-Aérea',
  portrait: '/assets/portraits/supporters/dragao_lanca_aerea.png',
  HP: 130,
  Attack: 100,
  Defense: 15,
  Speed: 85,
  Critical: 5,
  Evasion: 0,
  LifeSteal: 0,
  entityType: 'minion',


  species: ['dragon', 'sky-lance dragon'],
  passive,
  skills,
  cardText: 'Uma vez por turno, ao resolver uma de suas habilidades de ataque, sua equipe ganha 5 de Momentum. Mergulho Lança-Aérea reduz a Velocidade do alvo; Perfuração Terminal ignora parte da Defesa.',
};
