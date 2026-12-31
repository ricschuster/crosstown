/**
 * What the page says when the game cannot run.
 *
 * Imports nothing, on purpose: it has to work when the reason for the failure
 * is that something else did not load. A tester's alternative to this is a
 * black rectangle, and "it was black" is a bug report nobody can act on.
 */
export type Failure = 'no-webgl' | 'context-lost' | 'boot' | 'crash';

const WORDS: Record<Failure, [string, string]> = {
  'no-webgl': [
    'This browser cannot draw the city',
    'Crosstown needs WebGL 2, and it is missing or switched off here. A current Chrome, Edge, Firefox or Safari ' +
      'has it. If this is one of those, look for "graphics acceleration" in its settings, turn it on and restart it.',
  ],
  'context-lost': [
    'The graphics card stopped answering',
    'The browser lost its hold on it, which can happen after sleep, a driver update or when memory runs short. ' +
      'Reload to carry on from your last save. If it keeps happening, set Graphics to low.',
  ],
  boot: [
    'Kestrel Bay did not load',
    'Something went wrong while the game was starting. Reload to try again. If it fails twice, please report it ' +
      'with the line below.',
  ],
  crash: [
    'The game hit a fault and stopped',
    'Reload to carry on from your last save. Please report it with the line below, and what you were doing.',
  ],
};

export function failureWords(kind: Failure): { title: string; text: string } {
  const [title, text] = WORDS[kind];
  return { title, text };
}

/** One line of what an error was, for a person to pass on. */
export function errorLine(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Say it, over whatever is on the stage. Only the first failure: the rest are its echoes. */
export function showFailure(stage: HTMLElement, kind: Failure, error?: unknown): void {
  if (stage.querySelector('.failure')) return;
  stage.querySelector('.loading')?.remove(); // whatever was coming, it is not now
  const words = failureWords(kind);
  const panel = document.createElement('div');
  panel.className = 'failure';
  panel.setAttribute('role', 'alert');

  const title = document.createElement('h2');
  title.textContent = words.title;
  const text = document.createElement('p');
  text.textContent = words.text;
  panel.append(title, text);
  if (error !== undefined) {
    const line = document.createElement('code');
    line.textContent = errorLine(error);
    panel.append(line);
  }

  const actions = document.createElement('div');
  actions.className = 'actions';
  const reload = document.createElement('button');
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => location.reload());
  const report = document.createElement('a');
  report.textContent = 'Report it on GitHub';
  report.href = 'https://github.com/ricschuster/crosstown/issues';
  report.target = '_blank';
  report.rel = 'noopener';
  actions.append(reload, report);
  panel.append(actions);
  stage.append(panel);
  reload.focus();
}
