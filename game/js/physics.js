// Verlet physics core for Jembatan Kiln: points, beams, cables, springs and
// collisions. No DOM here, so Node can import this file for tests.
// A beam breaks when the position correction its constraint has to apply in one
// step (its load) stays above the material's break load: a heavy cart rolling
// over a thin deck bends it until it snaps, which is the failure the player
// reads as "the bridge was too weak", never as a glitch.
export const MATERIALS = {
  wood: { label: 'Kayu', costPerPx: 0.9, breakLoad: 2.0, grip: 1.0, thick: 7 },
  steel: { label: 'Baja', costPerPx: 2.7, breakLoad: 7.0, grip: 1.0, thick: 6 },
  deck: { label: 'Deck', costPerPx: 0.7, breakLoad: 1.9, grip: 1.6, thick: 8 },
  cable: { label: 'Kabel', costPerPx: 0.35, breakLoad: 4.5, grip: 0.0, thick: 2 },
};

export const SOLVER_ITERATIONS = 8;
export const DAMPING = 0.999;

export function createWorld(options = {}) {
  const world = {
    gravity: options.gravity ?? 900,
    points: [],
    beams: [],
    cables: [],
    springs: [],
    grounds: [],
    wheels: [],
    cart: null,
    lavaY: options.lavaY ?? 660,
    lavaX0: options.lavaX0 ?? 0,
    lavaX1: options.lavaX1 ?? 0,
    time: 0,
    events: [],
  };
  world.addPoint = (x, y, opts = {}) => {
    const point = {
      x, y, px: x, py: y,
      invMass: opts.pinned ? 0 : 1 / (opts.mass ?? 1),
      pinned: !!opts.pinned,
      dead: false,
      radius: opts.radius ?? 3,
    };
    world.points.push(point);
    return point;
  };
  world.addBeam = (a, b, material) => {
    const beam = {
      a, b, material,
      rest: Math.hypot(b.x - a.x, b.y - a.y),
      broken: false, stress: 0, stepStress: 0,
    };
    // Bending stiffness: a beam resists rotating at its joints. Brace every
    // pair of beams that share a node with a soft spring between their far
    // ends, so a straight deck stays straight instead of hanging like a chain.
    for (const other of world.beams) {
      if (other.broken) continue;
      let shared = null;
      let farA = null;
      let farB = null;
      if (other.a === a) { shared = a; farA = other.b; farB = b; }
      else if (other.b === a) { shared = a; farA = other.a; farB = b; }
      else if (other.a === b) { shared = b; farA = other.a; farB = a; }
      else if (other.b === b) { shared = b; farA = other.b; farB = a; }
      if (!shared) continue;
      const exists = world.springs.some((s) => (s.a === farA && s.b === farB) || (s.a === farB && s.b === farA));
      if (exists) continue;
      const rest = Math.hypot(farB.x - farA.x, farB.y - farA.y);
      const spring = world.addSpring(farA, farB, rest, 0.35);
      spring.braceFor = [beam, other];
    }
    world.beams.push(beam);
    return beam;
  };
  world.addCable = (a, b) => {
    const cable = {
      a, b, material: 'cable',
      rest: Math.hypot(b.x - a.x, b.y - a.y),
      broken: false, stress: 0, stepStress: 0,
    };
    world.cables.push(cable);
    return cable;
  };
  world.addSpring = (a, b, rest, stiffness) => {
    const spring = { a, b, rest, stiffness };
    world.springs.push(spring);
    return spring;
  };
  // A static ground segment (cliff top, pillar side, valley floor).
  world.addGround = (ax, ay, bx, by) => {
    const segment = { ax, ay, bx, by };
    world.grounds.push(segment);
    return segment;
  };
  world.loadLevel = (level) => {
    world.lavaY = level.lavaY;
    world.lavaX0 = level.gapX0;
    world.lavaX1 = level.gapX1;
    for (const ground of level.grounds) world.addGround(ground[0], ground[1], ground[2], ground[3]);
  };
  world.step = (dt, drive = 0) => stepWorld(world, dt, drive);
  return world;
}

function integratePoint(point, gravity, dt) {
  if (point.pinned || point.dead) return;
  const vx = (point.x - point.px) * DAMPING;
  const vy = (point.y - point.py) * DAMPING;
  point.px = point.x;
  point.py = point.y;
  point.x += vx;
  point.y += vy + gravity * dt * dt;
}

// Solve one distance constraint. Returns the correction length applied.
function solveLink(a, b, rest, stiffness) {
  if (a.dead || b.dead) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return 0;
  const diff = (dist - rest) / dist;
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return 0;
  const scale = diff * stiffness / totalInv;
  const cx = dx * scale;
  const cy = dy * scale;
  a.x += cx * a.invMass;
  a.y += cy * a.invMass;
  b.x -= cx * b.invMass;
  b.y -= cy * b.invMass;
  // The load on the link is the stretch it had to correct this iteration.
  return Math.abs(dist - rest);
}

function closestOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + dx * t, y: ay + dy * t, t };
}

