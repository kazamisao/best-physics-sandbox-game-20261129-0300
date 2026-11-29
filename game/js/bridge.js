// Build mode for Jembatan Kiln: snap-to-grid nodes, beams in four materials,
// erase and undo, a budget, and the ghost load test ("Uji Beban") that shows
// the stress map before the cart ever rolls.
import { MATERIALS, createWorld } from './physics.js';
import { levelAnchors } from './levels.js';

export const GRID = 20;

export function snap(value) {
  return Math.round(value / GRID) * GRID;
}

export function createBuilder(world, level) {
  const builder = {
    world, level,
    tool: 'wood',
    spent: 0,
    history: [],
    startNode: null,
    ghost: null,
    stressMap: null,
    stressUntil: 0,
    nodes: [],
    beams: [],
    anchors: [],
  };

  // Anchor points on the cliffs, the pillar and the kiln posts.
  for (const anchor of levelAnchors(level)) {
    const point = world.addPoint(anchor.x, anchor.y, { pinned: true });
    point.anchor = true;
    builder.anchors.push(point);
  }
  return builder;
}

export function builderBudgetLeft(builder) {
  return builder.level.budget - builder.spent;
}

function beamCost(material, length) {
  return Math.ceil(length * MATERIALS[material].costPerPx);
}

function nearPoint(builder, x, y, maxDist = 14) {
  let best = null;
  let bestDist = maxDist;
  for (const point of [...builder.anchors, ...builder.nodes]) {
    if (point.dead) continue;
    const dist = Math.hypot(point.x - x, point.y - y);
    if (dist < bestDist) { best = point; bestDist = dist; }
  }
  return best;
}

function beamBetween(builder, a, b) {
  return builder.beams.find((beam) => !beam.broken
    && ((beam.a === a && beam.b === b) || (beam.a === b && beam.b === a)));
}

// Place a beam between two points. Returns an error string, or null on success.
export function placeBeam(builder, a, b) {
  if (a === b) return 'Pilih dua titik yang berbeda.';
  if (beamBetween(builder, a, b)) return 'Balok itu sudah ada.';
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < GRID) return 'Terlalu pendek.';
  if (length > 220) return 'Terlalu panjang — tambah titik di tengah.';
  const cost = beamCost(builder.tool, length);
  if (cost > builderBudgetLeft(builder)) return 'Anggaran tidak cukup.';
  const beam = builder.tool === 'cable'
    ? builder.world.addCable(a, b)
    : builder.world.addBeam(a, b, builder.tool);
  builder.beams.push(beam);
  builder.spent += cost;
  builder.history.push({ type: 'beam', beam, cost });
  return null;
}

// Click handling: first click picks (or creates) a node, second click places.
export function builderClick(builder, x, y) {
  const gx = snap(x);
  const gy = snap(y);
  if (builder.tool === 'erase') return builderErase(builder, gx, gy);
  const point = nearPoint(builder, gx, gy) ?? builder.world.addPoint(gx, gy, { mass: 0.12 });
  const isNew = !builder.nodes.includes(point) && !builder.anchors.includes(point);
  if (isNew) {
    builder.nodes.push(point);
    builder.history.push({ type: 'node', point });
  }
  if (!builder.startNode) {
    builder.startNode = point;
    return null;
  }
  const err = placeBeam(builder, builder.startNode, point);
  if (err && isNew) {
    // A rejected beam leaves no orphan node behind.
    builder.nodes = builder.nodes.filter((p) => p !== point);
    builder.history.pop();
    point.dead = true;
  }
  builder.startNode = null;
  return err;
}

export function builderHover(builder, x, y) {
  if (!builder.startNode || builder.tool === 'erase') { builder.ghost = null; return; }
  builder.ghost = { from: builder.startNode, x: snap(x), y: snap(y) };
}

function builderErase(builder, x, y) {
  let best = null;
  let bestDist = 16;
  for (const beam of builder.beams) {
    if (beam.broken) continue;
    const midX = (beam.a.x + beam.b.x) / 2;
    const midY = (beam.a.y + beam.b.y) / 2;
    const dist = Math.hypot(midX - x, midY - y);
    if (dist < bestDist) { best = beam; bestDist = dist; }
  }
  if (!best) return 'Tidak ada balok di sini.';
  best.broken = true;
  const cost = beamCost(best.material,
    Math.hypot(best.b.x - best.a.x, best.b.y - best.a.y));
  // The refund is stored on the action so undoing the erase can pay it
  // back exactly — without it, erase-then-undo mints a free beam.
  const refund = Math.floor(cost * 0.5);
  builder.spent = Math.max(0, builder.spent - refund);
  builder.history.push({ type: 'erase', beam: best, refund });
  return null;
}

