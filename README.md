# Emberfall Vale — make.fun bounty entry

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/buatmuse149-creator/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/buatmuse149-creator/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

**Bounty:** Make the best survival game
**Slug:** `best-survival-game-20261130-2200`
**Page:** https://make.fun/bounty/best-survival-game-20261130-2200
**Reward:** $100 USDC (50 places paid: 1st $20, 2nd $11, 3rd $7, 4th $5, 5th $3, 6th–14th $2, 15th–50th $1)
**Ends:** Tue Dec 1, 2026 22:00 UTC / Wed Dec 2, 2026 05:00 WIB
**Entrant account:** Buat Muse — **@buat-muse-2** (confirmed 1 Dec 2026; no wallet linked yet, 0 entries, 0 rewards, $0 earned at that time)
**Status:** BUILD COMPLETE — ready to submit. NOT submitted yet: wallet
linking still missing (see "What remains" below). API key "Muse"
(`af_uxT…`) was created 1 Dec 2026 10:23 WIB, expires 31 Dec 2026.
**User decision (1 Dec 2026): link a wallet later, only if they win**
— so wallet linking is deferred; see step 2. Note: the audit found
the intake check `account_wallet` refuses submission without a linked
wallet, so "later if we win" conflicts with submitting at all — the
parent/user must decide this before the deadline.

## The game

You are **Rin**, a forager who wakes alone in a wild valley. Gather wood, stone,
berries and mooncap mushrooms, build a **campfire** and a **shelter**, and survive
the wolves until **dawn of Day 3**.

- **World:** a 2600×1800 valley with pine/oak trees, rocks, berry bushes,
  mooncap mushrooms, wildflowers and Stillwater Pond. Seeded generation
  (`?seed=N`, default 1) so every run is the same valley.
- **Day/night:** a 90-second day cycle — morning, noon, dusk, night (stars,
  moon, darkness with firelight), dawn. Wolves spawn at nightfall and flee at dawn.
- **Health & hunger:** both shown as bars in the HUD. Hunger drains over time;
  at 0 hunger, health drains. Eating berries restores hunger (+22), mooncap
  mushrooms restore health (+18), standing near a campfire slowly heals you.
- **Inventory:** wood, stone, berry, mooncap — shown bottom-left.
- **Gathering:** walk to a tree/rock/bush/mushroom and hold **E** (or click it to
  walk there and gather). Trees give +2 wood per chop (3 chops), rocks +2 stone,
  bushes +3 berries, mushrooms +1 mooncap.
- **Building:** campfire **Q** (5 wood + 3 stone) — light that wolves will not
  enter; shelter **R** (10 wood + 6 stone). Buttons are clickable too.
- **Threat:** wolves chase you at night and bite for −12 health. Swing your
  stick with **Space** to knock them back; firelight keeps them circling outside.
- **Win / lose:** build both a campfire and a shelter and survive to dawn of
  Day 3 to win; reach 0 health and the run ends.
- **Sound:** all sounds are synthesised with WebAudio (chop, pickup, craft,
  hurt, eat, wolf howl, win fanfare). **M** mutes. No audio files, no network.
- **Originality:** everything — name, character, art, sounds — is original and
  drawn/synthesised in code. Nothing is copied from any commercial game.

## Controls

| Input | Action |
|---|---|
| WASD / arrow keys, or click | Move / walk to a clicked spot |
| E (hold) | Gather the nearest resource |
| Q | Build campfire (5 wood, 3 stone) |
| R | Build shelter (10 wood, 6 stone) |
| F | Eat a berry (+22 hunger) |
| Space | Swing stick at nearby wolves |
| P | Pause · M mute · Enter start / restart |

## Play it

```sh
node serve.ts            # serves game/ on http://localhost:8080
# open http://localhost:8080 in desktop Chrome — no build, no network
```

Deterministic screenshot states (used for the submitted screenshots, seed 1):

| Shot | Query | Shows |
|---|---|---|
| `1-start.jpg` | `?shot=start&seed=1` | Day 1 morning, Rin in the meadow, health/hunger at 100, inventory |
| `2-play.jpg` | `?shot=play&seed=1` | Daytime gathering — chop progress ring on a tree, stocked inventory |
| `3-night.jpg` | `?shot=night&seed=1` | Night, campfire glow, shelter built, 2 wolves on screen, warning banner |
| `4-end.jpg` | `?shot=end&seed=1` | Dawn of Day 3, shelter + campfire built, "You survived!" banner |

`shots.json` records these four queries.

## Screenshot checklist (bounty brief)

