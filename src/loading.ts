/**
 * The loading screen: the title in words and a bar that only moves when
 * something has finished.
 *
 * Its markup is in `index.html`, so it is there before any script is.
 */
export class Loading {
  private readonly panel: HTMLElement | null;
  private readonly words: HTMLElement | null;
  private readonly fill: HTMLElement | null;

  constructor(stage: HTMLElement) {
    this.panel = stage.querySelector('.loading');
    this.words = this.panel?.querySelector('[role=status]') ?? null;
    this.fill = this.panel?.querySelector('.fill') ?? null;
  }

  /** What is being done, and how much of the whole is behind it, from 0 to 1. */
  say(words: string, share: number): void {
    // Only on a change, or a screen reader hears it again with every packet.
    if (this.words && this.words.textContent !== words) this.words.textContent = words;
    if (this.fill) this.fill.style.transform = `scaleX(${Math.max(0.02, share)})`;
  }

  done(): void {
    this.panel?.remove();
  }
}

/**
 * Resolves once what is on the page now has been drawn.
 *
 * A hidden tab draws nothing and would wait for ever, so a timer stands in.
 */
export function painted(): Promise<void> {
  return new Promise((done) => {
    requestAnimationFrame(() => setTimeout(done));
    setTimeout(done, 250);
  });
}
