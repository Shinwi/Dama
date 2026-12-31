# Plan — phase 1 (static vs-computer + 1v1 game)

Living document. Update this as steps finish or the approach changes; keep `CHANGELOG.md` as
the historical record of what actually happened and why.

## Done

1. ✅ Project docs (`CLAUDE.md`, `docs/ROADMAP.md`, `docs/RULES.md`, this folder).
2. ✅ Angular 20 app scaffolded in `web/`, zoneless, Vitest wired in for both engine and
   component tests.
3. ✅ Engine: board, move generation (men, kings, compulsory capture, multi-jump, strict
   mode, promotion), game/outcome state machine, `rules-cases.json` + tests, 300-game fuzz
   test. All green.
4. ✅ AI: negamax/alpha-beta/quiescence, 3 difficulty levels, tests (legality, null-on-no-
   moves, single-move shortcut, "doesn't hang its last piece" + mirror).
5. ✅ AI web worker (`src/app/ai/`), with main-thread fallback and the ~450ms thinking pause.
6. ✅ `GameController` (framework-free) + `GameService` (signals): selection/tap-to-move
   (including partial multi-jump taps), undo, new game, settings persisted to `localStorage`.
7. ✅ `Board` component: presentational, inputs in / `squareTap` output, 180°-flip when
   playing Dark, all the Playwright test hooks.
8. ✅ Styling: Moroccan palette + Reem Kufi/Figtree, bottle-cap pieces, king star, light/dark
   mode, phone-first responsive board (≤560px, no horizontal scroll), status line, piece
   counts, collapsible Rules section with the strict-mode toggle.
9. ✅ Sound (`src/app/audio/`): synthesized effects + the Hijaz/darbuka/drone background loop,
   unlocked on the first click, paused on tab-hidden.
10. ✅ Component tests (`ng test`: 40 pieces, "Your move." status) and 6 Playwright e2e specs
    (12 runs across Desktop Chrome + Pixel 7) covering every scenario the original spec
    listed. `.gitlab-ci.yml` and `web/README.md` written.
11. ✅ Manually verified by running the dev server + the full Playwright suite against it end
    to end (1v1 play, vs-computer play with a reply, undo, Dark-opens all work in a real
    browser).
12. ✅ Responsive two-column layout: board + status in a left column, settings in a right
    sidebar, on desktop, tablets, and phones turned sideways (landscape phones matched by
    short height, not just width, so a narrower phone like an iPhone SE still gets it). Board
    also widened in landscape mode — its size was being clamped far smaller than the screen
    actually allowed.
13. ✅ Piece-slide animation, including captures. `Board` now tracks pieces by a stable id
    across renders (the engine's board is just an `Int8Array` snapshot with no identity of
    its own, so this lives in `Board`, driven by `GameService.updateKind()` — `'move'` replays
    `lastMove.path` hop by hop; `'reset'`, i.e. new game/undo, snaps instantly, no animation).
    A captured piece fades out at the same moment the capturing piece's hop passes over it
    (both hop and fade run concurrently on CSS transitions), so a multi-jump reads as the
    piece hopping over each piece it eats in turn. Respects `prefers-reduced-motion`; guards
    against overlapping animations (e.g. Undo clicked mid-slide) with a token check.
    Hit one real bug building this: the reconciliation `effect()` read and wrote the same
    signal, which made it re-trigger itself forever (froze the page on the first real move,
    no console error — just a livelock). Fixed with `untracked()`.
14. ✅ Per-situation capture sounds (count, king involvement) and a distinct capture timbre —
    see `CHANGELOG.md` for the detail, including the engine's new `Move.capturedKing` field.
15. ✅ Deployed to GitHub Pages via `.github/workflows/deploy.yml` — live and confirmed working
    by the user. Phase 1's "deployed, real people played it" condition is met.
16. ✅ Game-over overlay. Previously a win/loss/draw only changed the status line's text —
    easy to miss. Added `describeGameOver()` (pure function in `app.ts`, exported and unit
    tested on its own — win/loss/draw text, vs-computer "you" framing vs 1v1 naming the side)
    and a card overlay on top of the board (dimmed backdrop, result title, one-line reason,
    "New game" button), driven by it.
17. ✅ Closed a real test-coverage gap found while investigating a user bug report:
    `GameController` (the tap-by-tap multi-jump selection logic) had zero tests. Added
    `game-controller.spec.ts` — stepwise multi-jump tapping, tap-straight-to-the-end,
    a mistaken tap mid-sequence, two independently-capturing pieces, strict mode. All passed
    first try — see `CHANGELOG.md` for what this means for the bug report itself.

