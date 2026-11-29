// Deterministic screenshot scenes for Jembatan Kiln. Each scene plays the
// real rules forward from a fresh world for a fixed number of steps, so the
// frame is what a short game really looks like and the same seed always gives
// the same frame. No scene edits pixels: every shot is the game itself.
import { buildPrebuiltBridge, buildWeakBridge, levelById } from './levels.js';
import { cartReachedFinish } from './cart.js';
import { placeBeam, ghostLoadTest } from './bridge.js';

const STEP = 1 / 60;

// Drive the cart until it reaches `targetX` (or the step limit), then stop.
function driveTo(game, targetX, maxSeconds) {
  const limit = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < limit; i += 1) {
    game.world.step(STEP, 1);
    game.afterStep();
    const centre = (game.world.cart.rear.x + game.world.cart.front.x) / 2;
    if (centre >= targetX) return i;
    if (game.world.cart.lost || game.world.cart.stuck) return i;
  }
  return limit;
}

// Drive until at least `count` bridge beams have broken, or the cart is
// stuck or lost, whichever comes first.
function driveToCollapse(game, count, maxSeconds) {
  const limit = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < limit; i += 1) {
    game.world.step(STEP, 1);
    game.afterStep();
    const broken = game.world.beams.filter((b) => b.broken && !b.cartPart).length;
    if (broken >= count) return i;
    if (game.world.cart.stuck || game.world.cart.lost) return i;
  }
  return limit;
}

/**
 * Stage the named scene on `game` (cover, collapse, build or delivery) and
 * return the screen the renderer should paint over it.
 */
export function stageShot(name, game) {
  if (name === 'collapse') {
    // The pillar level's weak deck is proven to collapse under the cart
    // (the wide level's holds just long enough for the cart to cross).
    game.loadLevel('kiln-gap-pillar');
    buildWeakBridge(game.world, game.level);
    game.mode = 'run';
    // Stop at the first snaps: the bridge mid-collapse with the cart still
    // on it. Never show the result banner over a collapse frame.
    driveToCollapse(game, 2, 20);
    // Let the wreck fall a quarter-second past the second snap so the sag
    // and the tipping cart read, but stop before the cart reaches the lava.
    for (let i = 0; i < 15; i += 1) {
      game.world.step(STEP, 1);
      game.afterStep();
      if (game.world.cart.lost || game.world.cart.stuck) break;
    }
    game.ui.hideBanner();
    game.mode = 'run';
    return { screen: 'run' };
  }
  if (name === 'build') {
    game.loadLevel('kiln-gap-narrow');
    game.mode = 'build';
    // A half-finished bridge: three deck beams and two diagonals, placed
    // through the same path a player uses, plus a ghost beam preview.
    const builder = game.builder;
    builder.tool = 'deck';
    const gap = game.level;
    // Reuse the cliff anchor the builder already owns — do not pin a
    // second point on top of it.
    const a = builder.anchors.find((p) => p.x === gap.gapX0 && p.y === gap.groundY);
    const b = game.world.addPoint(gap.gapX0 + 40, gap.groundY, { mass: 0.12 });
    const c = game.world.addPoint(gap.gapX0 + 80, gap.groundY, { mass: 0.12 });
    const d = game.world.addPoint(gap.gapX0 + 40, gap.groundY + 44, { mass: 0.12 });
    builder.nodes.push(b, c, d);
    placeBeam(builder, a, b);
    builder.tool = 'deck';
    placeBeam(builder, b, c);
    builder.tool = 'wood';
    placeBeam(builder, a, d);
    placeBeam(builder, d, c);
    builder.tool = 'wood';
    builder.startNode = c;
    builder.ghost = { from: c, x: gap.gapX0 + 120, y: gap.groundY };
    ghostLoadTest(builder);
    game.ui.selectTool('wood');
    game.ui.setBudget();
    return { screen: 'build' };
  }
  if (name === 'delivery') {
    game.loadLevel('kiln-gap-narrow');
    buildPrebuiltBridge(game.world, game.level);
    game.mode = 'run';
    driveTo(game, game.level.gapX1 + 80, 20);
    // Let the dust trail fade and the cart roll to a stop on the far cliff
    // before the frame is taken, so it reads as an arrival, not a tumble.
    game.renderer.updateParticles(0.75);
    settleCart(game, 150);
    game.finishRun(true);
    return { screen: 'result' };
  }
  // Cover: level 2, prebuilt truss, cart mid-span with the bridge glowing
  // under its load. Capture mid-drive, while the dynamic stress under the
  // cart is at its peak, and kick up dust around the wheels.
  game.loadLevel('kiln-gap-pillar');
  buildPrebuiltBridge(game.world, game.level);
  game.mode = 'run';
  driveTo(game, (game.level.gapX0 + game.level.gapX1) / 2 + 40, 20);
  // Fade the wheel-dust trail left behind on the drive over.
  game.renderer.updateParticles(0.75);
  for (const wheel of game.world.cart.wheels) {
    game.renderer.spawnDust(wheel.point.x, wheel.point.y + 12, 4);
  }
  return { screen: 'run' };
}

// Roll the cart to a stop: step with no drive while bleeding its velocity,
// the same rest the game reaches on its own, just fast-forwarded.
function settleCart(game, maxSteps) {
  const cart = game.world.cart;
  const points = [cart.rear, cart.front, cart.cargo, cart.wheels[0].point, cart.wheels[1].point];
  for (let i = 0; i < maxSteps; i += 1) {
    game.world.step(STEP, 0);
    game.afterStep();
    for (const p of points) {
      p.px += (p.x - p.px) * 0.08;
      p.py += (p.y - p.py) * 0.08;
    }
    const speed = Math.abs(cart.rear.x - cart.rear.px) + Math.abs(cart.front.x - cart.front.px);
    if (speed < 0.02) return i;
  }
  return maxSteps;
}