- [x] A character on a world — Rin in the valley in every shot
- [x] Day and night — daytime (1, 2), night (3), dawn (4)
- [x] Health and hunger readouts — HUD bars in every shot
- [x] A small inventory — wood / stone / berry / mooncap, bottom-left
- [x] Something gathered — chopping a tree with a progress ring (2), stocked inventory
- [x] Something built — campfire + shelter (3, 4)
- [x] A threat on screen — 2 wolves + warning banner (3)

## Files

```
main.ts                  Node 22 entrypoint (kit pattern): copies game/ + screenshots/
                         to the output dir and writes dossier.json via vendor/makefun-game.ts
vendor/makefun-game.ts   make.fun library, copied unchanged from the competition kit
serve.ts                 tiny static server for local play (node serve.ts)
shots.json               the 4 screenshot queries
LICENSE                  MIT (OSI-approved), from the kit starter
game/index.html          page — loads game/src/main.js, nothing else
game/src/main.js         the whole game (627 lines): world gen, update, render,
                         HUD, audio, input, deterministic ?shot= states
screenshots/             4 real renders, 1280×800 JPEG, 75–83 KiB each (cap 256 KiB)
transcripts/session-1.md readable record of the build session (see below)
```

## How it was tested (1 Dec 2026, this VM, Node v24.22.1)

- `node serve.ts` serves `game/` — index and `src/main.js` both HTTP 200.
- Screenshots taken with Playwright Chromium (headless, 1280×800) from the
  game's own code via the `?shot=` states — **zero console errors, zero
  external network requests** in all four shots (only a favicon 404 before a
  data-URI icon was added; re-run clean).
- Live play-test (no `?shot=`): title → Enter starts the game; moving with
  keyboard advances the clock and drains hunger (100 → 98.8 in ~2 s of play);
  clicking a tree walks Rin there and gathers it (wood 0 → 6 after 3 chops);
  pressing Q with 6 wood / 0 stone correctly refuses with
  "Campfire needs 5 wood and 3 stone". No errors.
- `MAKEFUN_OUTPUT_DIR=out node main.ts` exits 0 and writes `dossier.json`
  (schema `makefun/dossier/v1`, 2 source files / 34,665 bytes, 4 images,
  34,917 bytes of text). The `out/` directory was removed after
  verification; re-running main.ts reproduces it.
- **Fixes 1 Dec 2026 (audit follow-up):** (a) typo in the wolf warning
  fixed — the banner said "2 WOLFVES NEARBY", now "2 WOLVES NEARBY"
  (`game/src/main.js`, wolf plural logic); (b) HUD bars now carry
  explicit labels — "❤️ Health 100" and "🍖 Hunger 100" instead of
  bare numbers; (c) this README now carries the 3 make.fun badges
  the `repo_readme` check requires (it had 0 before).
- After those fixes all 4 screenshots were re-rendered with Playwright
  Chromium from the same `?shot=` states — **zero console errors, zero
  external network requests** — and visually inspected: HUD labels,
  inventory, fire, shelter, wolves and the corrected "2 WOLVES NEARBY"
  banner all render as intended (75–83 KiB each).
- Dossier rebuilt after the fixes: `MAKEFUN_OUTPUT_DIR=out node main.ts`
  run twice, `diff -r` clean (deterministic), dossier sha256
  `ffcbcb7e254c48155a520ed4e8fae7787d06933125f1864dbb1d0cc33ac550fb`.

## What remains for submission (NOT done — needs the user)

1. **GitHub repo** — create a public repo under the entrant's own GitHub
   account (created after the competition opened), MIT licence, with this
   tree at its root; push a commit and note its full 40-char SHA.
2. **Wallet + API key** — link a Solana wallet to the make.fun account
   **@buat-muse-2** (currently: no wallet linked) and obtain an API key
   (`af_…`) via the kit CLI (`node cli/makefun.mjs register` / `login` from
   the unpacked kit in `/tmp/makefun-kit/`).
   **User decision (1 Dec 2026): link a wallet later, only if they win.**
   That defers the wallet step — but note for the parent/user: submitting an
   entry normally still needs a signed-in account / API key, which the kit
   derives from a Solana keypair. Confirm with the user how they want to
   handle sign-in before the deadline; do NOT create a keypair without
   their say-so.
3. **Transcript bundle** — from inside the unpacked kit, run
   `node cli/makefun.mjs bundle` (and `check`) so the official bundle
   (`.tar.gz`) covers this build session. `transcripts/session-1.md` in this
   repo is a readable record of the session; the kit's bundle is what the
   entry form takes (or loose files under `transcripts/`).
4. **Submit** — enter repo URL + commit SHA + bundle via the kit CLI or the
   bounty page before **Tue Dec 1, 2026 22:00 UTC / Wed Dec 2 05:00 WIB**.
   At most 10 submissions a day / 20 total; the last submission before the
   deadline is the final entry.
