import { beforeEach, describe, expect, it } from 'vitest';
import { changeSettings, decodeSettings, DEFAULT_SETTINGS, forgetSettings, getSettings, onSettings } from './settings';

beforeEach(forgetSettings);

describe('the settings', () => {
  it('takes the default for anything missing, broken or out of range', () => {
    expect(decodeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(decodeSettings('{')).toEqual(DEFAULT_SETTINGS);
    expect(decodeSettings('null')).toEqual(DEFAULT_SETTINGS);
    expect(decodeSettings('{"master":0,"effects":7,"quality":"ultra"}')).toEqual({ ...DEFAULT_SETTINGS, master: 0 });
  });

  it('keeps a change where the next visit finds it', () => {
    changeSettings({ quality: 'low', music: 0.2 });
    forgetSettings();
    expect(getSettings()).toEqual({ ...DEFAULT_SETTINGS, quality: 'low', music: 0.2 });
  });

  it('tells a listener now and on every change, until it stops', () => {
    const heard: number[] = [];
    const stop = onSettings((s) => heard.push(s.master));
    changeSettings({ master: 0.5 });
    stop();
    changeSettings({ master: 0.1 });
    expect(heard).toEqual([DEFAULT_SETTINGS.master, 0.5]);
  });
});
