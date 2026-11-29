// Boot and the one loop for Jembatan Kiln: input is read every frame, the
// world advances in fixed 1/60 s steps, and the renderer paints what is
// there. The game moves between build, run and result screens.
// ?shot=cover|collapse|build|delivery stages that scene instead of running
// the loop, paints it twice and sets window.__shotReady for a screenshot.
import { createWorld, MATERIALS } from './physics.js';
import { levelById, LEVELS } from './levels.js';
import { createBuilder, builderClick, builderHover, builderUndo, ghostLoadTest, builderBudgetLeft } from './bridge.js';
import { createCart, removeCart, cartReachedFinish, cartIsStuck } from './cart.js';
import { createRenderer } from './render.js';
import { createUi } from './ui.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const VIEW_W = 1280;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const elements = {
  toolButtons: [...document.querySelectorAll('[data-tool]')],
  undoBtn: document.getElementById('undo'),
  testBtn: document.getElementById('test-load'),
  runBtn: document.getElementById('run'),
  buildBtn: document.getElementById('back-build'),
  levelSelect: document.getElementById('level'),
  speed: document.getElementById('speed'),
  speedLabel: document.getElementById('speed-label'),
  soundBtn: document.getElementById('sound'),
  titleBtn: document.getElementById('title-start'),
  title: document.getElementById('title'),
  budget: document.getElementById('budget'),
  score: document.getElementById('score'),
  levelName: document.getElementById('level-name'),
  hint: document.getElementById('hint'),
  banner: document.getElementById('banner'),
  bannerTitle: document.getElementById('banner-title'),
  bannerSub: document.getElementById('banner-sub'),
};

const game = {
  world: null,
  level: LEVELS[0],
  builder: null,
  renderer: createRenderer(canvas),
  audio: createAudio(),
  mode: 'build',
  score: 0,
  speed: 1,
  runStartedAt: 0,
  runSeconds: 0,
  finished: false,
  ui: null,

  loadLevel(id) {
    const level = levelById(id);
    this.level = level;
    this.world = createWorld({ gravity: 900 });
    this.world.loadLevel(level);
    this.builder = createBuilder(this.world, level);
    createCart(this.world, level);
    this.mode = 'build';
    this.finished = false;
    this.score = 0;
    this.ui.hideBanner();
    this.ui.setBudget();
    this.ui.setScore();
    this.ui.setLevelName();
    this.ui.setHint('Bangun jembatan dari tebing ke tebing, lalu jalankan gerobak.');
    if (elements.levelSelect.querySelector(`option[value="${id}"]`)) {
      elements.levelSelect.value = id;
    }
    this.frameCamera(0);
  },
  frameCamera(time) {
    const level = this.level;
    const renderer = this.renderer;
    if (this.mode === 'build') {
      const scale = Math.min(1, VIEW_W / (level.width + 60));
      renderer.camera.scale = scale;
      renderer.camera.x = (level.width - VIEW_W / scale) / 2;
      renderer.camera.y = 0;
    } else if (this.world.cart) {
      renderer.camera.scale = 1;
      const centre = (this.world.cart.rear.x + this.world.cart.front.x) / 2;
      const target = Math.max(0, Math.min(level.width - VIEW_W, centre - 420));
      renderer.camera.x += (target - renderer.camera.x) * 0.08;
      renderer.camera.y = 0;
    }
    void time;
  },
  // Jump the camera straight to its run-mode target (staged shots paint once).
  // Staged shots pull back to 0.9× and lift the frame so the lava and the
  // whole bridge read instead of the toolbar covering them.
  snapCamera() {
    const level = this.level;
    const renderer = this.renderer;
    if (this.shotMode) {
      if (this.mode === 'build') {
        const scale = Math.min(0.9, VIEW_W / (level.width + 60));
        renderer.camera.scale = scale;
        renderer.camera.x = (level.width - VIEW_W / scale) / 2;
        renderer.camera.y = -20;
      } else if (this.world.cart) {
        // Full scale, lifted so the lava reads above the toolbar: a world
        // point maps to (y - cam.y), so a positive cam.y moves it up-screen.
        renderer.camera.scale = 1;
        const centre = (this.world.cart.rear.x + this.world.cart.front.x) / 2;
        renderer.camera.x = Math.max(0, Math.min(level.width - VIEW_W, centre - VIEW_W / 2));
        renderer.camera.y = 120;
      }
      return;
    }
    if (this.mode === 'build') {
      const scale = Math.min(1, VIEW_W / (level.width + 60));
      renderer.camera.scale = scale;
      renderer.camera.x = (level.width - VIEW_W / scale) / 2;
      renderer.camera.y = 0;
    } else if (this.world.cart) {
      renderer.camera.scale = 1;
      const centre = (this.world.cart.rear.x + this.world.cart.front.x) / 2;
      renderer.camera.x = Math.max(0, Math.min(level.width - VIEW_W, centre - 420));
      renderer.camera.y = 0;
    }
  },
  startRun() {
    if (this.mode !== 'build') return;
    this.audio.ensure();
    // Let the frozen-built bridge find its equilibrium first: thirty steps
    // with breaking disabled, so the settling transient cannot snap a beam
    // before the cart has even moved. Only then does the run begin.
    this.world.breaksEnabled = false;
    for (let i = 0; i < 30; i += 1) this.world.step(STEP, 0);
    this.world.breaksEnabled = true;
    this.world.events.length = 0;
    this.mode = 'run';
    this.finished = false;
    this.runStartedAt = performance.now();
    this.resetCart();
    this.ui.setHint('Gerobak jalan! Awasi tegangan — merah berarti hampir putus.');
    document.getElementById('run').textContent = 'Reset gerobak';
  },
  resetCart() {
    if (this.world.cart) removeCart(this.world, this.world.cart);
    createCart(this.world, this.level);
    this.runStartedAt = performance.now();
    this.finished = false;
    this.ui.hideBanner();
    if (this.mode === 'result') this.mode = 'run';
  },
  backToBuild() {
    this.mode = 'build';
    this.resetCart();
    this.ui.hideBanner();
    this.ui.setHint('Perbaiki jembatanmu, lalu jalankan lagi.');
    document.getElementById('run').textContent = 'Jalankan gerobak';
    this.frameCamera(0);
  },
  undo() {
    builderUndo(this.builder);
    this.ui.setBudget();
  },
  ghostTest() {
    ghostLoadTest(this.builder);
    this.audio.blip(660, 0.12, 'triangle', 0.06);
  },
  finishRun(won) {
    if (this.finished) return;
    this.finished = true;
    this.mode = 'result';
    this.runSeconds = (performance.now() - this.runStartedAt) / 1000;
    const timeBonus = Math.max(0, 600 - Math.floor(this.runSeconds) * 10);
    if (won) {
      this.score = builderBudgetLeft(this.builder) + timeBonus + this.level.cargo * 100;
      this.ui.showBanner('MUATAN SAMPAI', `Skor ${this.score} — sisa anggaran ${builderBudgetLeft(this.builder)} + bonus waktu ${timeBonus} + ${this.level.cargo} muatan.`, true);
      this.audio.win();
    } else {
      this.ui.showBanner('GEROBAK HILANG', 'Muatan jatuh ke lava. Kembali ke mode bangun dan perkuat jembatan.', false);
      this.audio.lose();
    }
    this.ui.setScore();
  },
  // After every physics step: turn events into particles and sound, and
  // check whether the run is over.
  afterStep() {
    const world = this.world;
    const renderer = this.renderer;
    for (const event of world.events) {
      if (event.type === 'break') {
        const beam = event.beam;
        const color = beam.material === 'steel' ? '#9aa4ad' : beam.material === 'cable' ? '#2b2320' : '#8a5a28';
        renderer.spawnDebris((beam.a.x + beam.b.x) / 2, (beam.a.y + beam.b.y) / 2, color);
        this.audio.snap();
      } else if (event.type === 'lava') {
        renderer.spawnEmbers(event.x, event.y);
      }
    }
    if (this.mode === 'run' && world.cart && !this.finished) {
      const cart = world.cart;
      // Dust where the wheels roll, a puff every few steps, not a solid line.
      this.dustTick = (this.dustTick ?? 0) + 1;
      for (const wheel of cart.wheels) {
        if (this.dustTick % 4 === 0 && wheel.contact && Math.abs(wheel.point.x - wheel.point.px) > 0.6) {
          renderer.spawnDust(wheel.point.x, wheel.point.y + 12, 1);
        }
      }
      if (cartReachedFinish(cart, this.level)) this.finishRun(true);
      else if (cartIsStuck(cart)) this.finishRun(false);
    }
  },
};

