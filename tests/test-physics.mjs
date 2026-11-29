// Tests for Jembatan Kiln physics — written BEFORE the implementation.
// Run: node --test tests/test-physics.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MATERIALS } from '../game/js/physics.js';
import { buildPrebuiltBridge, levelById } from '../game/js/levels.js';
import { createCart, cartReachedFinish, cartIsStuck } from '../game/js/cart.js';
import { createBuilder, builderClick, builderUndo, ghostLoadTest } from '../game/js/bridge.js';

const DT = 1 / 60;

function stepWorld(world, n, drive = 0) {
  for (let i = 0; i < n; i += 1) world.step(DT, drive);
}

// A beam stretched past its break strain must snap.
test('beam breaks when tension exceeds material limit', () => {
  const world = createWorld({ gravity: 0 });
  const a = world.addPoint(0, 0, { pinned: true });
  const b = world.addPoint(100, 0, {});
  const beam = world.addBeam(a, b, 'wood');
  // Yank the free end 11 px past rest in one step: a violent stretch.
  b.x = 111;
  b.px = b.x;
  stepWorld(world, 5);
  assert.equal(beam.broken, true, 'wood beam should break under a violent yank');
});

// A steel beam under the same stretch must survive where wood snaps.
test('steel survives a stretch that breaks wood', () => {
  const world = createWorld({ gravity: 0 });
  const a = world.addPoint(0, 0, { pinned: true });
  const b = world.addPoint(100, 0, {});
  const beam = world.addBeam(a, b, 'steel');
  b.x = 111;
  b.px = b.x;
  stepWorld(world, 5);
  assert.equal(beam.broken, false, 'steel beam should survive the same yank');
});

// A cable only pulls in tension and goes slack under compression.
test('cable holds tension but goes slack in compression', () => {
  const world = createWorld({ gravity: 0 });
  const a = world.addPoint(0, 0, { pinned: true });
  const b = world.addPoint(100, 0, {});
  const cable = world.addCable(a, b);
  // Tension: pull apart a little, cable must pull the point back toward rest length.
  b.x = 105;
  b.px = b.x;
  stepWorld(world, 30);
  const stretched = Math.hypot(b.x - a.x, b.y - a.y);
  assert.ok(stretched < 105, `cable should pull back under tension (got ${stretched})`);
  assert.equal(cable.broken, false);
  // Compression: push together, cable must NOT push the point back out.
  const world2 = createWorld({ gravity: 0 });
  const c = world2.addPoint(0, 0, { pinned: true });
  const d = world2.addPoint(100, 0, {});
  world2.addCable(c, d);
  d.x = 60;
  d.px = d.x;
  stepWorld(world2, 30);
  const squashed = Math.hypot(d.x - c.x, d.y - c.y);
  assert.ok(squashed < 90, `cable must stay slack under compression (got ${squashed})`);
});

// A free point falls under gravity and the solver is deterministic.
test('solver is deterministic across identical runs', () => {
  const run = () => {
    const world = createWorld({ gravity: 900 });
    const a = world.addPoint(0, 0, { pinned: true });
    const b = world.addPoint(80, 0, {});
    world.addBeam(a, b, 'wood');
    stepWorld(world, 120);
    return [b.x, b.y];
  };
  const first = run();
  const second = run();
  assert.deepEqual(first, second, 'identical runs must give identical positions');
});

// The level-2 prebuilt bridge must carry the cart all the way across.
test('cart crosses level 2 on the prebuilt bridge', () => {
  const level = levelById('kiln-gap-pillar');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  buildPrebuiltBridge(world, level);
  const cart = createCart(world, level);
  let reached = false;
  for (let i = 0; i < 60 * 30; i += 1) {
    world.step(DT, 1);
    if (cartReachedFinish(cart, level)) { reached = true; break; }
  }
  assert.equal(reached, true, 'cart should reach the far cliff on the prebuilt bridge');
});

// A bridge of bare wood deck with no truss must collapse under the cart.
test('weak bare-deck bridge collapses under the cart', () => {
  const level = levelById('kiln-gap-pillar');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  // Deck only, no truss, no cables: a flat wood road on long spans.
  const deckY = level.groundY;
  let prev = null;
  for (let x = level.gapX0; x <= level.gapX1; x += 80) {
    const p = world.addPoint(x, deckY, { pinned: x === level.gapX0 || x === level.gapX1 });
    if (prev) world.addBeam(prev, p, 'wood');
    prev = p;
  }
  const cart = createCart(world, level);
  let broken = 0;
  for (let i = 0; i < 60 * 20; i += 1) {
    world.step(DT, 1);
    broken = world.beams.filter((b) => b.broken).length;
    if (broken >= 2) break;
  }
  assert.ok(broken >= 2, `weak deck should break under the cart (broke ${broken})`);
  assert.equal(cartReachedFinish(cart, level), false, 'cart must not finish on a collapsed bridge');
});

