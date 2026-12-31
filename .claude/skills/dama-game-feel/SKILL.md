---
name: dama-game-feel
description: >
  How Dama (Moroccan checkers) should look, move, sound and vibrate so each move feels
  good on a phone: the feedback for each game event, timing budgets, piece and board
  craft, celebrations for wins and coins, and the accessibility switches. Use when adding
  or changing anything the player sees, hears or feels during play: piece animation,
  captures, promotion, nfikh, the clocks, the game-over sheet, coins, tournaments, a new
  board or piece style, sounds or vibration, or when the user says the game feels flat,
  slow, laggy, cheap, too much or "not like a real game". Not for the rules themselves
  (docs/RULES.md, src/engine) or for screen layout outside the game.
---

# Dama game feel

A board game feels good when every tap gets an instant, clear answer and the important
moments (a capture, a king, a win) feel bigger than the ordinary ones. That comes from four
channels working together: **motion** (pieces), **sound**, **vibration** and **words** (the
status line and screen-reader announcements). Action-game tricks such as screen shake and
hit-stop are almost never right here: the board must stay still and readable.

## Hard rules (from this project)

1. **No hints.** Feedback must never reveal which piece can or must capture, or that a capture
   was missed (CLAUDE.md: no "must capture" rings). Effects fire on what *happened*, never on
   what *could* happen. A refused tap may say "That piece can't move" but not "capture instead".
2. **Never slow the player down.** Input is answered within 50 ms of the tap. Animations
   never block the next legal tap longer than the move takes to play out (taps made during a
   hop are held and replayed: `Board.heldTaps`). Nothing waits for an animation that may not
   run (reduced motion, background tab): use timeouts as a backstop, like `SETTLE_TIMEOUT_MS`.
3. **The outcome reads with every effect off.** With reduced motion, sound off and vibration
   off, the status line and the live announcements still say what happened.
4. **The board never mirrors** (Darija is right to left; the board is not).
5. Every new word goes in both dictionaries in `web/src/app/i18n/strings.ts`; every new
   setting persists in the saved settings, like `soundOn`.

## Workflow

1. **Name the event.** Find the state change in `GameService` (e.g. `announceMove`, the
   game-over effect, nfikh, timeout). Hook feedback there or in `Board`, never by polling.
2. **Give it a tier** from the event table in [references/events.md](references/events.md).
   Bigger events get more channels, longer motion and a stronger sound, not louder
   everything. Most events are *small*. If two fire at once (capture + promotion + win),
   play the biggest fully and fold the others into it.
3. **Build it with the existing pieces:** motion in `board/board.ts` + `board.css`
   (Web Animations API for one-off effects, like `showRejection`), sounds as methods on
   `AudioService` → `SoundEngine` (synthesized, no audio files), vibration through one
   helper (see Vibration below), words through `GameService` announcements.
4. **Respect the switches:** `prefers-reduced-motion` (fade or no motion instead of travel,
   no shake), Sound and Music toggles, and a Vibration toggle once vibration exists.
5. **Verify** (below), then ask the user to play a few moves on a real phone and say whether
   it feels right. Feel is judged by playing, not by reading the code.

## Timing budget

| What | Time |
|---|---|
| Tap → visible answer (lift, ring, toast) | ≤ 50 ms |
| Plain move hop | 150–200 ms (`MOVE_HOP_MS` 170) |
| Each jump of a capture | 180–240 ms (`CAPTURE_HOP_MS` 210), captured piece fades as it is passed |
| Promotion crown appears | 200–300 ms after landing, overshoot ease |
| Computer reply | at least `MIN_THINK_MS` (200 ms) so it doesn't feel instant; Hard levels may "think" 400–900 ms, never more than ~1.5 s without a visible sign |
| nfikh pause before the taken piece leaves | `NFIKH_PAUSE_MS` (600 ms) |
| Game over → sheet | after the last move finishes, plus 300–500 ms to let it land |
| Coin count-up | 600–1000 ms, skippable by tap |

Easing: ease-out for anything landing or settling; a slight overshoot (`cubic-bezier(.3,1.4,.5,1)`)
for pops (crown, coin, score); linear only for fades. No `transition: all`.

## Look and craft

- **Pieces are objects.** Gradients, inner rings, a bottom edge and a soft drop shadow are
  right for discs and boards (they read as wood, stone or glossy plastic); this is the one
  place gradients belong. Lifting a piece raises its shadow and scales it about 1.06.
- Menus, bars and buttons stay flat and quiet so the board is the brightest thing on screen.
- Light and dark pieces must differ in **lightness**, not only colour, and stay readable on
  both square colours. Kings carry a crown symbol, not only a colour change.
- Highlights: the last move's two squares get one calm tint; the selected piece one ring.
  No pulsing or glowing on idle pieces.
- Every new board or piece style is checked at phone size (Pixel 7 in Playwright) in both
  languages, and with `data-theme` set, since tests read it.

## Vibration

- One helper (e.g. `app/haptics/haptics.ts`) owns it: `navigator.vibrate` on Android
  browsers; it does nothing on iPhone Safari (no API). In the later Capacitor app it switches to
  the Haptics plugin. Feature-detect, never throw.
- Short and rare: 10–15 ms tick for a move, 20–30 ms for a capture, a two-pulse pattern for a
  king or a win, nothing for the opponent's ordinary moves.
- A Vibration toggle in More, saved with the other settings, on by default.

## Celebrations (wins, coins, tournaments)

- A win is the biggest moment: the last capture lands, a short rising sound
  (`playWin`), then the game-over sheet with the coin change counting up
  ("+50") and the new balance. A loss is calm: no sad trombone, just the result and Rematch.
- Coins move from the result to the balance (a few coin sprites along a path, 600–900 ms),
  then the balance pops once. Reduced motion: the number changes with a fade, no flight.
- Confetti or particles only for tournament wins and personal bests, never every game.
- "For fun" games get the same feel minus the coin part.

## Verify

- **Unit:** timing constants and the haptics helper (mock `navigator.vibrate`); a new
  `AudioService` method is called from the right event and not when sound is off.
- **Playwright** (`web/e2e`, both projects): the next tap still works right after a move;
  with `page.emulateMedia({ reducedMotion: 'reduce' })` the move still completes and the status
  reads correctly; after the effect, `document.getAnimations().length === 0` (nothing left
  running); the game-over sheet appears only once the last move has finished.
- **Screenshots** at phone size before and after, at deviceScaleFactor 1 for your own check.
- Locate elements by role or accessible text first, `data-testid` second (the user's rule).

## The duel (experimental)

The duel (`app/duel/`, `src/fight/`) is a small action game, so the board's rule against
shake does not apply there: hits flash the fighter, throw a spark and shake the arena (never
with reduced motion), a kick more than a punch, a blocked hit barely. Buttons answer on
`pointerdown`, a tap shorter than a tick still counts, and the arena is never mirrored in
Darija (left moves left).

## Don't

- Shake the board or the screen for captures (only the refused piece shakes "no").
- Flash, strobe or glow to draw attention.
- Stack sounds: one move, one sound "phrase".
- Celebrate the opponent's good moves as loudly as yours (vs computer and online; in 1v1
  stay neutral, as `announceMove` does).
- Add a delay to make something feel "weightier": weight comes from motion shape and sound,
  not waiting.
