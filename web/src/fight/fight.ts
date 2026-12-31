/**
 * The duel: when a game of dama is nearly decided (or heading for a draw), the pieces left on
 * the board fight it out as stick figures, a 2D fighting game. Each side's pieces fight one at
 * a time, tag-team style: men first, kings last. Kings are stronger, so one king against four
 * men is a hard fight, not a hopeless one.
 *
 * PURE TypeScript like the rules engine: no Angular, no DOM, no clock. `stepFight` advances one
 * tick (30 a second) from both sides' buttons, so the same inputs always give the same fight:
 * the screen runs it in the browser now, and a server could run it for online duels later.
 * Units: the arena is ARENA_WIDTH across, y is height above the ground.
 */
import { pieceCounts } from '../engine/game';
import { DARK, GameState, LIGHT, Side } from '../engine/types';

export const TICKS_PER_SECOND = 30;
export const ARENA_WIDTH = 800;
const ARENA_MARGIN = 40;
/** Two fighters' bodies can't overlap closer than this. */
const BODY_WIDTH = 46;
const GRAVITY = 1.25;
const JUMP_SPEED = 15;

export const COUNTDOWN_TICKS = 3 * TICKS_PER_SECOND;
export const FIGHT_TICKS = 60 * TICKS_PER_SECOND;
/** How long a knocked-out fighter lies there before the next one steps in. */
const DOWN_TICKS = 40;

export type FighterKind = 'man' | 'king';

/** The buttons a side holds down on one tick. */
export interface FightInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  punch: boolean;
  kick: boolean;
  block: boolean;
}

export const NO_INPUT: FightInput = { left: false, right: false, jump: false, punch: false, kick: false, block: false };

export type FighterAction = 'idle' | 'walk' | 'jump' | 'punch' | 'kick' | 'block' | 'hurt' | 'down' | 'waiting';

interface Attack {
  /** Ticks before it can hit, ticks it can hit for, then ticks to recover. */
  startup: number;
  active: number;
  recovery: number;
  /** How far in front of the body it reaches. */
  reach: number;
  damage: number;
  /** Ticks the one hit can't act. */
  stun: number;
  /** Speed the one hit is pushed back at. */
  push: number;
}

interface Stats {
  hp: number;
  speed: number;
  punch: Attack;
  kick: Attack;
}

/**
 * The balance between kings and men, tuned with computer fighters of equal skill: a king
 * alone beats one man always, three men about 70% of the time, four about 40%, five about
 * 15%. One man against another is even. (fight.spec.ts checks the four-men case stays near.)
 */
export const STATS: Record<FighterKind, Stats> = {
  man: {
    hp: 28,
    speed: 6,
    punch: { startup: 3, active: 2, recovery: 6, reach: 58, damage: 7, stun: 9, push: 4 },
    kick: { startup: 6, active: 3, recovery: 10, reach: 82, damage: 11, stun: 13, push: 9 },
  },
  king: {
    hp: 75,
    speed: 6.6,
    punch: { startup: 3, active: 2, recovery: 5, reach: 66, damage: 8, stun: 9, push: 5 },
    kick: { startup: 6, active: 3, recovery: 9, reach: 94, damage: 13, stun: 14, push: 11 },
  },
};

/** A blocked hit does this much of its damage, and pushes back a little. */
const BLOCK_DAMAGE = 0.15;

export interface Fighter {
  kind: FighterKind;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1: facing right, -1: facing left. */
  facing: 1 | -1;
  action: FighterAction;
  /** Ticks since the current action started. */
  actionTick: number;
  /** How long the current hurt (stun) lasts. */
  stunTicks: number;
  /** The current attack has already landed (each attack hits once). */
  landed: boolean;
}

export interface Team {
  side: Side;
  fighters: Fighter[];
  /** The one in the ring; the others wait their turn. */
  active: number;
}

/** What happened on a tick, for the screen's effects and sounds. */
export type FightEvent =
  | { kind: 'hit'; by: Side; attack: 'punch' | 'kick'; damage: number; blocked: boolean; x: number; y: number }
  | { kind: 'ko'; side: Side }
  | { kind: 'enter'; side: Side }
  | { kind: 'start' }
  | { kind: 'over'; winner: Side | null };