// Push a circle out of a segment. Returns true when contact happened.
function collideCircleSegment(circle, radius, ax, ay, bx, by) {
  const near = closestOnSegment(circle.x, circle.y, ax, ay, bx, by);
  const dx = circle.x - near.x;
  const dy = circle.y - near.y;
  const dist = Math.hypot(dx, dy);
  const minDist = radius;
  if (dist >= minDist || dist === 0) return false;
  const push = (minDist - dist) / dist;
  circle.x += dx * push;
  circle.y += dy * push;
  return true;
}

// A horizontal ground segment is solid floor, not a thin line: a wheel whose
// centre is near the surface from either side is snapped up onto it. Without
// this, a wheel rolling off a sagging deck end crosses the cliff seam below
// the surface line and the corner pushes it down into the lava instead of
// letting it roll up onto the cliff.
function snapWheelToGround(circle, radius, ground) {
  if (Math.abs(ground.ay - ground.by) > 0.01) {
    return collideCircleSegment(circle, radius, ground.ax, ground.ay, ground.bx, ground.by);
  }
  const topY = ground.ay;
  const withinX = circle.x >= ground.ax - 2 && circle.x <= ground.bx + 2;
  if (withinX && circle.y > topY - radius - 8 && circle.y < topY + radius + 8) {
    // A floor stops downward motion: zero the vertical velocity, or gravity
    // accumulates behind the pinned position until the wheel tunnels through.
    circle.y = topY - radius;
    circle.py = circle.y;
    return true;
  }
  return collideCircleSegment(circle, radius, ground.ax, ground.ay, ground.bx, ground.by);
}

// A beam node resting on a horizontal surface: the node's joint sits on the
// beam's centreline, and the beam's top edge is one half-thickness above it,
// so the node rests with its centre one half-thickness BELOW the surface
// (topY + 4). Clamp it there so a deck laid across the pillar is carried by
// the pillar instead of sinking into it — and never yank it up to the
// surface, which would strain the diagonals above it.
function supportNodeOnGround(point, ground) {
  if (Math.abs(ground.ay - ground.by) > 0.01) return false;
  const topY = ground.ay;
  const restY = topY + 4;
  if (point.x < ground.ax - 2 || point.x > ground.bx + 2) return false;
  if (point.y > restY && point.y < restY + 12) {
    point.y = restY;
    point.py = point.y;
    return true;
  }
  return false;
}

