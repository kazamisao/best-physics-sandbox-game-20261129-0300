// The kiln cart: a two-wheeled hauler with spring suspension and a load of
// ember crates. It drives right while the player holds the run, and it is
// lost when it falls into the lava or stops making progress while driving.
export const WHEEL_RADIUS = 14;

export function createCart(world, level) {
  const startX = level.gapX0 - 130;
  // The road surface is groundY - 4 (deck top edge / cliff top): wheels rest
  // on it, not on the deck centreline.
  const groundY = level.groundY - 4;
  const rear = world.addPoint(startX, groundY - 34, { mass: 6 });
  const front = world.addPoint(startX + 56, groundY - 34, { mass: 6 });
  const rearWheel = world.addPoint(startX + 4, groundY - WHEEL_RADIUS, { mass: 4, radius: WHEEL_RADIUS });
  const frontWheel = world.addPoint(startX + 52, groundY - WHEEL_RADIUS, { mass: 4, radius: WHEEL_RADIUS });
  const cargo = world.addPoint(startX + 28, groundY - 58, { mass: 5 });

  // Rigid chassis and cargo frame (unbreakable cart parts, not bridge beams).
  world.addBeam(rear, front, 'steel').cartPart = true;
  const cargoRear = world.addBeam(rear, cargo, 'steel');
  cargoRear.cartPart = true;
  const cargoFront = world.addBeam(front, cargo, 'steel');
  cargoFront.cartPart = true;
  // Spring suspension: soft vertical links that let the cart bounce over
  // bumps. The cross links are rigid beams, not springs: four springs form
  // a parallelogram that can hold a rotated pose at rest length, so a cart
  // that pitched on the bridge would stay tilted after parking. Rigid
  // cross-beams triangulate the chassis to the wheels and lock the rotation
  // out while the vertical springs keep their travel.
  world.addSpring(rear, rearWheel, 22, 0.8);
  world.addSpring(front, frontWheel, 22, 0.8);
  world.addBeam(rear, frontWheel, 'steel').cartPart = true;
  world.addBeam(front, rearWheel, 'steel').cartPart = true;

  const wheels = [
    { point: rearWheel, radius: WHEEL_RADIUS, contact: false, contactBeam: null },
    { point: frontWheel, radius: WHEEL_RADIUS, contact: false, contactBeam: null },
  ];
  for (const wheel of wheels) world.wheels.push(wheel);

  const cart = {
    rear, front, cargo, wheels,
    lost: false,
    finished: false,
    bestX: startX,
    lastProgressAt: 0,
    stuck: false,
    update(worldRef, dt, drive) {
      const centreX = (rear.x + front.x) / 2;
      if (centreX > this.bestX + 2) {
        this.bestX = centreX;
        this.lastProgressAt = worldRef.time;
      }
      // A cart point that sank into the lava is dead the first step past
      // the lava line, so it can never fall the extra 30 px the old sunk
      // check wanted — treat a dead point as lost at once, or a lava death
      // hangs for the whole 3 s stuck timer on a frozen half-sunk cart.
      if (rear.dead || front.dead || cargo.dead
        || rearWheel.dead || frontWheel.dead) this.lost = true;
      const sunk = rear.y > worldRef.lavaY + 30 || front.y > worldRef.lavaY + 30;
      if (sunk) this.lost = true;
      // Driving for 3 seconds with no forward progress means stuck.
      if (drive !== 0 && !this.finished && !this.lost) {
        if (worldRef.time - this.lastProgressAt > 3) this.stuck = true;
      }
      if (cartReachedFinish(this, level)) this.finished = true;
    },
  };
  world.cart = cart;
  return cart;
}

export function cartCentre(cart) {
  return { x: (cart.rear.x + cart.front.x) / 2, y: (cart.rear.y + cart.front.y) / 2 };
}

export function cartReachedFinish(cart, level) {
  const centre = cartCentre(cart);
  return centre.x > level.gapX1 + 60 && centre.y < level.groundY + 40 && !cart.lost;
}

export function cartIsStuck(cart) {
  return cart.stuck || cart.lost;
}

// Remove a cart from the world (reset): its points die, its beams snap.
export function removeCart(world, cart) {
  for (const point of [cart.rear, cart.front, cart.cargo, cart.wheels[0].point, cart.wheels[1].point]) {
    point.dead = true;
  }
  world.wheels = world.wheels.filter((w) => w !== cart.wheels[0] && w !== cart.wheels[1]);
  world.beams = world.beams.filter((b) => !b.cartPart);
  world.springs = world.springs.filter((s) => {
    const pts = [cart.rear, cart.front, cart.cargo, cart.wheels[0].point, cart.wheels[1].point];
    return !pts.includes(s.a) && !pts.includes(s.b);
  });
  world.cart = null;
}