Phase 1 is functionally complete, animated, responsive, deployed, and all tests are green.

## Next, in order

18. ✅ **Capture bug** — found and fixed: the board animation was cut short when the
    computer replied mid multi-jump (see `CHANGELOG.md`), plus a king-loop tap-sequencing
    bug found along the way. Still worth doing: a sound/visual cue on an invalid tap during
    a forced continuation, instead of silence.
19. ✅ **Gameplay changes from issue #21**: men capture forward only; captures are optional
    and a missed one can be punished by *nfikh* (engine `forfeitable`/`takeForfeit`, AI
    searches nfikh turns too); white/black pieces with a choice of board pattern (classic,
    wood, green); no "must capture" hints; a home screen (opponent → difficulty/colour →
    board → Start game) with a Menu button back to it.
20. **Try it for real, more** — now that it's deployed, keep playing it (phone + desktop,
    both colours, both modes, sound/music on) and note anything else that feels off, the way
    the capture bug above got found.
20b. 🚧 **Online rooms prototype** (branch `feature/online-rooms-prototype`), pulled ahead of
    the polish round (#28, parked): `server/` (Node + Socket.IO, rooms in memory, engine as
    referee) and an Online option in the app (create/join by code, invite link, reconnect and
    reload). Runs locally; see `server/README.md`. The Online button only shows when the
    server answers `/health`, so the live site (no server yet) hides it. Hosting on Fly.io is
    set up in code (Dockerfile, fly.toml, deploy workflow); waiting on the user's one-time
    setup (server/README.md, "Hosting on Fly.io") and the FLY_API_TOKEN secret.
21. Once friends have played it and the rules feel right: phase 2 from `docs/ROADMAP.md`
    (a move list, installable PWA).
22. Known rough edge, seen only at test-bot speed: taps queued during a move's animation that
    add up to more than one full move are dropped after the first.

## MVP redesign: phone app (agreed 2026-12-25)

Decisions the user made, replacing the old phase plan where they differ:

- **Board 8×8**, 12 pieces each in the first 3 rows; 10×10 is dropped, not kept as an option.
  Every other rule stays (nfikh, men capture forward only, flying kings, strict mode).
