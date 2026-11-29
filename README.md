[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kazamisao/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kazamisao/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)

# Jembatan Kiln — Angkut & Runtuh

A physics sandbox game for the make.fun best-physics-sandbox-game bounty:
build a bridge across a lava gorge in a kiln valley, then drive a cart loaded
with ember crates over it. Every beam bends, glows with stress, and snaps
when overloaded. Three levels, four materials (wood, steel, cable, deck), a
ghost load test that paints the stress map before you run, and a score from
leftover budget plus speed.

Play it: serve `game/` with any static server (`node serve.ts`, then open
http://localhost:8080) and open `game/index.html` in desktop Chrome. No
network requests, no build step, no assets beyond the files in `game/`.

## How to play

- Click two points to place a beam (20 px snap grid; keys 1–4 switch material,
  E erases, U undoes). Anchors on the cliffs, pillar and kiln posts are pinned.
- **Uji Beban** runs a ghost load over your bridge and shows the stress map:
  green is safe, yellow is tense, red is about to snap.
- Space runs the cart. If the bridge holds, the cargo reaches the far cliff
  and scores leftover budget + a time bonus + cargo. If it collapses, go back
  (B) and rebuild stronger.