function stepWorld(world, dt, drive) {
  world.events = [];
  world.time += dt;
  for (const point of world.points) integratePoint(point, world.gravity, dt);

  // The cart's motor pushes its wheels while they touch something. The push
  // is capped so the cart cruises instead of launching off every bump.
  if (world.cart && drive !== 0) {
    const cart = world.cart;
    for (const wheel of cart.wheels) {
      if (!wheel.contact) continue;
      const point = wheel.point;
      const vx = point.x - point.px;
      const maxVx = 280 * dt;
      if (vx < maxVx) {
        const accel = 1500 * drive;
        point.px -= accel * dt * dt;
        // Cap the speed the motor may add.
        const vxAfter = point.x - point.px;
        if (vxAfter > maxVx) point.px = point.x - maxVx;
      }
    }
  }

  for (let iter = 0; iter < SOLVER_ITERATIONS; iter += 1) {
    for (const beam of world.beams) {
      if (beam.broken) continue;
      const applied = solveLink(beam.a, beam.b, beam.rest, 1);
      if (applied > beam.stepStress) beam.stepStress = applied;
    }
    for (const cable of world.cables) {
      if (cable.broken) continue;
      const dist = Math.hypot(cable.b.x - cable.a.x, cable.b.y - cable.a.y);
      if (dist <= cable.rest) continue; // Cables only hold in tension; slack otherwise.
      const applied = solveLink(cable.a, cable.b, cable.rest, 1);
      if (applied > cable.stepStress) cable.stepStress = applied;
    }
    for (const spring of world.springs) {
      solveLink(spring.a, spring.b, spring.rest, spring.stiffness);
    }
  }

  // Wheels roll on beams and ground; the bridge feels the cart because part
  // of each contact push is handed to the beam's endpoints.
  for (const wheel of world.wheels) {
    const point = wheel.point;
    if (point.dead) continue;
    wheel.contact = false;
    wheel.contactBeam = null;
    for (const beam of world.beams) {
      if (beam.broken || beam.cartPart || beam.a.dead || beam.b.dead) continue;
      const half = MATERIALS[beam.material].thick / 2;
      const near = closestOnSegment(point.x, point.y, beam.a.x, beam.a.y, beam.b.x, beam.b.y);
      const dx = point.x - near.x;
      const dy = point.y - near.y;
      const dist = Math.hypot(dx, dy);
      const minDist = wheel.radius + half;
      if (dist >= minDist || dist === 0) continue;
      const push = (minDist - dist) / dist;
      const ox = dx * push;
      const oy = dy * push;
      point.x += ox * 0.8;
      point.y += oy * 0.8;
      // Hand the rest of the push to the beam so the truss carries the load.
      // The push goes to pinned endpoints too: a pinned anchor gives ~1.6 px
      // under the wheel, and that give is the load path at the cliff seam —
      // skipping it stalls the cart on the deck's last beam (the wheel
      // catches the rigid corner and the run ends at the edge instead of
      // the far cliff). Worlds are fresh per level load, so the drift
      // never accumulates.
      const w = near.t;
      beam.a.x -= ox * 0.2 * (1 - w);
      beam.a.y -= oy * 0.2 * (1 - w);
      beam.b.x -= ox * 0.2 * w;
      beam.b.y -= oy * 0.2 * w;
      wheel.contact = true;
      wheel.contactBeam = beam;
      // Grip: scrub sideways slip a little on deck.
      const grip = MATERIALS[beam.material].grip;
      if (grip > 0) {
        point.px += (point.x - point.px) * 0.012 * grip;
      }
    }
    for (const ground of world.grounds) {
      if (snapWheelToGround(point, wheel.radius, ground)) {
        wheel.contact = true;
      }
    }
  }

  // Beam nodes rest on the ground instead of sinking through the cliffs.
  // Cart points are left to the plain circle collision below the snap: the
  // snap is for things that roll or rest on the surface (wheels, beam nodes),
  // and pinning a chassis point to the floor traps the whole cart.
  const cartPoints = new Set();
  if (world.cart) {
    cartPoints.add(world.cart.rear);
    cartPoints.add(world.cart.front);
    cartPoints.add(world.cart.cargo);
    for (const wheel of world.cart.wheels) cartPoints.add(wheel.point);
  }
  for (const point of world.points) {
    if (point.pinned || point.dead) continue;
    for (const ground of world.grounds) {
      if (cartPoints.has(point)) collideCircleSegment(point, point.radius, ground.ax, ground.ay, ground.bx, ground.by);
      else if (!supportNodeOnGround(point, ground)) collideCircleSegment(point, point.radius, ground.ax, ground.ay, ground.bx, ground.by);
    }
  }

  // Break checks: a single violent yank snaps a piece at once; a steady
  // overload needs a dozen steps of it, so one noisy step never breaks a
  // healthy bridge. Cart parts (chassis, cargo frame) never break. While
  // breaksEnabled is false (the settle phase at the start of a run, and the
  // ghost load test's own settle), stresses are still recorded but nothing
  // snaps — a bridge built frozen must be allowed to find its equilibrium
  // before it is judged.
  if (world.breaksEnabled !== false) {
    for (const beam of world.beams) {
      if (beam.broken || beam.cartPart) continue;
      const limit = MATERIALS[beam.material].breakLoad;
      if (beam.stepStress > limit * 2.5) {
        beam.broken = true;
        world.events.push({ type: 'break', beam });
        continue;
      }
      beam.stress = beam.stress * 0.7 + beam.stepStress * 0.3;
      beam.stepStress = 0;
      beam.overloadSteps = beam.stress > limit ? (beam.overloadSteps ?? 0) + 1 : 0;
      if (beam.overloadSteps >= 12) {
        beam.broken = true;
        world.events.push({ type: 'break', beam });
      }
    }
    for (const cable of world.cables) {
      if (cable.broken) continue;
      const limit = MATERIALS.cable.breakLoad;
      if (cable.stepStress > limit * 2.5) {
        cable.broken = true;
        world.events.push({ type: 'break', beam: cable });
        continue;
      }
      cable.stress = cable.stress * 0.7 + cable.stepStress * 0.3;
      cable.stepStress = 0;
      cable.overloadSteps = cable.stress > limit ? (cable.overloadSteps ?? 0) + 1 : 0;
      if (cable.overloadSteps >= 12) {
        cable.broken = true;
        world.events.push({ type: 'break', beam: cable });
      }
    }
  } else {
    for (const beam of world.beams) {
      beam.stress = beam.stress * 0.7 + beam.stepStress * 0.3;
      beam.stepStress = 0;
      beam.overloadSteps = 0;
    }
    for (const cable of world.cables) {
      cable.stress = cable.stress * 0.7 + cable.stepStress * 0.3;
      cable.stepStress = 0;
      cable.overloadSteps = 0;
    }
  }

  // Anything that sinks into the lava is gone, with a hiss of embers.
  for (const point of world.points) {
    if (point.dead || point.pinned) continue;
    if (point.y > world.lavaY && point.x > world.lavaX0 && point.x < world.lavaX1) {
      point.dead = true;
      world.events.push({ type: 'lava', x: point.x, y: world.lavaY });
    }
  }
  for (const beam of world.beams) {
    if (!beam.broken && (beam.a.dead || beam.b.dead)) {
      beam.broken = true;
      world.events.push({ type: 'break', beam });
    }
  }
  for (const cable of world.cables) {
    if (!cable.broken && (cable.a.dead || cable.b.dead)) {
      cable.broken = true;
      world.events.push({ type: 'break', beam: cable });
    }
  }
  // A broken beam takes its bending braces with it: snapped pieces flop free.
  if (world.springs.some((s) => s.braceFor && s.braceFor.some((b) => b.broken))) {
    world.springs = world.springs.filter((s) => !s.braceFor || !s.braceFor.some((b) => b.broken));
  }

  if (world.cart) world.cart.update(world, dt, drive);
}
