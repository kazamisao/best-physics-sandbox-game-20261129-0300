// DOM toolbar, HUD and banners for Jembatan Kiln. The canvas holds the game;
// this module owns every button, label and panel around it.
export function createUi(game, elements) {
  const ui = {
    game,
    el: elements,
    selectedTool: 'wood',
    selectTool(tool) {
      this.selectedTool = tool;
      game.builder.tool = tool;
      for (const button of elements.toolButtons) {
        button.classList.toggle('active', button.dataset.tool === tool);
      }
      this.setHint(tool === 'erase'
        ? 'Klik balok untuk menghapusnya (setengah biaya kembali).'
        : 'Klik titik pertama, lalu titik kedua untuk memasang balok. Grid 20 px.');
    },
    setHint(text) {
      elements.hint.textContent = text;
    },
    setBudget() {
      const left = game.level.budget - game.builder.spent;
      elements.budget.textContent = `Anggaran: ${left} / ${game.level.budget}`;
      elements.budget.classList.toggle('low', left < game.level.budget * 0.2);
    },
    setScore() {
      elements.score.textContent = `Skor: ${game.score}`;
    },
    setLevelName() {
      elements.levelName.textContent = `${game.level.name} — ${game.level.cargo} muatan`;
    },
    showBanner(title, sub, good) {
      elements.bannerTitle.textContent = title;
      elements.bannerSub.textContent = sub;
      elements.banner.classList.remove('hidden');
      elements.banner.classList.toggle('good', !!good);
      elements.banner.classList.toggle('bad', !good);
    },
    hideBanner() {
      elements.banner.classList.add('hidden');
    },
    bind() {
      for (const button of elements.toolButtons) {
        button.addEventListener('click', () => {
          if (game.mode !== 'build') return;
          this.selectTool(button.dataset.tool);
          game.audio.place();
        });
      }
      elements.undoBtn.addEventListener('click', () => {
        if (game.mode !== 'build') return;
        game.undo();
      });
      elements.testBtn.addEventListener('click', () => {
        if (game.mode !== 'build') return;
        game.ghostTest();
        this.setHint('Peta tegangan tampil 4 detik: merah berarti hampir putus.');
      });
      elements.runBtn.addEventListener('click', () => {
        if (game.mode === 'build') game.startRun();
        else if (game.mode === 'run') game.resetCart();
        else if (game.mode === 'result') game.resetCart();
      });
      elements.buildBtn.addEventListener('click', () => {
        if (game.mode === 'run' || game.mode === 'result') game.backToBuild();
      });
      elements.levelSelect.addEventListener('change', () => {
        game.loadLevel(elements.levelSelect.value);
      });
      elements.speed.addEventListener('input', () => {
        game.speed = Number(elements.speed.value);
        elements.speedLabel.textContent = `${game.speed.toFixed(1)}×`;
      });
      elements.soundBtn.addEventListener('click', () => {
        game.audio.enabled = !game.audio.enabled;
        elements.soundBtn.textContent = game.audio.enabled ? 'Suara: nyala' : 'Suara: mati';
      });
      elements.titleBtn.addEventListener('click', () => {
        elements.title.classList.add('hidden');
        game.audio.ensure();
      });
      // Keyboard: 1-4 tools, E erase, U undo, Space run/reset, B build mode.
      // Build tools and undo only act in build mode — the buttons already
      // guard this, and the keys must match, or U would undo (even restore)
      // a beam mid-run.
      window.addEventListener('keydown', (event) => {
        if (event.target && (event.target.tagName === 'SELECT' || event.target.tagName === 'INPUT')) return;
        const keys = { 1: 'wood', 2: 'steel', 3: 'cable', 4: 'deck' };
        if (keys[event.key]) { if (game.mode === 'build') this.selectTool(keys[event.key]); }
        else if (event.key === 'e' || event.key === 'E') { if (game.mode === 'build') this.selectTool('erase'); }
        else if (event.key === 'u' || event.key === 'U') { if (game.mode === 'build') game.undo(); }
        else if (event.key === ' ') { event.preventDefault(); elements.runBtn.click(); }
        else if (event.key === 'b' || event.key === 'B') elements.buildBtn.click();
      });
      this.selectTool('wood');
      this.setBudget();
      this.setScore();
      this.setLevelName();
      this.setHint('Bangun jembatan dari tebing ke tebing, lalu jalankan gerobak.');
    },
  };
  return ui;
}