export interface FightState {
  tick: number;
  phase: 'countdown' | 'fighting' | 'over';
  light: Team;
  dark: Team;
  /** Ticks of fighting left before time runs out. */
  timeLeft: number;
  /** Set when the phase is 'over': the winning side, or null for a draw. */
  winner: Side | null;
  /** Won by time (more health left), not by knocking out the last fighter. */
  onTime: boolean;
  /** This tick's events only. */
  events: FightEvent[];
}

const teamOf = (state: FightState, side: Side) => (side === LIGHT ? state.light : state.dark);
const otherSide = (side: Side) => (-side) as Side;
const startX = (side: Side) => (side === LIGHT ? ARENA_WIDTH * 0.3 : ARENA_WIDTH * 0.7);

function newFighter(kind: FighterKind, side: Side, waiting: boolean): Fighter {
  const hp = STATS[kind].hp;
  return {
    kind,
    hp,
    maxHp: hp,
    x: startX(side),
    y: 0,
    vx: 0,
    vy: 0,
    facing: side === LIGHT ? 1 : -1,
    action: waiting ? 'waiting' : 'idle',
    actionTick: 0,
    stunTicks: 0,
    landed: false,
  };
}

/** A fight between these two rosters: men go first, kings last. */
export function createFight(light: { men: number; kings: number }, dark: { men: number; kings: number }): FightState {
  const team = (side: Side, roster: { men: number; kings: number }): Team => {
    const kinds: FighterKind[] = [...Array(roster.men).fill('man'), ...Array(roster.kings).fill('king')];
    return { side, fighters: kinds.map((kind, i) => newFighter(kind, side, i > 0)), active: 0 };
  };
  return {
    tick: 0,
    phase: 'countdown',
    light: team(LIGHT, light),
    dark: team(DARK, dark),
    timeLeft: FIGHT_TICKS,
    winner: null,
    onTime: false,
    events: [],
  };
}

/** The pieces on the board as two rosters. */
export function rostersFrom(state: GameState): { light: { men: number; kings: number }; dark: { men: number; kings: number } } {
  const light = { men: 0, kings: 0 };
  const dark = { men: 0, kings: 0 };
  for (const cell of state.board) {
    if (cell === 0) continue;
    const roster = cell > 0 ? light : dark;
    if (Math.abs(cell) === 2) roster.kings++;
    else roster.men++;
  }
  return { light, dark };
}

export function activeFighter(state: FightState, side: Side): Fighter {
  const team = teamOf(state, side);
  return team.fighters[team.active];
}

/** Health left over health at the start, 0 to 1, for the whole team. */
export function teamHealth(state: FightState, side: Side): number {
  const team = teamOf(state, side);
  const max = team.fighters.reduce((sum, f) => sum + f.maxHp, 0);
  return team.fighters.reduce((sum, f) => sum + Math.max(0, f.hp), 0) / max;
}

/** One tick of the fight, from each side's buttons. Returns a new state; the old one is untouched. */
export function stepFight(previous: FightState, inputs: { light: FightInput; dark: FightInput }): FightState {
  const state: FightState = structuredClone({ ...previous, events: [] });
  state.tick++;
  if (state.phase === 'over') return state;

  if (state.phase === 'countdown') {
    if (state.tick >= COUNTDOWN_TICKS) {
      state.phase = 'fighting';
      state.events.push({ kind: 'start' });
    }
    return state;
  }

  for (const side of [LIGHT, DARK] as Side[]) {
    act(state, side, side === LIGHT ? inputs.light : inputs.dark);
  }
  for (const side of [LIGHT, DARK] as Side[]) move(activeFighter(state, side));
  separate(activeFighter(state, LIGHT), activeFighter(state, DARK));
  // Both sides' hits are found first, then applied: two attacks landing on the same tick
  // both count, whichever side is listed first.
  const hits = ([LIGHT, DARK] as Side[]).map((side) => strike(state, side));
  for (const hit of hits) hit?.();
  for (const side of [LIGHT, DARK] as Side[]) knockouts(state, side);

  state.timeLeft--;
  if (state.phase === 'fighting' && state.timeLeft <= 0) {
    const light = teamHealth(state, LIGHT);
    const dark = teamHealth(state, DARK);
    finish(state, light > dark ? LIGHT : dark > light ? DARK : null, true);
  }
  return state;
}

