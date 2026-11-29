// The three kiln-valley levels and the bridges the game pre-builds for its
// photo scenes and its delivery run. A level is a gap between two cliffs over
// lava; the player spans it with beams, cables and deck inside a budget.
export const LEVELS = [
  {
    id: 'kiln-gap-narrow',
    name: 'Jurang Sempit',
    width: 1500,
    gapX0: 420,
    gapX1: 680,
    groundY: 520,
    lavaY: 660,
    budget: 1200,
    cargo: 2,
    grounds: [
      // Cliff tops sit at 516: flush with the deck beams' road surface
      // (centre 520, top edge 516), so wheels never jam on a lip.
      [0, 516, 420, 516],
      [680, 516, 1500, 516],
    ],
  },
  {
    id: 'kiln-gap-pillar',
    name: 'Pilar Tengah',
    width: 1700,
    gapX0: 380,
    gapX1: 820,
    groundY: 520,
    lavaY: 660,
    budget: 1800,
    cargo: 3,
    grounds: [
      [0, 516, 380, 516],
      [820, 516, 1700, 516],
      // The pillar stands mid-gap; its top is a third anchor. Its top is at
      // y=516 so the road over it is flush with the deck beams (centre 520,
      // top edge 516): no lip for the wheels to jam on.
      [560, 516, 640, 516],
      [560, 516, 560, 660],
      [640, 516, 640, 660],
    ],
  },
  {
    id: 'kiln-gap-wide',
    name: 'Jurang Lebar',
    width: 1900,
    gapX0: 360,
    gapX1: 920,
    groundY: 520,
    lavaY: 660,
    budget: 2600,
    cargo: 4,
    grounds: [
      [0, 516, 360, 516],
      [920, 516, 1900, 516],
    ],
  },
];

export function levelById(id) {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0];
}

// Anchor points the player (and the prebuilt bridges) may build from: cliff
// edges, a lower truss line, the pillar top, and two kiln posts above the gap
// that cables can hang from.
export function levelAnchors(level) {
  const anchors = [
    { x: level.gapX0, y: level.groundY },
    { x: level.gapX0, y: level.groundY + 44 },
    { x: level.gapX1, y: level.groundY },
    { x: level.gapX1, y: level.groundY + 44 },
    { x: level.gapX0 - 60, y: level.groundY - 70 },
    { x: level.gapX1 + 60, y: level.groundY - 70 },
  ];
  if (level.id === 'kiln-gap-pillar') {
    anchors.push({ x: 560, y: level.groundY });
    anchors.push({ x: 640, y: level.groundY });
    anchors.push({ x: 600, y: level.groundY + 44 });
  }
  return anchors;
}

// A sturdy truss the game can drive across: a deck at road level, a lower
// chord, diagonals between them, and cables from the kiln posts on wide gaps.
export function buildPrebuiltBridge(world, level) {
  const step = 40;
  const deckY = level.groundY;
  const lowY = level.groundY + 44;
  const deckNodes = [];
  const lowNodes = [];
  const anchorAt = (x, y) => {
    const existing = world.points.find((p) => p.pinned && Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1);
    if (existing) return existing;
    return world.addPoint(x, y, { pinned: true });
  };
  for (let x = level.gapX0; x <= level.gapX1; x += step) {
    const pinned = x === level.gapX0 || x === level.gapX1 || (level.id === 'kiln-gap-pillar' && (x === 560 || x === 600 || x === 640));
    // Light nodes: the bridge's own weight is small next to the cart's, so
    // a truss fails under the cart, not under itself.
    deckNodes.push(world.addPoint(x, deckY, { pinned, mass: 0.12 }));
    lowNodes.push(world.addPoint(x, lowY, { pinned, mass: 0.12 }));
  }
  for (let i = 0; i + 1 < deckNodes.length; i += 1) {
    world.addBeam(deckNodes[i], deckNodes[i + 1], 'deck');
    world.addBeam(lowNodes[i], lowNodes[i + 1], 'wood');
    world.addBeam(deckNodes[i], lowNodes[i + 1], 'wood');
    world.addBeam(lowNodes[i], deckNodes[i + 1], 'wood');
    world.addBeam(deckNodes[i], lowNodes[i], 'wood');
  }
  // Cables from the kiln posts to the middle of the deck on the wide gap.
  if (level.id === 'kiln-gap-wide') {
    const mid = deckNodes[Math.floor(deckNodes.length / 2)];
    const postL = anchorAt(level.gapX0 - 60, level.groundY - 70);
    const postR = anchorAt(level.gapX1 + 60, level.groundY - 70);
    world.addCable(postL, mid);
    world.addCable(postR, mid);
  }
}

// A deliberately weak bridge: flat wood deck on long 80 px spans, no truss,
// no cables. The long spans sag under the cart until the beams snap —
// which is what a careless build becomes.
export function buildWeakBridge(world, level) {
  const step = 80;
  let prev = null;
  for (let x = level.gapX0; x <= level.gapX1; x += step) {
    const pinned = x === level.gapX0 || x === level.gapX1;
    const node = world.addPoint(x, level.groundY, { pinned, mass: 0.12 });
    if (prev) world.addBeam(prev, node, 'wood');
    prev = node;
  }
}
