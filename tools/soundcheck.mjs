// The sound, measured (docs/alpha.md, section C).
//
// Nothing here can say whether a sound is a good one. It says what a machine
// can: the game's own `GameAudio` is rendered offline in headless Chromium and
// the samples are read. It fails on a NaN, a clipped sample, a drive too quiet
// or too loud, an engine whose note is not at its revs, sound coming through a
// mute, a pause or a level at nothing, or a one-shot that never lets go.
//
// Usage:
//   npm run soundcheck                    # the checks
//   npm run soundcheck -- --out <dir>     # and the demo as a file to listen to,
//                                         # MP3 with ffmpeg on the path, else WAV
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const outAt = process.argv.indexOf('--out');
const out = outAt === -1 ? null : process.argv[outAt + 1];
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${server.httpServer.address().port}`;
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
page.on('pageerror', (err) => console.error(`  page error: ${err.message}`));
await page.route('**/soundcheck', (route) => route.fulfill({ contentType: 'text/html', body: '<title>sound</title>' }));
await page.goto(`${base}/soundcheck`);

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
};
const db = (v) => (v > 0 ? `${(20 * Math.log10(v)).toFixed(1)} dB` : 'silence');
const inPage = (fn, arg) =>
  page.evaluate(`import('/tools/soundpage.js').then((s) => (${fn})(s, ${JSON.stringify(arg) ?? 'undefined'}))`);
const save = (name, base64) => {
  if (!out) return;
  mkdirSync(out, { recursive: true });
  const wav = join(out, `${name}.wav`);
  writeFileSync(wav, Buffer.from(base64, 'base64'));
  const mp3 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-b:a', '160k', join(out, `${name}.mp3`)]);
  if (mp3.status === 0) rmSync(wav);
  console.log(`     wrote ${join(out, name)}.${mp3.status === 0 ? 'mp3' : 'wav'}`);
};

try {
  const demo = await inPage(async (s, keep) => {
    const x = await s.render(s.DEMO_SECONDS, s.demo());
    let from = 0;
    const parts = s.DEMO.map(([label, seconds]) => {
      const part = { label, from, ...s.stats(x, from, from + seconds) };
      from += seconds;
      return part;
    });
    return { parts, all: s.stats(x), file: keep ? s.wav(x) : '' };
  }, !!out);
  for (const p of demo.parts) {
    const clock = `${Math.floor(p.from / 60)}:${String(Math.floor(p.from % 60)).padStart(2, '0')}`;
    console.log(`     ${clock}  ${p.label.padEnd(52)} peak ${db(p.peak).padStart(8)}  rms ${db(p.rms).padStart(8)}`);
  }
  check('no NaN', demo.all.bad === 0);
  check('nothing clips', demo.all.peak < 0.99, db(demo.all.peak));
  check('every part can be heard', demo.parts.every((p) => p.peak > 0.02));
  check('the whole is between -30 and -12 dB rms', demo.all.rms > 0.0316 && demo.all.rms < 0.25, db(demo.all.rms));
  save('effects-demo', demo.file);

  const shots = await inPage((s) => s.shots());
  console.log(`     ${Object.entries(shots).map(([n, x]) => `${n} ${(20 * Math.log10(x.peak)).toFixed(0)}`).join(', ')}  (peak dB)`);
  const mute = Object.entries(shots).filter(([, x]) => !(x.peak > 0.03)).map(([n]) => n);
  check('every one-shot sounds by itself', mute.length === 0, mute.join(', '));

  for (const [car, pace] of [['kestrel', 0.1], ['kestrel', 0.35], ['kestrel', 0.95], ['ridgeback', 0.5], ['nightfall', 0.7], ['kite', 0.25]]) {
    const p = await inPage((s, [id, at]) => s.pitch(id, at), [car, pace]);
    check(`${car} at ${pace}: gear ${p.gear}, ${p.rpm} rpm`, Math.abs(p.got / p.want - 1) < 0.03, `firing at ${p.got.toFixed(0)} Hz, wanted ${p.want.toFixed(0)}`);
  }

  const tunnel = await inPage(async (s) => {
    const drive = (tunnel) => s.render(3, () => s.still({ pace: 0.7, speed: 0.7, throttle: 1, tunnel }));
    return s.stats(await drive(true), 1.5).rms / s.stats(await drive(false), 1.5).rms;
  });
  check('a tunnel is louder than the open road, and not by much', tunnel > 1.05 && tunnel < 1.8, db(tunnel));

  for (const [name, how] of Object.entries({
    paused: `(a) => a.hush(true)`,
    muted: `(a) => { if (!a.muted) a.toggleMute(); }`,
    'turned to nothing': `(a) => a.setLevels({ master: 0, effects: 1, music: 1 })`,
    'at the title, with music off': null,
  })) {
    const quiet = await inPage(async (s, how) => {
      const act = how ? eval(how) : (a) => a.setLevels({ master: 1, effects: 1, music: 0 });
      const loud = (t) => {
        const heard = { ...s.demo()(38 + (t % 5)), sources: [{ key: s, kind: 'siren', distance: 10, pan: 0, behind: 0, doppler: 1, pace: 0.4 }] };
        return how || t < 1 ? heard : { ...s.still(), driving: false };
      };
      const x = await s.render(4, loud, { each: (a, t) => t >= 1 && act(a) });
      return { before: s.stats(x, 0.3, 1).rms, after: s.stats(x, 2.8, 4).peak };
    }, how);
    check(`silent when ${name}`, quiet.before > 0.02 && quiet.after < 1e-4, `${db(quiet.before)} before, ${db(quiet.after)} after`);
  }

  const long = await inPage(async (s) => {
    const x = await s.render(120, (t) => {
      const heard = s.demo()(t % s.DEMO_SECONDS);
      if (t > 116) return s.still();
      return { ...heard, shots: Math.round(t * 60) % 6 === 0 ? [{ name: ['wreck', 'crash', 'glass'][Math.round(t * 10) % 3], level: 1 }] : [] };
    });
    return { ...s.stats(x), sounding: x.sounding, most: x.most };
  });
  check('two minutes of ten crashes a second let every voice go', long.most > 5 && long.sounding === 0 && long.bad === 0 && long.peak < 0.99, `${long.most} at once, ${long.sounding} left, peak ${db(long.peak)}`);
} finally {
  await browser.close();
  await server.close();
}
console.log(failed ? `\n${failed} failed` : '\nall good');
process.exitCode = failed ? 1 : 0;
