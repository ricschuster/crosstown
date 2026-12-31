import { DIFFICULTIES, DIFFICULTY_WORDS } from './difficulty';
import { changeSettings, getSettings, QUALITIES } from './settings';

/**
 * The menus that stop the world: title, pause, and what hangs off them.
 *
 * Not the Quick Menu, which is used while driving and never pauses (#90). This
 * is the state only - which screen, which row, what a press does - with no DOM
 * and no key codes in it. Whoever reads a keyboard, a mouse or a gamepad turns
 * it into one of six actions and hands it to `act`; `frontdoor.ts` draws the
 * answer.
 */
export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'select' | 'back';

export type ScreenId = 'title' | 'newgame' | 'pause' | 'settings' | 'controls' | 'reset' | 'feedback';

export interface MenuRow {
  id: string;
  label: string;
  /** What it is set to, for a row that is a setting. */
  value?: string;
  /** 0..1, for a row that is a level. */
  level?: number;
  /** What it means, said while the cursor is on it. */
  about?: string;
  select?: () => void;
  /** Left and right, for a row that can be turned up and down. */
  adjust?: (by: -1 | 1) => void;
}

/** What the menu can ask the game to do. */
export interface MenuHost {
  /** Is there a game to go back to, rather than one to start? */
  readonly started: boolean;
  /** From the title or from pause: get on with it. */
  play(): void;
  resetSave(): void;
  openIssues(): void;
  copyReport(): void;
}

/** A level moves in tenths. Rounded, or ten presses down is not quite silence. */
const nudge = (level: number, by: number) => Math.min(1, Math.max(0, Math.round(level * 10 + by) / 10));

export class Menu {
  private readonly stack: { screen: ScreenId; cursor: number }[] = [];

  constructor(private readonly host: MenuHost) {}

  get screen(): ScreenId | null {
    return this.stack.at(-1)?.screen ?? null;
  }

  get cursor(): number {
    return this.stack.at(-1)?.cursor ?? 0;
  }

  /** Show `screen` and forget whatever was behind it. */
  show(screen: ScreenId): void {
    this.stack.length = 0;
    this.enter(screen);
  }

  close(): void {
    this.stack.length = 0;
  }

  /** The rows of the screen that is up, in order. */
  rows(): MenuRow[] {
    switch (this.screen) {
      case 'title':
        return [
          this.host.started
            ? { id: 'play', label: 'Continue', select: () => this.host.play() }
            : { id: 'play', label: 'Play', select: () => this.askDifficulty() },
          ...this.shared(),
        ];
      case 'newgame':
        return [
          ...DIFFICULTIES.map((difficulty) => ({
            id: difficulty,
            ...DIFFICULTY_WORDS[difficulty],
            select: () => {
              changeSettings({ difficulty });
              this.host.play();
            },
          })),
          this.back(),
        ];
      case 'pause':
        return [{ id: 'play', label: 'Resume', select: () => this.host.play() }, ...this.shared()];
      case 'settings':
        return [
          this.difficulty(),
          this.level('master', 'Volume'),
          this.level('effects', 'Effects'),
          this.level('music', 'Music'),
          this.quality(),
          { id: 'reset', label: 'Reset save...', select: () => this.enter('reset') },
          this.back(),
        ];
      case 'reset':
        // Keeping it comes first, so a double press on the way in is harmless.
        return [
          { id: 'keep', label: 'Keep my save', select: () => this.leave() },
          { id: 'wipe', label: 'Delete it and start again', select: () => this.host.resetSave() },
        ];
      case 'feedback':
        return [
          { id: 'copy', label: 'Copy the details', select: () => this.host.copyReport() },
          { id: 'issues', label: 'Open the issues page', select: () => this.host.openIssues() },
          this.back(),
        ];
      case 'controls':
        return [this.back()];
      default:
        return [];
    }
  }

  act(action: MenuAction): void {
    const at = this.stack.at(-1);
    if (!at) return;
    const rows = this.rows();
    const row = rows[at.cursor];
    if (action === 'up') at.cursor = (at.cursor + rows.length - 1) % rows.length;
    else if (action === 'down') at.cursor = (at.cursor + 1) % rows.length;
    else if (action === 'left') row.adjust?.(-1);
    else if (action === 'right') row.adjust?.(1);
    else if (action === 'select') row.select?.();
    else this.leave();
  }

  /** Put the cursor on a row, for a mouse. */
  point(index: number): void {
    const at = this.stack.at(-1);
    if (at && index >= 0 && index < this.rows().length) at.cursor = index;
  }

  private shared(): MenuRow[] {
    return [
      { id: 'settings', label: 'Settings', select: () => this.enter('settings') },
      { id: 'controls', label: 'Controls', select: () => this.enter('controls') },
      { id: 'feedback', label: 'Send feedback', select: () => this.enter('feedback') },
    ];
  }

  private level(key: 'master' | 'effects' | 'music', label: string): MenuRow {
    const level = getSettings()[key];
    return {
      id: key,
      label,
      level,
      value: level === 0 ? 'off' : `${Math.round(level * 100)}%`,
      adjust: (by) => changeSettings({ [key]: nudge(level, by) }),
    };
  }

  private difficulty(): MenuRow {
    const { difficulty } = getSettings();
    const turn = (by: -1 | 1) => {
      const next = (DIFFICULTIES.indexOf(difficulty) + by + DIFFICULTIES.length) % DIFFICULTIES.length;
      changeSettings({ difficulty: DIFFICULTIES[next] });
    };
    const { label, about } = DIFFICULTY_WORDS[difficulty];
    return {
      id: 'difficulty',
      label: 'Difficulty',
      value: label.toLowerCase(),
      about: `${about} Changes with your next event.`,
      adjust: turn,
      select: () => turn(1),
    };
  }

  /** A new game asks once, on the setting as it stands, so a double press is the default. */
  private askDifficulty(): void {
    this.enter('newgame');
    this.point(DIFFICULTIES.indexOf(getSettings().difficulty));
  }

  private quality(): MenuRow {
    const quality = getSettings().quality;
    const turn = (by: -1 | 1) => {
      const next = (QUALITIES.indexOf(quality) + by + QUALITIES.length) % QUALITIES.length;
      changeSettings({ quality: QUALITIES[next] });
    };
    return { id: 'quality', label: 'Graphics', value: quality, adjust: turn, select: () => turn(1) };
  }

  private back(): MenuRow {
    return { id: 'back', label: 'Back', select: () => this.leave() };
  }

  private enter(screen: ScreenId): void {
    this.stack.push({ screen, cursor: 0 });
  }

  /** One step back. Out of pause is back to driving; the title has no way out but in. */
  private leave(): void {
    if (this.stack.length > 1) this.stack.pop();
    else if (this.screen === 'pause') this.host.play();
  }
}