function finish(state: FightState, winner: Side | null, onTime: boolean): void {
  state.phase = 'over';
  state.winner = winner;
  state.onTime = onTime;
  state.events.push({ kind: 'over', winner });
}

function setAction(fighter: Fighter, action: FighterAction): void {
  fighter.action = action;
  fighter.actionTick = 0;
  fighter.landed = false;
}

function attackOf(fighter: Fighter): Attack | null {
  if (fighter.action !== 'punch' && fighter.action !== 'kick') return null;
  return STATS[fighter.kind][fighter.action];
}

/** Reads the buttons: what the fighter starts doing this tick. */
function act(state: FightState, side: Side, input: FightInput): void {
  const me = activeFighter(state, side);
  const them = activeFighter(state, otherSide(side));
  me.actionTick++;

  if (me.action === 'down' || me.action === 'waiting') return;
  if (me.action === 'hurt') {
    if (me.actionTick >= me.stunTicks) setAction(me, me.y > 0 ? 'jump' : 'idle');
    else return;
  }
  const attack = attackOf(me);
  if (attack) {
    if (me.actionTick < attack.startup + attack.active + attack.recovery) return;
    setAction(me, me.y > 0 ? 'jump' : 'idle');
  }

  const airborne = me.y > 0;
  // Face the opponent whenever free to turn.
  if (them.action !== 'waiting') me.facing = them.x >= me.x ? 1 : -1;

  if (input.punch || input.kick) {
    setAction(me, input.kick ? 'kick' : 'punch');
    if (!airborne) me.vx = 0;
    return;
  }
  if (!airborne && input.block) {
    if (me.action !== 'block') setAction(me, 'block');
    me.vx = 0;
    return;
  }
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (!airborne && input.jump) {
    setAction(me, 'jump');
    me.vy = JUMP_SPEED;
    me.vx = dir * STATS[me.kind].speed;
    return;
  }
  if (airborne) return; // keeps its jump arc
  me.vx = dir * STATS[me.kind].speed;
  const next: FighterAction = dir !== 0 ? 'walk' : 'idle';
  if (me.action !== next) setAction(me, next);
}

function move(fighter: Fighter): void {
  if (fighter.action === 'waiting') return;
  fighter.x += fighter.vx;
  if (fighter.y > 0 || fighter.vy > 0) {
    fighter.y = Math.max(0, fighter.y + fighter.vy);
    fighter.vy -= GRAVITY;
    if (fighter.y === 0) {
      fighter.vy = 0;
      if (fighter.action === 'jump') setAction(fighter, 'idle');
    }
  }
  // Pushes (from hits) slow down on the ground.
  if (fighter.y === 0 && (fighter.action === 'hurt' || fighter.action === 'down' || fighter.action === 'block')) {
    fighter.vx *= 0.8;
  }
  fighter.x = Math.min(ARENA_WIDTH - ARENA_MARGIN, Math.max(ARENA_MARGIN, fighter.x));
}

/** Bodies on the ground don't pass through each other: each is pushed back half the overlap. */
function separate(a: Fighter, b: Fighter): void {
  if (a.action === 'waiting' || b.action === 'waiting' || a.action === 'down' || b.action === 'down') return;
  if (Math.abs(a.y - b.y) > 60) return;
  const gap = Math.abs(a.x - b.x);
  if (gap >= BODY_WIDTH) return;
  const push = (BODY_WIDTH - gap) / 2;
  const aLeft = a.x < b.x || (a.x === b.x && a.facing === 1);
  a.x += aLeft ? -push : push;
  b.x += aLeft ? push : -push;
  for (const f of [a, b]) f.x = Math.min(ARENA_WIDTH - ARENA_MARGIN, Math.max(ARENA_MARGIN, f.x));
}

