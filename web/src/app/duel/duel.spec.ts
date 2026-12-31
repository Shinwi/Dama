import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DARK, LIGHT, Side } from '../../engine/types';
import { activeFighter, COUNTDOWN_TICKS, FightState } from '../../fight/fight';
import { camera } from './draw';
import { Duel } from './duel';

describe('Duel', () => {
  let fixture: ComponentFixture<Duel>;
  const el = () => fixture.nativeElement as HTMLElement;
  const state = () => fixture.componentInstance['state']() as FightState;

  async function open(playerSide: Side): Promise<void> {
    TestBed.configureTestingModule({ imports: [Duel], providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(Duel);
    fixture.componentRef.setInput('rosters', { light: { men: 0, kings: 1 }, dark: { men: 3, kings: 0 } });
    fixture.componentRef.setInput('playerSide', playerSide);
    // A computer that never does anything, so the test's buttons are all that move.
    fixture.componentRef.setInput('skill', 0);
    fixture.componentRef.setInput('random', () => 0.99);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  const ticks = (n: number) => {
    for (let i = 0; i < n; i++) fixture.componentInstance.tick();
  };

  it('shows your life bar on the left, the computer’s on the right, both full', async () => {
    await open(LIGHT);
    const meters = [...el().querySelectorAll('[role="meter"]')].map((m) => m.getAttribute('aria-label'));
    expect(meters).toEqual(['You: 100% health', 'Computer: 100% health']);
    // One pip per fighter: your king; the computer's three men.
    expect(el().querySelectorAll('[data-testid="duel-them"] .pip').length).toBe(3);
    expect(el().querySelector('[data-testid="duel-you"] .pip.king')).not.toBeNull();
  });

  it('counts down 3, 2, 1, then says Fight!', async () => {
    await open(LIGHT);
    expect(el().querySelector('[data-testid="duel-banner"]')?.textContent?.trim()).toBe('3');
    ticks(COUNTDOWN_TICKS);
    await fixture.whenStable();
    expect(el().querySelector('[data-testid="duel-banner"]')?.textContent?.trim()).toBe('Fight!');
  });

  it('a held button keeps walking; let go, it stops', async () => {
    await open(LIGHT);
    ticks(COUNTDOWN_TICKS);
    const start = activeFighter(state(), LIGHT).x;
    fixture.componentInstance.press('right');
    ticks(10);
    const walked = activeFighter(state(), LIGHT).x;
    expect(walked).toBeGreaterThan(start);
    fixture.componentInstance.release('right');
    ticks(10);
    expect(activeFighter(state(), LIGHT).x).toBe(walked);
  });

  it('a quick tap between two ticks still punches', async () => {
    await open(LIGHT);
    ticks(COUNTDOWN_TICKS);
    fixture.componentInstance.press('punch');
    fixture.componentInstance.release('punch');
    ticks(1);
    expect(activeFighter(state(), LIGHT).action).toBe('punch');
  });

  it('playing Black, you are still drawn on the left: right walks toward the computer', async () => {
    await open(DARK);
    ticks(COUNTDOWN_TICKS);
    const start = activeFighter(state(), DARK).x;
    fixture.componentInstance.press('right');
    ticks(10);
    // Black starts on the fight's right; drawn mirrored, "right" is toward White.
    expect(activeFighter(state(), DARK).x).toBeLessThan(start);
  });
});

describe('the duel camera', () => {
  it('closes in on two fighters near each other, and widens as they part', () => {
    expect(camera(380, 420, false).span).toBe(440);
    expect(camera(100, 700, false).span).toBe(800);
  });

  it('never looks past the arena walls', () => {
    const { left, span } = camera(60, 120, false);
    expect(left).toBe(0);
    expect(camera(700, 760, false).left + span).toBe(800);
  });
});
