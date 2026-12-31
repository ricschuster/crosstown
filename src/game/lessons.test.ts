import { describe, expect, it } from 'vitest';
import { Lessons, LESSONS, type LessonSnapshot } from './lessons';
import { LESSON_PATIENCE } from './constants';
import { kestrelBay } from './city/index';
import { CityWorld } from './cityworld';
import { decodeProgress, freshProgress, hasProgress, loadProgress } from './progress';

// Built outside the tests: generating the bay can outlast a test's own clock.
const city = kestrelBay();

const idle: LessonSnapshot = {
  speedFrac: 0,
  steering: false,
  boosting: false,
  guided: false,
  lineBehind: false,
  atStart: false,
  racing: false,
  busy: false,
};
const run = (lessons: Lessons, now: Partial<LessonSnapshot>, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.1) lessons.update(0.1, { ...idle, ...now });
};
const started = () => {
  const lessons = new Lessons();
  lessons.on = true;
  run(lessons, {}, 2);
  return lessons;
};

describe('the first minutes', () => {
  it('teaches driving, nitrous, the map and an event, each once it is wanted', () => {
    const lessons = started();
    expect(lessons.current).toBe('drive');
    run(lessons, { speedFrac: 0.5, steering: true }, 3);
    // The nitrous waits for the car to be moving.
    run(lessons, {}, 3);
    expect(lessons.current).toBeNull();
    run(lessons, { speedFrac: 0.5 }, 0.2);
    expect(lessons.current).toBe('nitro');
    run(lessons, { speedFrac: 0.6, boosting: true }, 1);
    run(lessons, {}, 2);
    expect(lessons.current).toBe('map');
    lessons.map(true);
    expect(lessons.done.has('map')).toBe(false);
    lessons.map(false);
    run(lessons, {}, 2);
    expect(lessons.text()).toContain('RACES');
    run(lessons, { guided: true, lineBehind: true }, 0.2);
    expect(lessons.text()).toContain('Turn round');
    run(lessons, { guided: true }, 0.2);
    expect(lessons.text()).toContain('Follow the line');
    run(lessons, { guided: true, atStart: true }, 0.2);
    expect(lessons.text()).toContain('ENTER');
    run(lessons, { racing: true }, 0.2);
    run(lessons, {}, 5);
    expect(lessons.text()).toBeNull();
    expect(lessons.done.size).toBe(LESSONS.length);
  });

  it('gets out of the way of a chase, and off the screen in the end', () => {
    const lessons = started();
    run(lessons, { busy: true }, 1);
    expect(lessons.current).toBeNull();
    run(lessons, {}, LESSON_PATIENCE + 1);
    expect(lessons.done.has('drive')).toBe(true);
  });

  it('does not run out behind a menu, where nobody can read it', () => {
    const lessons = started();
    lessons.covered = true;
    run(lessons, {}, LESSON_PATIENCE * 2);
    expect(lessons.current).toBe('drive');
    lessons.covered = false;
    run(lessons, {}, LESSON_PATIENCE);
    expect(lessons.done.has('drive')).toBe(true);
  });

  it('can be skipped, all of it', () => {
    const lessons = started();
    lessons.skip();
    run(lessons, { speedFrac: 0.5 }, 10);
    expect(lessons.current).toBeNull();
  });

  it('says nothing unless the front door turned it on', () => {
    const lessons = new Lessons();
    run(lessons, { speedFrac: 0.5, steering: true }, 10);
    expect(lessons.current).toBeNull();
    expect(lessons.done.size).toBe(0);
  });

  it('is saved, so a second visit carries on instead of starting over', () => {
    const world = new CityWorld(city, { traffic: false, police: false });
    world.lessons.load(['drive', 'nitro']);
    world.save();
    const next = new CityWorld(city, { traffic: false, police: false });
    expect([...next.lessons.done]).toEqual(['drive', 'nitro']);
    expect(hasProgress(loadProgress())).toBe(true);
  });

  it('is not given to a player from before there were lessons', () => {
    expect(decodeProgress('{"beaten":2,"rep":900}').lessons).toEqual([...LESSONS]);
    expect(hasProgress(freshProgress())).toBe(false);
  });
});
