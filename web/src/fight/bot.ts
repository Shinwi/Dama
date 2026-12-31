/**
 * The computer's fighter: walks in, attacks when in reach, blocks some attacks, jumps now and
 * then. `skill` (0 to 1) sets how quickly and how well it reacts; `random` makes every fight
 * different. Pure, like the fight engine.
 */
import { DARK, LIGHT, Side } from '../engine/types';
import { activeFighter, FightInput, FightState, NO_INPUT, STATS } from './fight';

export interface BotMemory {
  /** What it decided last, and for how many more ticks it keeps doing it. */
  plan: FightInput;
  holdTicks: number;
}

export const freshBotMemory = (): BotMemory => ({ plan: NO_INPUT, holdTicks: 0 });

export function botInput(state: FightState, side: Side, memory: BotMemory, skill: number, random: () => number): FightInput {
  if (state.phase !== 'fighting') return NO_INPUT;
  const me = activeFighter(state, side);
  const them = activeFighter(state, (side === LIGHT ? DARK : LIGHT) as Side);
  if (me.action === 'waiting' || me.action === 'down' || me.action === 'hurt') return NO_INPUT;

  // Reacting to an attack that's coming: block (better bots more often).
  const theyAttack = them.action === 'punch' || them.action === 'kick';
  const distance = Math.abs(them.x - me.x);
  if (theyAttack && distance < 140 && them.actionTick <= 3 && random() < 0.15 + 0.5 * skill) {
    memory.plan = { ...NO_INPUT, block: true };
    memory.holdTicks = 6 + Math.round(random() * 4);
  }

  if (memory.holdTicks > 0) {
    memory.holdTicks--;
    return memory.plan;
  }

  const toward = them.x > me.x ? 'right' : 'left';
  const away = toward === 'right' ? 'left' : 'right';
  const reach = STATS[me.kind].kick.reach + 23;
  const roll = random();
  let plan: FightInput;
  let hold: number;
  if (them.action === 'down' || them.action === 'waiting') {
    plan = NO_INPUT;
    hold = 10;
  } else if (distance > reach) {
    plan = { ...NO_INPUT, [toward]: true, jump: roll < 0.04 };
    hold = 4 + Math.round(random() * 6);
  } else if (roll < 0.25 + 0.35 * skill) {
    plan = { ...NO_INPUT, [distance < STATS[me.kind].punch.reach + 23 && random() < 0.6 ? 'punch' : 'kick']: true };
    hold = 1;
  } else if (roll < 0.55) {
    plan = { ...NO_INPUT, [away]: true };
    hold = 4 + Math.round(random() * 6);
  } else if (roll < 0.62) {
    plan = { ...NO_INPUT, jump: true, [toward]: true };
    hold = 1;
  } else {
    plan = NO_INPUT;
    // Slower bots stand around longer.
    hold = 2 + Math.round(random() * (10 - 8 * skill));
  }
  memory.plan = plan;
  memory.holdTicks = hold;
  return plan;
}
