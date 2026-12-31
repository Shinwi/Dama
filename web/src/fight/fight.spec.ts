import { describe, expect, it } from 'vitest';
import { boardFrom } from '../engine/board';
import { createInitialState } from '../engine/game';
import { DARK, GameState, LIGHT } from '../engine/types';
import { botInput, freshBotMemory } from './bot';
import {
  activeFighter,
  COUNTDOWN_TICKS,
  createFight,
  duelChance,
  duelStake,
  FightInput,
  FightState,
  NO_INPUT,
  rostersFrom,
  STATS,
  stepFight,
  teamHealth,
} from './fight';

const press = (buttons: Partial<FightInput>): FightInput => ({ ...NO_INPUT, ...buttons });

function run(state: FightState, ticks: number, light: Partial<FightInput> = {}, dark: Partial<FightInput> = {}): FightState {
  for (let i = 0; i < ticks; i++) state = stepFight(state, { light: press(light), dark: press(dark) });
  return state;
}

/** A fight past its countdown, the two fighters `gap` apart in the middle. */
function fighting(gap: number, light = { men: 1, kings: 0 }, dark = { men: 1, kings: 0 }): FightState {
  let state = run(createFight(light, dark), COUNTDOWN_TICKS);
  state = structuredClone(state);
  activeFighter(state, LIGHT).x = 400 - gap / 2;
  activeFighter(state, DARK).x = 400 + gap / 2;
  return state;
}