game.ui = createUi(game, elements);
game.loadLevel(LEVELS[0].id);
game.ui.bind();
// Test hook: the play-test driver reads the live game state through this.
window.__game = game;

// Level select options come from the levels module.
for (const level of LEVELS) {
  const option = document.createElement('option');
  option.value = level.id;
  option.textContent = level.name;
  elements.levelSelect.appendChild(option);
}
elements.levelSelect.value = game.level.id;

// Pointer input on the canvas, converted to world coordinates.
function toWorld(event) {
  const rect = canvas.getBoundingClientRect();
  const cam = game.renderer.camera;
  return {
    x: (event.clientX - rect.left) * (VIEW_W / rect.width) / cam.scale + cam.x,
    y: (event.clientY - rect.top) * (720 / rect.height) / cam.scale + cam.y,
  };
}
canvas.addEventListener('pointerdown', (event) => {
  if (game.mode !== 'build') return;
  const pos = toWorld(event);
  const err = builderClick(game.builder, pos.x, pos.y);
  if (err) game.ui.setHint(err);
  else {
    game.audio.place();
    game.ui.setBudget();
    game.ui.setHint('Balok terpasang. Klik titik lain untuk melanjutkan.');
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (game.mode !== 'build') return;
  const pos = toWorld(event);
  builderHover(game.builder, pos.x, pos.y);
});
canvas.addEventListener('pointerleave', () => {
  if (game.builder) game.builder.ghost = null;
});

function runShot(name) {
  // Staged shots skip the title screen: the frame must show the game itself.
  elements.title.classList.add('hidden');
  game.shotMode = true;
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    game.snapCamera();
    game.renderer.draw(game, 4.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  void scene;
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    accumulator += elapsed;
    let drive = 0;
    if (game.mode === 'run' && !game.finished) drive = game.speed;
    while (accumulator >= STEP) {
      // The bridge is frozen while building: a half-built deck must not sag
      // and snap under its own weight before the player can finish the
      // truss. Physics only advances while the cart is running.
      if (game.mode === 'run' && !game.finished) {
        game.world.step(STEP, drive);
        game.afterStep();
      }
      game.renderer.updateParticles(STEP);
      accumulator -= STEP;
    }
    game.frameCamera(now / 1000);
    game.renderer.draw(game, now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