// A stuck cart (no forward progress while driving) is detected.
test('stuck cart is detected after no progress', () => {
  const level = levelById('kiln-gap-narrow');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  // No bridge at all: the cart drops into the gap and cannot move forward.
  const cart = createCart(world, level);
  let stuck = false;
  for (let i = 0; i < 60 * 12; i += 1) {
    world.step(DT, 1);
    if (cartIsStuck(cart)) { stuck = true; break; }
  }
  assert.equal(stuck, true, 'cart fallen in the gap should be reported stuck');
});

// Budget: a long steel beam costs more than the same length of wood.
test('steel costs more than wood for the same length', () => {
  const wood = MATERIALS.wood.costPerPx * 100;
  const steel = MATERIALS.steel.costPerPx * 100;
  assert.ok(steel > wood, `steel (${steel}) must cost more than wood (${wood})`);
  assert.ok(MATERIALS.cable.costPerPx < MATERIALS.wood.costPerPx, 'cable must be cheapest per length');
});

// Regression (review): a cart point that dies in the lava marks the cart
// lost at once — the old sunk check needed y > lavaY + 30, but dead points
// stop integrating at lavaY, so the run hung ~3 s on a frozen half-sunk cart.
test('cart is lost promptly when a point dies in the lava', () => {
  const level = levelById('kiln-gap-narrow');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  const cart = createCart(world, level);
  const anyDead = () => cart.rear.dead || cart.front.dead || cart.cargo.dead
    || cart.wheels[0].point.dead || cart.wheels[1].point.dead;
  let deathStep = -1;
  let lostStep = -1;
  for (let i = 0; i < 60 * 12; i += 1) {
    world.step(DT, 1);
    if (deathStep < 0 && anyDead()) deathStep = i;
    if (cart.lost) { lostStep = i; break; }
  }
  assert.ok(deathStep >= 0, 'a cart point should die in the lava with no bridge');
  assert.ok(lostStep >= 0, 'cart should be marked lost');
  assert.ok(lostStep - deathStep <= 5,
    `lost must follow death at once (death at ${deathStep}, lost at ${lostStep})`);
});

// Regression (review): erase refunds half the cost, and undoing the erase
// must pay the refund back — otherwise erase-then-undo mints a free beam.
test('erase then undo restores the exact budget', () => {
  const level = levelById('kiln-gap-narrow');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  const builder = createBuilder(world, level);
  builderClick(builder, 420, 520);
  builderClick(builder, 460, 520);
  const afterPlace = builder.spent;
  assert.ok(afterPlace > 0, 'placing a beam must cost budget');
  const beam = builder.beams[0];
  builder.tool = 'erase';
  builderClick(builder, 440, 520);
  assert.equal(beam.broken, true, 'erase must mark the beam broken');
  assert.ok(builder.spent < afterPlace, 'erase must refund half the cost');
  builderUndo(builder);
  assert.equal(beam.broken, false, 'undo must restore the beam');
  assert.equal(builder.spent, afterPlace,
    `undo must pay the refund back (spent ${builder.spent}, was ${afterPlace})`);
});

// Regression (review): the ghost load-test map is keyed by the live beam
// object, not by clone index — after an erase the clone indices shift and
// an index-keyed map paints the wrong beams.
test('ghost load-test map is keyed by live beam after an erase', () => {
  const level = levelById('kiln-gap-narrow');
  const world = createWorld({ gravity: 900 });
  world.loadLevel(level);
  const builder = createBuilder(world, level);
  const click = (x, y) => builderClick(builder, x, y);
  click(420, 520); click(460, 520);
  click(460, 520); click(500, 520);
  click(500, 520); click(540, 520);
  const [first, middle, third] = builder.beams;
  builder.tool = 'erase';
  click(480, 520);
  assert.equal(middle.broken, true, 'middle beam must be erased');
  const map = ghostLoadTest(builder);
  assert.equal(map.size, 2, `map should hold the 2 live beams (got ${map.size})`);
  assert.ok(map.has(first), 'map must be keyed by the live first beam');
  assert.ok(map.has(third), 'map must be keyed by the live third beam');
  assert.ok(!map.has(middle), 'erased beam must not be in the map');
  assert.ok(typeof map.get(third) === 'number', 'stress ratio must be a number');
});