function seeded(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe('the fight', () => {
  it('counts down for 3 seconds, ignoring the buttons, then starts', () => {
    let state = createFight({ men: 1, kings: 0 }, { men: 1, kings: 0 });
    const x = activeFighter(state, LIGHT).x;
    state = run(state, COUNTDOWN_TICKS - 1, { right: true });
    expect(state.phase).toBe('countdown');
    expect(activeFighter(state, LIGHT).x).toBe(x);
    state = run(state, 1);
    expect(state.phase).toBe('fighting');
    expect(state.events).toEqual([{ kind: 'start' }]);
  });

  it('lands a punch within reach, once, and not one out of reach', () => {
    let state = fighting(80);
    state = run(state, 8, { punch: true });
    expect(activeFighter(state, DARK).hp).toBe(STATS.man.hp - STATS.man.punch.damage);

    let far = fighting(300);
    far = run(far, 8, { punch: true });
    expect(activeFighter(far, DARK).hp).toBe(STATS.man.hp);
  });

  it('a block, facing the attack, takes only a little of the damage', () => {
    let state = fighting(90);
    state = run(state, 12, { kick: true }, { block: true });
    const hp = activeFighter(state, DARK).hp;
    expect(hp).toBeLessThan(STATS.man.hp);
    expect(STATS.man.hp - hp).toBeLessThanOrEqual(2);
    expect(activeFighter(state, DARK).action).toBe('block');
  });

  it('both hits count when they land on the same tick', () => {
    let state = fighting(80);
    state = run(state, 8, { punch: true }, { punch: true });
    expect(activeFighter(state, LIGHT).hp).toBe(STATS.man.hp - STATS.man.punch.damage);
    expect(activeFighter(state, DARK).hp).toBe(STATS.man.hp - STATS.man.punch.damage);
  });

  it('a knocked-out man is followed by the next fighter; the last one down ends it', () => {
    let state = fighting(80, { men: 0, kings: 1 }, { men: 2, kings: 0 });
    activeFighter(state, DARK).hp = 1;
    state = run(state, 8, { punch: true });
    expect(activeFighter(state, DARK).action).toBe('down');
    state = run(state, 45);
    expect(state.dark.active).toBe(1);
    expect(activeFighter(state, DARK).action).toBe('idle');
    expect(state.phase).toBe('fighting');

    state = structuredClone(state);
    activeFighter(state, DARK).x = activeFighter(state, LIGHT).x + 80;
    activeFighter(state, DARK).hp = 1;
    state = run(state, 8, { punch: true });
    expect(state.phase).toBe('over');
    expect(state.winner).toBe(LIGHT);
    expect(state.onTime).toBe(false);
  });

  it('when time runs out, the team with more of its health left wins', () => {
    let state = fighting(300);
    state = structuredClone(state);
    activeFighter(state, LIGHT).hp = 10;
    state.timeLeft = 2;
    state = run(state, 2);
    expect(state.phase).toBe('over');
    expect(state.winner).toBe(DARK);
    expect(state.onTime).toBe(true);
    expect(teamHealth(state, DARK)).toBe(1);
  });

  it('jumps up and comes back down', () => {
    let state = fighting(300);
    state = run(state, 1, { jump: true });
    expect(activeFighter(state, LIGHT).y).toBeGreaterThan(0);
    state = run(state, 40);
    expect(activeFighter(state, LIGHT).y).toBe(0);
    expect(activeFighter(state, LIGHT).action).toBe('idle');
  });

  it('plays out the same way every time from the same buttons', () => {
    const play = () => {
      let state = createFight({ men: 2, kings: 0 }, { men: 0, kings: 1 });
      const random = seeded(42);
      const a = freshBotMemory();
      const b = freshBotMemory();
      while (state.phase !== 'over') {
        state = stepFight(state, { light: botInput(state, LIGHT, a, 0.6, random), dark: botInput(state, DARK, b, 0.6, random) });
      }
      return state;
    };
    expect(play()).toEqual(play());
  });

  it('keeps a lone king against four men a hard fight, not a hopeless one', () => {
    let kingWins = 0;
    const games = 100;
    for (let g = 0; g < games; g++) {
      const random = seeded(g * 7919 + 13);
      let state = createFight({ men: 0, kings: 1 }, { men: 4, kings: 0 });
      const a = freshBotMemory();
      const b = freshBotMemory();
      while (state.phase !== 'over') {
        state = stepFight(state, { light: botInput(state, LIGHT, a, 0.6, random), dark: botInput(state, DARK, b, 0.6, random) });
      }
      if (state.winner === LIGHT) kingWins++;
    }
    expect(kingWins / games).toBeGreaterThan(0.2);
    expect(kingWins / games).toBeLessThan(0.6);
  }, 60_000);
});

describe('when a duel can be called', () => {
  const position = (light: string[], dark: string[], quietMoves = 0): GameState => ({
    ...createInitialState(false),
    board: boardFrom({ light: light.filter((s) => !s.startsWith('K')), dark: dark.filter((s) => !s.startsWith('K')), lightKings: light.filter((s) => s.startsWith('K')).map((s) => s.slice(1)), darkKings: dark.filter((s) => s.startsWith('K')).map((s) => s.slice(1)) }),
    quietMoves,
  });

  it('not at the start of a game', () => {
    expect(duelChance(createInitialState(false))).toBeNull();
  });

  it('one piece left against three or more: the side ahead is the favourite', () => {
    expect(duelChance(position(['Ka1'], ['b6', 'd6', 'f6', 'h6']))).toEqual({ favourite: DARK });
    expect(duelChance(position(['Ka1'], ['b6', 'd6']))).toBeNull();
  });

  it('only kings left, two or fewer each', () => {
    expect(duelChance(position(['Ka1'], ['Kh8']))).toEqual({ favourite: null });
    expect(duelChance(position(['Ka1', 'Kc1'], ['Kh8']))).toEqual({ favourite: LIGHT });
  });

  it('30 quiet moves in a row, heading for the 50-move draw', () => {
    expect(duelChance(position(['a1', 'c1', 'e1'], ['b8', 'd8', 'f8'], 29))).toBeNull();
    expect(duelChance(position(['a1', 'c1', 'e1'], ['b8', 'd8', 'f8'], 30))).toEqual({ favourite: null });
  });

  it('counts men and kings for each side', () => {
    expect(rostersFrom(position(['Ka1', 'c1'], ['b8', 'd8', 'f8']))).toEqual({
      light: { men: 1, kings: 1 },
      dark: { men: 3, kings: 0 },
    });
  });
});

describe("what a duel's worth", () => {
  it('double to the side that was ahead, a normal win to the side that was behind', () => {
    expect(duelStake(DARK, DARK)).toBe(2);
    expect(duelStake(DARK, LIGHT)).toBe(1);
    expect(duelStake(null, LIGHT)).toBe(1);
    expect(duelStake(DARK, null)).toBe(1);
  });
});
