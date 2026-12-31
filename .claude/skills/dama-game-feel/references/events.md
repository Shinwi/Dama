# Dama events: feedback per channel

Tiers: **small** (most events, 1–2 channels), **medium** (2–3 channels), **large** (all
channels, a moment of its own). "Have" = already in the code; the rest is to build.

| Event | Tier | Motion | Sound | Vibration | Words |
|---|---|---|---|---|---|
| Tap own piece (select) | small | lift: scale 1.06, shadow grows (have) | `click` (have) | 10 ms | — |
| Tap an illegal target / wrong piece | small | red ring on square + piece shakes "no", 320 ms (have) | `nope` (have) | 2 × 15 ms | tap toast (have) |
| Move, no capture | small | hop 170 ms (have) | `moveTap` (have) | 12 ms (own moves) | announcement (have) |
| Capture, 1 piece | medium | hop 210 ms, taken piece fades as passed (have) | `capture(1)` (have) | 25 ms | announcement (have) |
| Multi-capture (2+) | medium→large | each jump 210 ms in sequence (have); a small counter "×3" pops by the last landing square | `capture(n)`, rising per jump (have) | one 25 ms pulse per jump | announcement (have) |
| King captures | medium | as capture, heavier landing (scale 1.08 → 1) | `kingCapture` (have) | 30 ms | — |
| A king is taken | large | the king fades slower (350 ms) | `kingCaptured` / `kingLost` by side (have) | 2 pulses for yours, none for theirs | — |
| Promotion | medium | crown appears 250 ms after landing with overshoot; a soft gold ring expands once | `promotion` (have) | 20 + 40 ms | "promoted" announcement (have) |
| nfikh (taking the piece that skipped a capture) | medium | the punished piece lifts, tints, then fades after `NFIKH_PAUSE_MS` | `capture(1)` (have) | 25 ms | nfikh note (have) |
| Your turn starts | small | your bar and clock light up (have) | — | — | status (have) |
| Low time (< 10 s) | small→medium | clock turns danger colour (have), gentle pulse once per second | `clockTick` (have) | none (too often) | — |
| Turn skipped (timeout) | medium | clock flashes once | `nope` | 2 × 20 ms | timeout note (have) |
| Computer thinking | small | opponent bar shows a subtle "thinking" dot after 400 ms | — | — | — |
| Win | large | last move lands → 400 ms → sheet rises; trophy pops | `win` (have) | 3 pulses | sheet title (have) |
| Loss | medium | sheet rises, no extra motion | `loss` (have), quiet | — | sheet title (have) |
| Draw | medium | sheet rises | soft chime | — | sheet title (have) |
| Coins won | large | count-up + coins fly to the balance, balance pops | coin ticks during count-up | 1 pulse at the end | "+50" |
| Coins lost | small | balance counts down, no flight | — | — | "−50" |
| Tournament round won | large | bracket line fills to the next round | `win` + short fanfare | 3 pulses | round name |
| Tournament won | large | confetti (only here), trophy | fanfare | long pattern | — |