- **Look: Night Café** (`design/night-cafe`, PR #50), phone-first. #49 and #51 are not taken.
  A second look, "Tabletop" (paper and ink), was compared on 2026-12-28; the user kept
  Night Café.
- **Coins:** start with 500. Stakes: Easy ±10, Medium ±25, Hard ±50, Online ±50; draw 0.
  "For fun" mode stakes nothing. Daily bonus, plus a once-a-day top-up to 100 when broke.
  Coins are earned only, never sold. Coins buy tournament entries and, later, cosmetics.
- **Tournaments:** against the computer first (8-player knockout, opponents get harder,
  entry fee and prize); online tournaments later.
- **Rankings:** an Elo rating separate from coins; weekly, all-time and friends boards.
  Online coins and ratings need accounts and a database on the server.
- **Game screen:** no move list; board edge to edge; one row of thumb-reach buttons
  (Undo, Draw, Resign, More); game-over bottom sheet with one-tap Rematch.
- **Two languages:** Moroccan Darija in Arabic letters (everyday wording, not formal Arabic;
  right to left) and English. Switch on Home and in Profile; the first launch follows the
  phone's language. The board never mirrors (a1 stays bottom-left); numbers stay 0–9.
  Word choices: coins = ريال, drawn as silver coins; a game = طرح;
  your move = نوبتك; Resign = استسلام. In the app: a small signals-based
  translation service with one dictionary per language, switchable at runtime (not Angular's
  build-time i18n, which needs one build per language), plus `dir`/`lang` on `<html>`.
- **Computer: five levels** (asked 2026-12-28): Beginner, Easy, Intermediate, Hard, Very hard.
  All beatable, and none plays the same game twice: the lower levels blunder, forget nfikh
  and play random moves on purpose; every level picks among near-equal moves at random.
  The coin stakes above were set for three levels: the stakes for five are still to agree.
- **Order:** (1) 8×8, new layout, local coins vs computer, For fun, computer tournament,
  tutorial; (2) accounts + database: online stakes, rating, leaderboards; (3) Capacitor
  build for the app stores.

Mockup (Home, Game, Game over, Tournament, Rankings): a private Claude design canvas
"Dama phone app design".

**Stage 1 progress** (branch `claude/eager-mccarthy-7djz5b`):
- ✅ 8×8 everywhere (engine, board, server, tests).
- ✅ Five computer levels.
- ✅ Night Café game screen: player bars, board, thumb-row actions (Undo / New game / More
  offline; Offer draw / Resign / More online), More sheet (music, strict mode, rules),
  game-over bottom sheet with Rematch. No move list.
- ✅ Darija / English: `app/i18n/` (strings.ts holds both dictionaries, same shape; I18n
  service, saved as `dama.lang.v1`, first launch follows the phone). Switch on Home and in
  the game's More sheet. The board stays left to right.
- ✅ New Home: Quick play (one tap replays the last offline game), tiles Vs computer / 1v1 /
  Online that open the setup, Back to the lobby.
- Not translated yet: the board's screen-reader labels and keyboard help, and the online
  server's error messages (they come from the server in English).
- Next: local coins and For fun (stakes for the five levels to agree first), then the
  computer tournament, then the tutorial.

## Backlog (saved 2026-10-25, the user's pick of ideas for later)

In rough order of value. The polish round (#28: #29–#34) is being worked through first.

**Quick wins**
- Faster server shutdown: close idle HTTP connections on SIGINT. It currently waits 10 s for
  Fly's SIGTERM, which lengthens "Reconnecting…" on every deploy.
- Deploy guard: deploy-server.yml checks /stats.json and waits or warns while games are being
  played.
- Bump actions/checkout to v5 in all workflows (Node 20 deprecation warning in the logs).
- Uptime monitor on /health (the user's step, e.g. UptimeRobot).

**Online play**
1. ✅ Rematch (same room, colours swapped), Resign, offer a draw, claim a win, share invite (#43).
2. Games survive server restarts: persist rooms (SQLite on a Fly volume, or Redis).
3. ✅ #32 (dropped taps) and #30 (move list), with a move timer, scoreboard and room chip (#45).
- Quick reactions / preset phrases; an "opponent is choosing…" indicator; an optional move
  clock; spectators by room code.
- Random opponent / matchmaking (roadmap phase 4).

**Testing and infrastructure**
- A staging Fly app for PR previews, so a preview tests website + server together (the #37
  preview confusion).
- A load test (k6 or Artillery with Socket.IO) to find the real capacity of one machine. The
  estimate is a few hundred games easily, 1,000–2,000 at the edge (256 MB, shared CPU).

**The duel (parked 2026-12-31, to develop later)**
- A first playable version is on branch `claude/duel-experiment` (not merged, no PR): when a
  game is nearly decided or stuck, challenge the computer to a stick-figure fight with the
  pieces left; the side ahead wins double. Offline vs the computer only. See that branch's
  CHANGELOG entry for what's built.
- Still to do when we pick it up: 1v1 on two devices / online (the user wants it only when the
  two players are on different phones or laptops), the underdog's loss stake (double for now,
  not confirmed), and play-testing on a real phone.

**Later**
- Accounts, game history, Elo (phase 5, needs a database). Consider AWS (RDS) then; Fly is
  fine until then, and the Docker image makes moving cheap.
- Spring Boot backend track (S), tournaments (phase 6).

## Open items / decisions to revisit

- **Angular version**: on Angular 20, not 21, because of the Node version on this machine
  (see `CHANGELOG.md`, 2026-10-18). Upgrade Node and re-run `ng update` when convenient.
- **npm audit** flags dev-tooling-only vulnerabilities from `@angular/build`'s pinned
  `karma`/`vitest` peer ranges. Not a shipped-code risk; revisit on the next Angular upgrade.
- **`ng test` builder is experimental** (`@angular/build:unit-test`, logs its own warning on
  every run). Works fine so far; if a future Angular upgrade breaks it, Karma is the fallback
  (would mean reintroducing zone.js for tests only, or waiting for the builder to stabilize).
- No real device testing yet (Playwright's Pixel 7 *emulation* passes, but that's viewport +
  UA, not a real phone/touchscreen) — see step 13 above.
- Phase 1 stays fully static/offline per the original spec — no server, accounts, or rooms
  yet. Phase 3 (`docs/ROADMAP.md`) is where online rooms come in, once this phase has been
  played by real people and feels right.
