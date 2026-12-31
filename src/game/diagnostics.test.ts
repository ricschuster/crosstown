import { describe, expect, it } from 'vitest';
import { diagnosticText } from './diagnostics';
import { errorLine, failureWords } from '../failure';

describe('a bug report', () => {
  it('names the build, the machine and the place', () => {
    const text = diagnosticText({
      browser: 'TestBrowser 1',
      graphics: 'Test GPU',
      size: '1280x800',
      quality: 'auto',
      saves: true,
      game: { car: 'Kestrel', x: 10.4, z: -3.2, hour: 13.25, rep: 900, beaten: 1, doing: 'police clear' },
    });
    expect(text).toMatch(/^Crosstown \d+\.\d+\.\d+(-[a-z]+\.\d+)? \(.+\)/);
    expect(text).toContain('Test GPU');
    expect(text).toContain('Kestrel at 10, -3');
    // Nothing here may look like an address of any kind.
    expect(text).not.toMatch(/@|https?:/);
  });

  it('says a failure in words', () => {
    expect(failureWords('no-webgl').text).toContain('WebGL 2');
    expect(errorLine(new TypeError('nope'))).toBe('TypeError: nope');
    expect(errorLine('plain')).toBe('plain');
  });
});
