import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DARK, LIGHT } from '../../engine/types';
import { formatClock, PlayerBar } from './player-bar';

describe('PlayerBar', () => {
  let fixture: ComponentFixture<PlayerBar>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (id: string) => el().querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [PlayerBar], providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(PlayerBar);
    fixture.componentRef.setInput('side', LIGHT);
    fixture.componentRef.setInput('name', 'You');
    fixture.componentRef.setInput('detail', 'White');
    fixture.componentRef.setInput('captured', 3);
    fixture.componentRef.setInput('moveTimeMs', 30_000);
    await fixture.whenStable();
  });

  it('shows the name, what they captured, and a full clock while waiting', () => {
    expect(text('name-light')).toBe('You');
    expect(text('score-light')).toBe('3');
    expect(el().querySelector('[data-testid="score-light"]')?.getAttribute('aria-label')).toBe('You captured 3');
    expect(text('clock-light')).toBe('0:30');
  });

  it('lights up on their turn, in red for the last 10 seconds', async () => {
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('leftMs', 23_400);
    await fixture.whenStable();
    expect(el().classList).toContain('active');
    expect(el().classList).not.toContain('low');
    expect(text('clock-light')).toBe('0:24');
    fixture.componentRef.setInput('leftMs', 9_000);
    await fixture.whenStable();
    expect(el().classList).toContain('low');
  });

  it('has no clock without a move timer, and uses the colour of its side', async () => {
    fixture.componentRef.setInput('moveTimeMs', 0);
    fixture.componentRef.setInput('side', DARK);
    await fixture.whenStable();
    expect(el().querySelector('[data-testid^="clock-"]')).toBeNull();
    expect(text('name-dark')).toBe('You');
  });

  it("shows the computer thinking, in words for screen readers", async () => {
    const thinking = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="thinking"]');
    expect(thinking()).toBeNull();
    fixture.componentRef.setInput('thinking', true);
    await fixture.whenStable();
    expect(thinking()?.textContent?.trim()).toBe('Thinking…');
  });
});

describe('formatClock', () => {
  it('rounds up to whole seconds, so 0:00 is really the end', () => {
    expect(formatClock(30_000)).toBe('0:30');
    expect(formatClock(9_001)).toBe('0:10');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(60_000)).toBe('1:00');
  });
});
