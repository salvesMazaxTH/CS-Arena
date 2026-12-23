import passive from './passive.js';
import skills from './skills.js';

// Balance: Assassin de custo 20, referência exata Akane (Campeã, N=1:
// HP 270, ATQ 245, DEF 35, CRI 15%, EVA/RDV 0). HP 135 = 50%; ATQ 100 = 40,8%;
// DEF 15 = 42,9%; CRI 5% arredonda 40% de 15% ao múltiplo de 5 mais próximo.
// Hikari (Assassina, custo 30) é a referência próxima adicional; VEL 90 fica abaixo dela.
export default {
  unreleased:false,
  domains:["tormenta"],
  cardType:"supporter",
  name: 'Formiga Orbital',
  faceText: 'Assassina insetoide que cruza o campo em alta velocidade e transforma cada Basic Strike em uma abertura para escapar.',
  portrait: '/assets/portraits/supporters/formiga_orbital.webp',
  HP: 135,
  Attack: 100,
  Defense: 15,
  Speed: 90,
  Critical: 5,
  Evasion: 0,
  LifeSteal: 0,
  entityType: 'minion',


  species: ['insect', 'ant'],
  passive,
  skills,
  cardText: 'Uma vez por turno, depois de resolver Basic Strike, ganha 25% de Esquiva até o fim do turno. Pique Relativístico pune alvos mais lentos; Arrasto de Cauda reduz a Velocidade do inimigo.',
};
