import { Haptics, PATTERNS } from './haptics';

describe('Haptics', () => {
  let calls: number[][];
  const original = navigator.vibrate;

  beforeEach(() => {
    calls = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: number[]) => {
        calls.push(pattern);
        return true;
      },
    });
  });
  afterEach(() => Object.defineProperty(navigator, 'vibrate', { configurable: true, value: original }));

  it('buzzes the patterns, one tap per captured piece', () => {
    const haptics = new Haptics();
    haptics.move();
    haptics.capture(3);
    haptics.win();
    expect(calls).toEqual([[...PATTERNS.move], [25, 25, 40, 25, 40], [...PATTERNS.win]]);
  });

  it('stays still when switched off', () => {
    const haptics = new Haptics();
    haptics.setOn(false);
    haptics.capture(1);
    haptics.nope();
    expect(calls).toEqual([]);
  });

  it('does nothing, without throwing, where the browser cannot vibrate', () => {
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined });
    expect(Haptics.supported()).toBe(false);
    expect(() => new Haptics().win()).not.toThrow();
  });
});