export function builderUndo(builder) {
  const action = builder.history.pop();
  if (!action) return;
  if (action.type === 'beam') {
    action.beam.broken = true;
    builder.beams = builder.beams.filter((b) => b !== action.beam);
    builder.spent = Math.max(0, builder.spent - action.cost);
  } else if (action.type === 'node') {
    action.point.dead = true;
    builder.nodes = builder.nodes.filter((p) => p !== action.point);
  } else if (action.type === 'erase') {
    action.beam.broken = false;
    builder.spent += action.refund ?? 0;
  }
}

// Ghost load test: clone the world, park a heavy load mid-deck, step it, and
// record each beam's peak stress so the build screen can paint the heat map.
export function ghostLoadTest(builder) {
  const clone = cloneWorld(builder.world);
  // Settle the clone first, with breaking disabled, so the stress map
  // shows the load — not the frozen bridge's first-step transient.
  clone.breaksEnabled = false;
  for (let i = 0; i < 30; i += 1) clone.step(1 / 60, 0);
  clone.breaksEnabled = true;
  const midX = (builder.level.gapX0 + builder.level.gapX1) / 2;
  const load = clone.addPoint(midX, builder.level.groundY - 30, { mass: 30 });
  load.py = load.y - 2;
  for (let i = 0; i < 90; i += 1) clone.step(1 / 60, 0);
  const map = new Map();
  // Key the map by the LIVE beam/cable object, not by index: cloneWorld
  // skips broken beams, so clone indices shift after any erase or undo and
  // an index-keyed map paints the wrong beams. The clone carries the
  // live→clone lookup for this.
  for (const beam of builder.world.beams) {
    if (beam.cartPart || beam.broken) continue;
    const twin = clone.beamMap.get(beam);
    if (twin) map.set(beam, twin.stress / MATERIALS[beam.material].breakLoad);
  }
  for (const cable of builder.world.cables) {
    if (cable.broken) continue;
    const twin = clone.cableMap.get(cable);
    if (twin) map.set(cable, twin.stress / MATERIALS.cable.breakLoad);
  }
  builder.stressMap = map;
  builder.stressUntil = performance.now() + 4000;
  return map;
}

// Deep-copy a world of plain points, beams, cables, springs and grounds.
export function cloneWorld(world) {
  const copy = createWorld({ gravity: world.gravity, lavaY: world.lavaY, lavaX0: world.lavaX0, lavaX1: world.lavaX1 });
  // Live→clone lookups so callers can key results by the original object.
  copy.beamMap = new Map();
  copy.cableMap = new Map();
  const pointMap = new Map();
  for (const point of world.points) {
    const next = copy.addPoint(point.x, point.y, { pinned: point.pinned, mass: point.invMass === 0 ? 1 : 1 / point.invMass });
    next.px = point.px;
    next.py = point.py;
    next.dead = point.dead;
    pointMap.set(point, next);
  }
  for (const beam of world.beams) {
    if (beam.broken) continue;
    const next = copy.addBeam(pointMap.get(beam.a), pointMap.get(beam.b), beam.material);
    next.cartPart = beam.cartPart;
    copy.beamMap.set(beam, next);
  }
  for (const cable of world.cables) {
    if (cable.broken) continue;
    const next = copy.addCable(pointMap.get(cable.a), pointMap.get(cable.b));
    copy.cableMap.set(cable, next);
  }
  for (const spring of world.springs) {
    if (spring.braceFor) continue; // Braces are rebuilt by addBeam.
    copy.addSpring(pointMap.get(spring.a), pointMap.get(spring.b), spring.rest, spring.stiffness);
  }
  for (const ground of world.grounds) copy.addGround(ground.ax, ground.ay, ground.bx, ground.by);
  for (const wheel of world.wheels) {
    copy.wheels.push({ point: pointMap.get(wheel.point), radius: wheel.radius, contact: false, contactBeam: null });
  }
  return copy;
}