/** An attack in its active ticks hits the opponent if they're within reach, in front, at about the same height. */
function strike(state: FightState, side: Side): (() => void) | null {
  const me = activeFighter(state, side);
  const them = activeFighter(state, otherSide(side));
  const attack = attackOf(me);
  if (!attack || me.landed) return null;
  if (me.actionTick < attack.startup || me.actionTick >= attack.startup + attack.active) return null;
  if (them.action === 'down' || them.action === 'waiting') return null;
  const ahead = (them.x - me.x) * me.facing;
  if (ahead < 0 || ahead > attack.reach + BODY_WIDTH / 2) return null;
  if (Math.abs(them.y - me.y) > 70) return null;
  const kind = me.action as 'punch' | 'kick';
  return () => land(state, side, me, them, attack, kind);
}

function land(state: FightState, side: Side, me: Fighter, them: Fighter, attack: Attack, kind: 'punch' | 'kick'): void {
  me.landed = true;
  const blocked = them.action === 'block' && them.facing === -me.facing;
  const damage = blocked ? Math.max(1, Math.round(attack.damage * BLOCK_DAMAGE)) : attack.damage;
  them.hp = Math.max(0, them.hp - damage);
  them.vx = me.facing * (blocked ? attack.push / 3 : attack.push);
  if (!blocked) {
    setAction(them, 'hurt');
    them.stunTicks = attack.stun;
  }
  state.events.push({
    kind: 'hit',
    by: side,
    attack: kind,
    damage,
    blocked,
    x: them.x - me.facing * 10,
    y: them.y + (kind === 'kick' ? 50 : 80),
  });
}

/** A fighter out of health goes down; after a moment the next one steps in, or the fight is over. */
function knockouts(state: FightState, side: Side): void {
  const team = teamOf(state, side);
  const me = team.fighters[team.active];
  if (me.hp <= 0 && me.action !== 'down') {
    setAction(me, 'down');
    me.vx = -me.facing * 6;
    state.events.push({ kind: 'ko', side });
    if (team.active === team.fighters.length - 1) finish(state, otherSide(side), false);
    return;
  }
  if (me.action === 'down' && me.actionTick >= DOWN_TICKS && team.active < team.fighters.length - 1) {
    team.active++;
    const next = team.fighters[team.active];
    const them = activeFighter(state, otherSide(side));
    // Steps in at its own end of the arena, away from the opponent.
    next.x = them.x > ARENA_WIDTH / 2 ? ARENA_MARGIN + 20 : ARENA_WIDTH - ARENA_MARGIN - 20;
    next.facing = them.x >= next.x ? 1 : -1;
    setAction(next, 'idle');
    state.events.push({ kind: 'enter', side });
  }
}

// ---- When a duel can be called, and what it's worth ------------------------------------

/** Quiet moves after which a game heading for the 50-move draw may be settled by a duel. */
export const DUEL_QUIET_MOVES = 30;

/**
 * Whether the position allows a duel, and which side is ahead (the favourite: more pieces;
 * null if level). A duel is for games that are nearly over or going nowhere: one side down to
 * a single piece against three or more, only kings left with two or fewer each, or 30 moves
 * in a row with no capture and no man moved.
 */
export function duelChance(state: GameState): { favourite: Side | null } | null {
  const counts = pieceCounts(state);
  const favourite = counts.light > counts.dark ? LIGHT : counts.dark > counts.light ? DARK : null;
  const fewest = Math.min(counts.light, counts.dark);
  const most = Math.max(counts.light, counts.dark);
  if (fewest === 0) return null;
  const onlyKings = state.board.every((cell) => cell === 0 || Math.abs(cell) === 2);
  if ((fewest === 1 && most >= 3) || (onlyKings && most <= 2) || state.quietMoves >= DUEL_QUIET_MOVES) {
    return { favourite };
  }
  return null;
}

/**
 * The duel's stake, as a multiple of a normal game's: the side that was ahead wins (and the
 * other loses) double; the side that was behind wins back a normal win. Level: normal.
 */
export function duelStake(favourite: Side | null, winner: Side | null): number {
  if (winner === null || favourite === null) return 1;
  return winner === favourite ? 2 : 1;
}
