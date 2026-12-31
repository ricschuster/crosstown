import { controlRows, using } from './controls';
import { diagnosticText, graphicsName, ISSUES_URL } from './diagnostics';
import { Menu, type MenuAction, type ScreenId } from './menu';
import { clearProgress, hasProgress, loadProgress, progressSurvives } from './progress';
import { RIVALS } from './rivals';
import { getSettings } from './settings';
import { VERSION } from './version';
import type { CityView } from './scene/cityview';
import type { CityWorld } from './cityworld';
import type { PadReader } from './gamepad';

/**
 * Does this address stop at the title screen?
 *
 * A bare one does. Every query string the game has is for looking at it or
 * measuring it, and a tool that asked for one wants the city, not a menu.
 */
export function hasFrontDoor(params: URLSearchParams): boolean {
  return !['renderer', 'view', 'look', 'debug'].some((name) => params.has(name));
}

/** A key, as one of the six things a menu understands. A gamepad says the same six itself (`gamepad.ts`). */
export function menuAction(key: string, shift = false): MenuAction | null {
  switch (key.toLowerCase()) {
    case 'arrowup':
    case 'w':
      return 'up';
    case 'arrowdown':
    case 's':
      return 'down';
    case 'arrowleft':
    case 'a':
      return 'left';
    case 'arrowright':
    case 'd':
      return 'right';
    case 'tab':
      return shift ? 'up' : 'down';
    case 'enter':
    case ' ':
      return 'select';
    case 'escape':
    case 'backspace':
      return 'back';
    default:
      return null;
  }
}

const TITLES: Record<ScreenId, string> = {
  title: 'CROSSTOWN',
  pause: 'PAUSED',
  newgame: 'DIFFICULTY',
  settings: 'SETTINGS',
  controls: 'CONTROLS',
  reset: 'RESET SAVE',
  feedback: 'SEND FEEDBACK',
};

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

/**
 * The title screen and the pause menu, as elements over the canvas.
 *
 * Elements rather than the HUD's canvas because these are read and clicked
 * rather than glanced at: they get a real font, a screen reader and a textarea
 * for nothing. `Menu` holds the state; this draws it, turns keys and clicks
 * into its actions, and tells the view when the world runs.
 */
export class FrontDoor {
  private readonly menu: Menu;
  private readonly panel = make('div', 'menu');
  private phase: 'title' | 'driving' | 'paused' = 'driving';
  private note = '';
  /** The device the menu was last drawn for. */
  private drawnFor = '';
  /** Before the title's idling city can write anything to the save. */
  private readonly started = hasProgress(loadProgress());

