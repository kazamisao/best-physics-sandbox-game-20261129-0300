// Canvas renderer for Jembatan Kiln: dusk kiln valley, rocky cliffs, glowing
// lava, textured beams with a live stress colour, the ember cart, and dust,
// debris, smoke and ember particles. Everything is drawn from code; no image
// files are loaded.
import { MATERIALS } from './physics.js';
import { createRng } from './rng.js';

const VIEW_W = 1280;
const VIEW_H = 720;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const rng = createRng(20261129);
  // Fixed speckles for the cliffs, so the rock texture never shimmers.
  const speckles = [];
  for (let i = 0; i < 420; i += 1) {
    speckles.push({ x: rng() * 2000, y: rng() * 260, r: 1 + rng() * 3, a: 0.08 + rng() * 0.22 });
  }
  const particles = [];
  const renderer = {
    particles,
    camera: { x: 0, y: 0, scale: 1 },
    spawnDust(x, y, n = 1) {
      for (let i = 0; i < n; i += 1) {
        particles.push({ kind: 'dust', x: x + (rng() - 0.5) * 20, y: y - rng() * 4, vx: (rng() - 0.5) * 30, vy: -10 - rng() * 25, life: 0.7, max: 0.7, size: 3 + rng() * 4 });
      }
    },
    spawnDebris(x, y, color) {
      for (let i = 0; i < 10; i += 1) {
        particles.push({ kind: 'debris', x, y, vx: (rng() - 0.5) * 260, vy: -40 - rng() * 160, life: 1.1, max: 1.1, size: 2 + rng() * 4, color });
      }
    },
    spawnEmbers(x, y) {
      for (let i = 0; i < 8; i += 1) {
        particles.push({ kind: 'ember', x: x + (rng() - 0.5) * 24, y, vx: (rng() - 0.5) * 40, vy: -60 - rng() * 90, life: 0.9, max: 0.9, size: 2 + rng() * 3 });
      }
    },
    updateParticles(dt) {
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'debris') p.vy += 500 * dt;
        if (p.kind === 'dust') p.vx *= 0.98;
      }
      if (particles.length > 400) particles.splice(0, particles.length - 400);
    },
    draw(game, time) {
      const level = game.level;
      const world = game.world;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // Dusk sky over the kiln valley.
      const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      sky.addColorStop(0, '#241a33');
      sky.addColorStop(0.55, '#4a2b3d');
      sky.addColorStop(0.8, '#7a3b2e');
      sky.addColorStop(1, '#2a1410');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      // Kiln chimneys on the horizon.
      ctx.fillStyle = '#1c1426';
      for (let i = 0; i < 7; i += 1) {
        const x = 60 + i * 180 + (i % 2) * 40;
        const h = 90 + (i % 3) * 45;
        ctx.fillRect(x, 300 - h, 46, h);
        ctx.fillRect(x + 8, 300 - h - 16, 30, 16);
        ctx.fillStyle = 'rgba(255,120,40,0.5)';
        ctx.fillRect(x + 12, 300 - h - 12, 22, 6);
        ctx.fillStyle = '#1c1426';
      }

      const cam = this.camera;
      ctx.save();
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.x, -cam.y);

      // Lava: a glowing river at the bottom of the gap.
      const lavaGrad = ctx.createLinearGradient(0, level.lavaY, 0, level.lavaY + 60);
      lavaGrad.addColorStop(0, '#ff7a1a');
      lavaGrad.addColorStop(0.4, '#e63d00');
      lavaGrad.addColorStop(1, '#7a1500');
      ctx.fillStyle = lavaGrad;
      ctx.fillRect(level.gapX0 - 20, level.lavaY, level.gapX1 - level.gapX0 + 40, 90);
      ctx.fillStyle = 'rgba(255,190,80,0.85)';
      for (let i = 0; i < 14; i += 1) {
        // JS % goes negative for a negative operand, which would put a
        // bubble up to 18 px left of the gap — wrap it back into range.
        const span = level.gapX1 - level.gapX0;
        const raw = (i * 53 + Math.sin(time * 0.7 + i) * 18) % span;
        const bx = level.gapX0 + ((raw + span) % span);
        const by = level.lavaY + 6 + ((i * 29) % 26);
        ctx.beginPath();
        ctx.arc(bx, by, 3 + Math.sin(time * 2 + i * 2) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cliffs: dark rock with speckles and a hot rim where the lava glows.
      this.drawCliffs(level, time);

      // Build grid.
      if (game.mode === 'build') this.drawGrid(level);

      // Beams, cables and nodes.
      this.drawStructure(game, time);

      // The cart.
      if (world.cart) this.drawCart(world.cart, time);

      // Particles.
      for (const p of particles) this.drawParticle(p);

      // Ghost beam preview while placing.
      const builder = game.builder;
      if (builder && builder.ghost && game.mode === 'build') {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(builder.ghost.from.x, builder.ghost.from.y);
        ctx.lineTo(builder.ghost.x, builder.ghost.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      // Stress legend and vignette live in screen space.
      if (game.mode === 'build') this.drawLegend(game);
    },
    drawCliffs(level, time) {
      // Left cliff, right cliff, pillar: filled rock polygons.
      const rock = '#3a2f2a';
      const rockTop = '#57453a';
      const drawRock = (x0, x1, topY) => {
        ctx.fillStyle = rock;
        ctx.beginPath();
        ctx.moveTo(x0, topY);
        ctx.lineTo(x1, topY);
        ctx.lineTo(x1, 720);
        ctx.lineTo(x0, 720);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rockTop;
        ctx.fillRect(x0, topY - 4, x1 - x0, 8);
        // Hot rim glow on the gap edges.
        const glow = ctx.createLinearGradient(x0, 0, x0 + 26, 0);
        glow.addColorStop(0, 'rgba(255,110,30,0.35)');
        glow.addColorStop(1, 'rgba(255,110,30,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x0, topY, 26, 720 - topY);
      };
      drawRock(-100, level.gapX0, level.groundY);
      drawRock(level.gapX1, level.width + 100, level.groundY);
      if (level.id === 'kiln-gap-pillar') {
        ctx.fillStyle = rock;
        ctx.beginPath();
        ctx.moveTo(560, 516);
        ctx.lineTo(640, 516);
        ctx.lineTo(640, 720);
        ctx.lineTo(560, 720);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rockTop;
        ctx.fillRect(560, 512, 80, 8);
      }
      // Speckles.
      for (const s of speckles) {
        ctx.fillStyle = `rgba(210,180,150,${s.a})`;
        ctx.beginPath();
        ctx.arc(s.x, level.groundY + 30 + s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      void time;
    },
    drawGrid(level) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= level.width; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, 380);
        ctx.lineTo(x, 660);
        ctx.stroke();
      }
      for (let y = 380; y <= 660; y += 20) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(level.width, y);
        ctx.stroke();
      }
    },
    drawStructure(game, time) {
      const world = game.world;
      const builder = game.builder;
      const showStress = game.mode === 'build' && builder && builder.stressMap
        && performance.now() < builder.stressUntil;
      // Cables first (behind beams).
      world.cables.forEach((cable) => {
        if (cable.broken || cable.a.dead || cable.b.dead) return;
        let ratio = cable.stress / MATERIALS.cable.breakLoad;
        if (showStress) ratio = builder.stressMap.get(cable) ?? ratio;
        ctx.strokeStyle = ratio > 0.55 ? '#ff5a2a' : ratio > 0.3 ? '#ffb13d' : '#2b2320';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cable.a.x, cable.a.y);
        ctx.lineTo(cable.b.x, cable.b.y);
        ctx.stroke();
      });
      world.beams.forEach((beam) => {
        if (beam.broken || beam.a.dead || beam.b.dead) return;
        const mat = MATERIALS[beam.material];
        let ratio = beam.stress / mat.breakLoad;
        if (showStress && !beam.cartPart) ratio = builder.stressMap.get(beam) ?? ratio;
        if (beam.cartPart) {
          ctx.strokeStyle = '#5c4a33';
          ctx.lineWidth = 5;
        } else if (ratio > 0.55) {
          ctx.strokeStyle = '#ff3d1e';
          ctx.lineWidth = mat.thick;
        } else if (ratio > 0.3) {
          ctx.strokeStyle = '#ffb13d';
          ctx.lineWidth = mat.thick;
        } else if (beam.material === 'wood') {
          ctx.strokeStyle = '#8a5a28';
          ctx.lineWidth = mat.thick;
        } else if (beam.material === 'steel') {
          ctx.strokeStyle = '#9aa4ad';
          ctx.lineWidth = mat.thick;
        } else {
          ctx.strokeStyle = '#6e4a22';
          ctx.lineWidth = mat.thick;
        }
        ctx.beginPath();
        ctx.moveTo(beam.a.x, beam.a.y);
        ctx.lineTo(beam.b.x, beam.b.y);
        ctx.stroke();
        // Wood grain / steel rivets along the beam.
        if (!beam.cartPart && beam.material !== 'cable') {
          const len = Math.hypot(beam.b.x - beam.a.x, beam.b.y - beam.a.y);
          const nx = (beam.b.x - beam.a.x) / len;
          const ny = (beam.b.y - beam.a.y) / len;
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          for (let d = 10; d < len - 6; d += 18) {
            ctx.beginPath();
            ctx.arc(beam.a.x + nx * d, beam.a.y + ny * d, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // Smoke wisps off a beam about to snap are spawned by the game loop,
        // never here: rendering must stay deterministic for staged shots.
      });
      void time;
      // Anchor bolts and free nodes.
      if (builder && game.mode === 'build') {
        for (const point of builder.anchors) {
          ctx.fillStyle = '#d8d3c8';
          ctx.beginPath();
          ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3a2f2a';
          ctx.beginPath();
          ctx.arc(point.x, point.y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const point of builder.nodes) {
          if (point.dead) continue;
          ctx.fillStyle = builder.startNode === point ? '#ffe08a' : '#cbb98f';
          ctx.beginPath();
          ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    drawCart(cart, time) {
      const rear = cart.rear;
      const front = cart.front;
      // Wheels with spokes.
      for (const wheel of cart.wheels) {
        const p = wheel.point;
        ctx.fillStyle = '#241a12';
        ctx.beginPath();
        ctx.arc(p.x, p.y, wheel.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c8b18a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, wheel.radius - 3, 0, Math.PI * 2);
        ctx.stroke();
        const angle = time * 2 + (wheel === cart.wheels[0] ? 0 : 0.6);
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(angle) * 10, p.y - Math.sin(angle) * 10);
        ctx.lineTo(p.x + Math.cos(angle) * 10, p.y + Math.sin(angle) * 10);
        ctx.moveTo(p.x - Math.cos(angle + 1.57) * 10, p.y - Math.sin(angle + 1.57) * 10);
        ctx.lineTo(p.x + Math.cos(angle + 1.57) * 10, p.y + Math.sin(angle + 1.57) * 10);
        ctx.stroke();
      }
      // Chassis bed.
      ctx.strokeStyle = '#5c4a33';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(rear.x, rear.y);
      ctx.lineTo(front.x, front.y);
      ctx.stroke();
      // Ember crates on the bed, glowing.
      const cargo = cart.cargo;
      const glow = 0.6 + Math.sin(time * 3) * 0.25;
      ctx.fillStyle = `rgba(255,110,20,${glow})`;
      ctx.beginPath();
      ctx.arc(cargo.x, cargo.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a4a1e';
      ctx.fillRect(cargo.x - 11, cargo.y - 8, 22, 16);
      ctx.strokeStyle = '#3a2410';
      ctx.lineWidth = 2;
      ctx.strokeRect(cargo.x - 11, cargo.y - 8, 22, 16);
      ctx.fillStyle = '#ffb13d';
      ctx.fillRect(cargo.x - 6, cargo.y - 3, 12, 6);
    },
    drawParticle(p) {
      const alpha = Math.max(0, p.life / p.max);
      if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(200,180,150,${alpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha)), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(120,110,105,${alpha * 0.45})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha) * 1.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'ember') {
        ctx.fillStyle = `rgba(255,${120 + Math.floor(alpha * 80)},30,${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color || '#8a5a28';
        ctx.globalAlpha = alpha;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        ctx.globalAlpha = 1;
      }
    },
    drawLegend(game) {
      const builder = game.builder;
      if (!builder || !builder.stressMap || performance.now() >= builder.stressUntil) return;
      ctx.fillStyle = 'rgba(20,14,10,0.85)';
      ctx.fillRect(16, 96, 210, 64);
      ctx.fillStyle = '#fff';
      ctx.font = '13px sans-serif';
      ctx.fillText('Uji Beban — peta tegangan', 26, 116);
      const items = [['#3fae5a', 'aman'], ['#ffb13d', 'terbebani'], ['#ff3d1e', 'kritis']];
      items.forEach(([color, label], i) => {
        ctx.fillStyle = color;
        ctx.fillRect(26, 126 + i * 14, 14, 8);
        ctx.fillStyle = '#ddd';
        ctx.fillText(label, 48, 134 + i * 14);
      });
    },
  };
  return renderer;
}
