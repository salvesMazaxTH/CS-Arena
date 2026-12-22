export default {
  name: "Stoneward",
  unreleased: true,
  releaseHold: "resource-system-refactor",
  releaseDate: "2026-09-23",
  portrait: "/assets/portraits/yresa_sentinel.webp",

  HP: 165,
  Attack: 50,
  Defense: 115,
  Speed: 15,

  classKey: "tank",
  species: ["golem"],
  elementalAffinities: ["earth"],

  // Minion: enters play through Yrêsa's Stoneward's Shape, never through selection.
  entityType: "minion",
};
