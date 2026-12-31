import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Menu, type MenuHost } from './menu';
import { hasFrontDoor, menuAction } from './frontdoor';
import { forgetSettings, getSettings } from './settings';

const host = (started = false): MenuHost => ({
  started,
  play: vi.fn(),
  resetSave: vi.fn(),
  openIssues: vi.fn(),
  copyReport: vi.fn(),
});
const at = (menu: Menu) => menu.rows()[menu.cursor]?.id;
const go = (menu: Menu, id: string) => {
  for (let i = 0; at(menu) !== id && i < 10; i++) menu.act('down');
  expect(at(menu)).toBe(id);
};

beforeEach(forgetSettings);

describe('the menus', () => {
  it('starts on Play, or Continue for somebody who has been here', () => {
    const menu = new Menu(host());
    menu.show('title');
    expect(menu.rows()[0].label).toBe('Play');
    const back = new Menu(host(true));
    back.show('title');
    expect(back.rows()[0].label).toBe('Continue');
  });

  it('goes into a screen and comes back to the row it left', () => {
    const menu = new Menu(host());
    menu.show('pause');
    go(menu, 'controls');
    menu.act('select');
    expect(menu.screen).toBe('controls');
    menu.act('back');
    expect(menu.screen).toBe('pause');
    expect(at(menu)).toBe('controls');
  });

  it('resumes on back from pause, and stays put on back at the title', () => {
    const h = host();
    const menu = new Menu(h);
    menu.show('title');
    menu.act('back');
    expect(menu.screen).toBe('title');
    expect(h.play).not.toHaveBeenCalled();
    menu.show('pause');
    menu.act('back');
    expect(h.play).toHaveBeenCalledOnce();
  });

  it('turns a level down to silence and no further, and the quality round', () => {
    const menu = new Menu(host());
    menu.show('settings');
    go(menu, 'master');
    for (let i = 0; i < 12; i++) menu.act('left');
    expect(getSettings().master).toBe(0);
    expect(menu.rows()[menu.cursor].value).toBe('off');
    go(menu, 'quality');
    menu.act('left');
    expect(getSettings().quality).toBe('high');
    menu.act('select');
    expect(getSettings().quality).toBe('auto');
  });

  it('asks a new game how hard, with a double press giving Normal', () => {
    const h = host();
    const menu = new Menu(h);
    menu.show('title');
    menu.act('select');
    expect(menu.screen).toBe('newgame');
    expect(at(menu)).toBe('normal');
    expect(h.play).not.toHaveBeenCalled();
    menu.act('up');
    menu.act('select');
    expect(getSettings().difficulty).toBe('relaxed');
    expect(h.play).toHaveBeenCalledOnce();
  });

  it('does not ask somebody who has been here, and lets them change it any time', () => {
    const h = host(true);
    const menu = new Menu(h);
    menu.show('title');
    menu.act('select');
    expect(h.play).toHaveBeenCalledOnce();
    menu.show('settings');
    expect(at(menu)).toBe('difficulty');
    menu.act('right');
    expect(getSettings().difficulty).toBe('hard');
    expect(menu.rows()[0].value).toBe('hard');
  });

  it('asks before deleting a save, and a double press keeps it', () => {
    const h = host();
    const menu = new Menu(h);
    menu.show('settings');
    go(menu, 'reset');
    menu.act('select');
    menu.act('select');
    expect(menu.screen).toBe('settings');
    expect(h.resetSave).not.toHaveBeenCalled();
    menu.act('select');
    menu.act('down');
    menu.act('select');
    expect(h.resetSave).toHaveBeenCalledOnce();
  });
});

describe('the front door', () => {
  it('is only on the bare address: a query string is a tool asking for the city', () => {
    expect(hasFrontDoor(new URLSearchParams(''))).toBe(true);
    expect(hasFrontDoor(new URLSearchParams('utm_source=chat'))).toBe(true);
    for (const query of ['renderer=city', 'view=street', 'look=none', 'look=', 'debug']) {
      expect(hasFrontDoor(new URLSearchParams(query))).toBe(false);
    }
  });

  it('reads the keys a player would try', () => {
    expect(menuAction('W')).toBe('up');
    expect(menuAction('Tab')).toBe('down');
    expect(menuAction('Tab', true)).toBe('up');
    expect(menuAction(' ')).toBe('select');
    expect(menuAction('Escape')).toBe('back');
    expect(menuAction('x')).toBeNull();
  });
});
