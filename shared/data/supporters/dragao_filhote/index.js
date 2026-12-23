import passive from './passive.js';
import skills from './skills.js';

export default {
  unreleased:false,
  domains:["furia"],
  cardType:"supporter",
  faceText: 'Dragão jovem de Fogo, quadrúpede e animalesco, que protege sua linhagem e ataca com garras em brasa.',
  name: 'Dragão Filhote',
  portrait: '/assets/portraits/supporters/dragao_filhote.webp',
  HP: 160,
  Attack: 75,
  Defense: 45,
  Speed: 55,
  Critical: 0,
  Evasion: 0,
  LifeSteal: 0,
  entityType: 'minion',


  elementalAffinities: ['fire'],
  species: ['dragon'],
  passive,
  skills,
  cardText: 'Uma vez por turno, quando outro Dragão ou Dragonoide entra em campo, ele recebe 15 de Escudo. A Fagulha Perfurante aplica Queimando; as Garras Incandescentes causam dano extra contra alvos Queimando.',
};
