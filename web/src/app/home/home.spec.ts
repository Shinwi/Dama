import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { defaultSettings, Settings } from '../game/game-controller';
import { OnlineServerState } from '../game/game.service';
import { GameSetup, Home } from './home';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
    fixture = TestBed.createComponent(Home);
    fixture.componentRef.setInput('settings', defaultSettings());
  });

  async function show(server: OnlineServerState, extra: { settings?: Partial<Settings>; inviteCode?: string } = {}) {
    if (extra.settings) fixture.componentRef.setInput('settings', { ...defaultSettings(), ...extra.settings });
    if (extra.inviteCode) fixture.componentRef.setInput('inviteCode', extra.inviteCode);
    fixture.componentRef.setInput('onlineServer', server);
    await fixture.whenStable();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (e: Element | null | undefined) => e?.textContent?.trim();
  const button = (name: string) => [...el().querySelectorAll('button')].find((b) => text(b) === name);
  /** An opponent tile in the lobby, by its title. */
  const tile = (name: string) => [...el().querySelectorAll<HTMLButtonElement>('.tile')].find((b) => text(b.querySelector('.tile-title')) === name);
  const heading = () => text(el().querySelector('h1'));

  async function click(target: HTMLButtonElement | undefined) {
    target!.click();
    await fixture.whenStable();
  }

  it('shows the Online tile only once the server has answered', async () => {
    await show('checking');
    expect(tile('Online')).toBeUndefined();
    await show('down');
    expect(tile('Online')).toBeUndefined();
    await show('up');
    expect(tile('Online')).toBeDefined();
  });

  it('Quick play replays the last offline game; after an online one, it is vs the computer', async () => {
    const started: GameSetup[] = [];
    fixture.componentInstance.start.subscribe((setup) => started.push(setup));
    await show('up', { settings: { mode: 'online', difficulty: 'hard' } });
    expect(text(el().querySelector('[data-testid="quick-setup"]'))).toBe('Vs computer · Hard');
    await click(button('Play'));
    expect(started.map((s) => [s.mode, s.difficulty, s.online])).toEqual([['computer', 'hard', undefined]]);
  });

  it('a tile opens its setup, and Back returns to the lobby', async () => {
    await show('up');
    await click(tile('1v1'));
    expect(heading()).toBe('1v1');
    expect(el().querySelector('[aria-label="Difficulty"]')).toBeNull();
    await click(el().querySelector<HTMLButtonElement>('[aria-label="Back"]')!);
    expect(button('Play')).toBeDefined();
  });

  it("keeps the player's own pick when the server turns up later", async () => {
    await show('checking', { settings: { mode: 'online' } });
    await click(tile('1v1'));
    await show('up');
    expect(heading()).toBe('1v1');
  });

  it('explains an invite link that cannot be used', async () => {
    await show('down', { inviteCode: 'K7QX' });
    expect(el().querySelector('[data-testid="online-unavailable"]')?.textContent).toContain(
      "Online games aren't available right now.",
    );
    expect(el().querySelector('[data-testid="room-code-input"]')).toBeNull();
  });

  it('opens an invite link on "Join room" when the server is there', async () => {
    await show('up', { inviteCode: 'K7QX' });
    expect(el().querySelector('[data-testid="online-unavailable"]')).toBeNull();
    expect((el().querySelector('[data-testid="room-code-input"]') as HTMLInputElement).value).toBe('K7QX');
  });

  it('picks a move timer, except when joining a room (the room has its own)', async () => {
    await show('up');
    const emitted: unknown[] = [];
    fixture.componentInstance.start.subscribe((setup) => emitted.push(setup.moveTime));
    await click(tile('Vs computer'));
    const timer = () => el().querySelector('[aria-label="Move timer"]');
    expect(text(timer()?.querySelector('[aria-pressed="true"]'))).toBe('30s');
    await click(button('1 min'));
    await click(button('Start game'));
    expect(emitted).toEqual([60]);

    await click(el().querySelector<HTMLButtonElement>('[aria-label="Back"]')!);
    await click(tile('Online'));
    expect(timer()).not.toBeNull(); // creating a room
    await click(button('Join room'));
    expect(timer()).toBeNull();
  });
});