  constructor(
    private readonly stage: HTMLElement,
    private readonly view: CityView,
    private readonly world: CityWorld,
    private readonly gl: HTMLCanvasElement,
  ) {
    this.menu = new Menu({
      started: this.started,
      play: () => this.play(),
      resetSave: () => this.resetSave(),
      openIssues: () => void window.open(ISSUES_URL, '_blank', 'noopener'),
      copyReport: () => void this.copyReport(),
    });
    this.panel.tabIndex = -1;
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    stage.append(this.panel);

    // Phones have no Escape. Shown by the stylesheet for a coarse pointer only.
    const button = make('button', 'pause-button', 'II');
    button.setAttribute('aria-label', 'Pause');
    button.addEventListener('click', () => this.pause());
    stage.append(button);

    // In the capture phase, ahead of the view's own listener: a key meant for
    // the menu must not also be a key held down in the car.
    addEventListener('keydown', (e) => this.key(e), { capture: true });
    view.onPad = (pad) => this.pad(pad);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        // The title makes a sound too, and a hidden tab should make none.
        if (this.phase === 'title') view.setMode('paused');
      } else if (this.phase === 'title') view.setMode('title');
      else view.redraw();
    });
  }

  /** Is a menu up? */
  get open(): boolean {
    return this.phase !== 'driving';
  }

  showTitle(): void {
    this.phase = 'title';
    this.view.setMode('title');
    this.menu.show('title');
    this.draw();
  }

  /** Stop the world, if it is running. */
  pause(): void {
    if (this.phase !== 'driving') return;
    this.phase = 'paused';
    this.world.save();
    this.view.setMode('paused');
    this.menu.show('pause');
    this.draw();
  }

  act(action: MenuAction): void {
    if (!this.open) return;
    this.note = '';
    this.view.clickAudio(action === 'select' ? 'pick' : action === 'back' ? 'back' : 'move');
    this.menu.act(action);
    this.draw();
  }

  private play(): void {
    if (this.phase === 'title') {
      // The city ran while the title was up, and its traffic may have found
      // the parked car. Start from the spot, whole.
      this.world.spawn();
      this.world.damage = 0;
      this.world.lessons.on = true;
    }
    this.phase = 'driving';
    this.menu.close();
    this.view.setMode('driving');
  }

  /** A clean start is a fresh page: nothing half-reset can be left in the world. */
  private resetSave(): void {
    this.view.setMode('paused');
    clearProgress();
    location.reload();
  }

  /** A gamepad, once a frame, before the world is stepped. */
  private pad(pad: PadReader): void {
    if (pad.lost && using.device === 'pad') {
      using.device = 'keys';
      this.note = 'The gamepad was disconnected.';
      if (this.open) this.draw();
      else this.pause();
      return;
    }
    const failure = this.stage.querySelector('.failure');
    if (failure) {
      if (pad.action === 'select') failure.querySelector('button')?.click();
      return;
    }
    if (!this.open) {
      if (pad.pause) this.pause();
      return;
    }
    // START picks what is lit on the way in, so a new game still asks how hard.
    if (pad.pause && (this.menu.screen === 'title' || this.menu.screen === 'newgame')) this.act('select');
    else if (pad.pause && this.phase === 'paused') {
      this.note = '';
      this.play();
      this.draw();
    } else if (pad.action) this.act(pad.action);
    else if (this.drawnFor !== using.device + using.padId) this.draw();
  }

  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A failure message is up, with a button of its own to press.
    if (this.stage.querySelector('.failure')) return;
    const key = e.key.toLowerCase();
    if (!this.open) {
      if (e.repeat || (key !== 'escape' && key !== 'p')) return;
      e.stopImmediatePropagation();
      this.pause();
      return;
    }
    this.view.wakeAudio();
    using.device = 'keys';
    // Sound and fullscreen are the page's, and work everywhere.
    if (key === 'm' || key === 'f') return;
    e.stopImmediatePropagation();
    if (key === 'p' && this.phase === 'paused' && !e.repeat) {
      this.play();
      this.draw();
      return;
    }
    const action = menuAction(e.key, e.shiftKey);
    if (!action) return;
    e.preventDefault();
    // Holding a direction runs down the list. Holding Enter must not run
    // through a menu, least of all into the one that deletes a save.
    if (e.repeat && (action === 'select' || action === 'back')) return;
    this.act(action);
  }

  private draw(): void {
    const screen = this.menu.screen;
    this.drawnFor = using.device + using.padId;
    this.panel.hidden = screen === null;
    if (!screen) {
      this.panel.replaceChildren();
      this.panel.blur();
      return;
    }
    this.panel.className = `menu ${this.phase}`;
    this.panel.setAttribute('aria-label', TITLES[screen]);

    const card = make('div', `card ${screen}`);
    card.append(make(screen === 'title' ? 'h1' : 'h2', '', TITLES[screen]));
    card.append(...this.body(screen));

    const list = make('div', 'rows');
    this.menu.rows().forEach((row, i) => {
      const here = i === this.menu.cursor;
      const line = make('div', here ? 'row here' : 'row');
      const button = make('button', '', row.label);
      button.tabIndex = -1;
      button.id = `menu-${row.id}`;
      if (here) this.panel.setAttribute('aria-activedescendant', button.id);
      button.addEventListener('click', () => {
        this.menu.point(i);
        this.press('select');
      });
      line.append(button);
      if (row.value !== undefined) {
        const step = (by: 'left' | 'right', label: string) => {
          const arrow = make('button', 'step', label);
          arrow.tabIndex = -1;
          arrow.setAttribute('aria-label', `${row.label} ${by === 'left' ? 'down' : 'up'}`);
          arrow.addEventListener('click', () => {
            this.menu.point(i);
            this.press(by);
          });
          return arrow;
        };
        const value = make('span', 'value', row.value);
        line.append(step('left', '\u25C2'));
        if (row.level !== undefined) {
          const bar = make('span', 'bar');
          const fill = make('span', 'fill');
          fill.style.width = `${row.level * 100}%`;
          bar.append(fill);
          line.append(bar);
        }
        line.append(value, step('right', '\u25B8'));
      }
      list.append(line);
    });
    card.append(list);
    const about = this.menu.rows()[this.menu.cursor]?.about ?? '';
    const note = make('p', this.note ? 'note' : 'note about', this.note || about);
    note.setAttribute('role', 'status');
    card.append(note);

    this.panel.replaceChildren(card, make('p', 'version', `Crosstown ${VERSION}`));
    this.panel.focus({ preventScroll: true });
  }

  /** A click: the same action a key makes, and just as good a gesture to start the sound with. */
  private press(action: MenuAction): void {
    this.view.wakeAudio();
    this.act(action);
  }

  /** What a screen says above its rows. */
  private body(screen: ScreenId): HTMLElement[] {
    switch (screen) {
      case 'title': {
        const { rep, beaten } = this.world;
        const lines = [
          make(
            'p',
            'sub',
            this.started
              ? `${rep.total.toLocaleString('en-US')} Rep  ·  ${beaten} of ${RIVALS.length} rivals beaten`
              : 'Kestrel Bay is open. Drive it, race it, and do not stop for the police.',
          ),
        ];
        if (!progressSurvives()) {
          lines.push(make('p', 'warn', 'This browser is not keeping saves, so progress ends with this tab.'));
        }
        return lines;
      }
      case 'reset':
        return [make('p', '', 'Your Rep, cars, parts and rivals beaten will be gone for good. Settings stay.')];
      case 'controls': {
        const list = make('dl', 'keys');
        for (const [key, what] of controlRows()) list.append(make('dt', '', key), make('dd', '', what));
        return [list];
      }
      case 'feedback': {
        const box = make('textarea');
        box.readOnly = true;
        box.rows = 9;
        box.tabIndex = -1;
        box.value = this.report();
        box.setAttribute('aria-label', 'Details to paste into a report');
        return [
          make('p', '', 'Say what happened on GitHub, and paste these details with it. Nothing is sent from here.'),
          box,
        ];
      }
      default:
        return [];
    }
  }

  private report(): string {
    const { world } = this;
    return diagnosticText({
      browser: navigator.userAgent,
      graphics: graphicsName(this.gl.getContext('webgl2')),
      size: `${this.gl.width}x${this.gl.height}`,
      quality: getSettings().quality,
      saves: progressSurvives(),
      game: {
        car: world.car.name,
        x: world.x,
        z: world.z,
        hour: world.hour,
        rep: world.rep.total,
        beaten: world.beaten,
        doing: world.race.state !== 'idle' ? `race ${world.race.state}` : `police ${world.police.state}`,
      },
    });
  }

  private async copyReport(): Promise<void> {
    const text = this.report();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // Refused, or a page not served over HTTPS. The old way needs a selection.
      const box = this.panel.querySelector('textarea');
      box?.select();
      copied = box !== null && document.execCommand('copy');
    }
    if (this.menu.screen !== 'feedback') return;
    this.note = copied ? 'Copied.' : 'Could not copy. Select the text above and copy it by hand.';
    this.draw();
  }
}
