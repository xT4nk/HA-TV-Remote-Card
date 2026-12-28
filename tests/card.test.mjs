// node --test tests/ — the card in a tiny fake DOM: no browser, no TV, no dependencies.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { install } from './helpers/dom.mjs';

install();
await import('../glass-tv-remote-card.js');
const Card = customElements.get('glass-tv-remote-card');
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** A card on the page, with the service calls it makes. */
function mount(config, state = 'on', attributes = {}) {
  const c = document.createElement('glass-tv-remote-card'), calls = [];
  c.setConfig(config);
  const id = config.media_player, hass = { states: id ? { [id]: { state, attributes } } : {}, callService: async (d, s, data) => { calls.push([`${d}.${s}`, data]); } };
  document.body.appendChild(c); c.hass = hass;
  return { c, calls, hass, $: q => c.shadowRoot.querySelector(q), $$: q => [...c.shadowRoot.querySelectorAll(q)],
    press: a => c.shadowRoot.querySelector(`[data-a=${a}]`).onclick(), set: (s, a = {}) => { hass.states[id] = { state: s, attributes: a }; c.hass = hass; } };
}
const SAMSUNG = { remote: 'remote.tv', media_player: 'media_player.tv' };

test('a configuration without `tv` is the Samsung of before', () => {
  const m = mount(SAMSUNG);
  for (const [a, k] of [['power', 'KEY_POWER'], ['vol_up', 'KEY_VOLUP'], ['ok', 'KEY_ENTER'], ['ch_list', 'KEY_CH_LIST'], ['num_7', 'KEY_7']]) {
    m.press(a); assert.deepEqual(m.calls.pop(), ['remote.send_command', { entity_id: 'remote.tv', command: k }]);
  }
  assert.equal(m.$$('[data-a]').filter(b => b.hidden).length, 0);
});

test('the YAML for LG and Roku of the 1.0 README still works', () => {
  let m = mount({ media_player: 'media_player.lg', send: { service: 'webostv.button', field: 'button', target: 'media_player.lg' }, keys: { power: null, vol_up: 'VOLUMEUP', num_0: '0' } });
  m.press('vol_up'); assert.deepEqual(m.calls.pop(), ['webostv.button', { entity_id: 'media_player.lg', button: 'VOLUMEUP' }]); assert.equal(m.$('[data-a=power]').hidden, true);
  m = mount({ remote: 'remote.roku', media_player: 'media_player.roku', numpad: false, keys: { ok: 'select', exit: null }, power_on: { key: 'power' } });
  m.press('ok'); assert.deepEqual(m.calls.pop(), ['remote.send_command', { entity_id: 'remote.roku', command: 'select' }]); assert.equal(m.$('.n123').hidden, true);
});

test('each brand sends its own keys the way its integration wants them', () => {
  const lg = mount({ tv: 'lg_webos', media_player: 'media_player.lg' });
  lg.press('vol_up'); assert.deepEqual(lg.calls.pop(), ['webostv.button', { entity_id: 'media_player.lg', button: 'VOLUMEUP' }]);
  lg.press('num_0'); assert.equal(lg.calls.pop()[1].button, '0');
  for (const [tv, a, k] of [['android_tv', 'ok', 'DPAD_CENTER'], ['android_tv', 'mute', 'VOLUME_MUTE'], ['roku', 'ok', 'select'], ['apple_tv', 'back', 'menu']]) {
    const m = mount({ ...SAMSUNG, tv }); m.press(a); assert.deepEqual(m.calls.pop(), ['remote.send_command', { entity_id: 'remote.tv', command: k }]);
  }
  const apple = mount({ ...SAMSUNG, tv: 'apple_tv' });                              // what it does not have is not shown
  assert.deepEqual(['mute', 'ch_up', 'ch_list', 'exit'].map(a => apple.$(`[data-a=${a}]`).hidden), [true, true, true, true]); assert.equal(apple.$('.n123').hidden, true);
  assert.deepEqual(apple.$$('.rock').map(r => r.hidden), [false, true]); assert.equal(apple.$('.rocker').hidden, false); assert.equal(apple.$('.pair').hidden, true);
});

test('power through the media player: off when on, on when off, no button without a media player', () => {
  const m = mount({ tv: 'lg_webos', media_player: 'media_player.lg' }, 'playing');
  m.press('power'); assert.deepEqual(m.calls.pop(), ['media_player.turn_off', { entity_id: 'media_player.lg' }]);
  m.set('off'); m.press('power'); assert.deepEqual(m.calls.pop(), ['media_player.turn_on', { entity_id: 'media_player.lg' }]);
  assert.equal(mount({ tv: 'apple_tv', remote: 'remote.atv' }).$('[data-a=power]').hidden, true);
});

test('`keys` still wins over the brand, and a key can be a service', () => {
  const m = mount({ ...SAMSUNG, tv: 'android_tv', keys: { ok: 'ENTER', exit: 'ESCAPE', power: { service: 'script.tv', data: { x: 1 } } } });
  m.press('ok'); assert.equal(m.calls.pop()[1].command, 'ENTER'); m.press('exit'); assert.equal(m.calls.pop()[1].command, 'ESCAPE');
  m.press('power'); assert.deepEqual(m.calls.pop(), ['script.tv', { x: 1 }]);
});

test('mistakes in the configuration say what is wrong', () => {
  const bad = (c, re) => assert.throws(() => document.createElement('glass-tv-remote-card').setConfig(c), re);
  bad({}, /`remote`/); bad({ tv: 'lg_webos', remote: 'remote.x' }, /`media_player`/); bad({ ...SAMSUNG, tv: 'sony' }, /must be one of samsung, lg_webos/); bad({ ...SAMSUNG, tv: 'toString' }, /must be one of/);
  bad({ ...SAMSUNG, keys: { ok: {} } }, /keys\.ok/); bad({ ...SAMSUNG, shortcuts: 'x' }, /must be a list/);
});

test('an app opens the way each brand does it', async () => {
  const want = { samsung: ['rest_command.samsung_tv_launch_app', { app: 'X' }], lg_webos: ['media_player.select_source', { entity_id: 'media_player.tv', source: 'X' }],
    android_tv: ['remote.turn_on', { entity_id: 'remote.tv', activity: 'X' }], roku: ['media_player.play_media', { entity_id: 'media_player.tv', media_content_type: 'app', media_content_id: 'X' }],
    apple_tv: ['media_player.select_source', { entity_id: 'media_player.tv', source: 'X' }] };
  for (const [tv, call] of Object.entries(want)) { const m = mount({ ...SAMSUNG, tv, shortcuts: [{ name: 'A', app: 'X' }] }); m.$('.app').onclick(); await flush(); assert.deepEqual(m.calls, [call], tv); }
  const m = mount({ ...SAMSUNG, app_service: 'rest_command.mine', shortcuts: [{ name: 'A', app: 'X' }] }); m.$('.app').onclick(); await flush(); assert.deepEqual(m.calls, [['rest_command.mine', { app: 'X' }]]);
});

test('a shortcut wakes the TV first, the way each brand does it, and only once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const wake = { samsung: ['remote.send_command', { entity_id: 'remote.tv', command: 'KEY_POWER' }], roku: ['remote.send_command', { entity_id: 'remote.tv', command: 'poweron' }],
    android_tv: ['remote.turn_on', { entity_id: 'remote.tv' }], lg_webos: ['media_player.turn_on', { entity_id: 'media_player.tv' }], apple_tv: ['media_player.turn_on', { entity_id: 'media_player.tv' }] };
  for (const [tv, call] of Object.entries(wake)) {
    const m = mount({ ...SAMSUNG, tv, shortcuts: [{ name: 'A', source: 'Netflix' }, { name: 'B', source: 'B' }] }, 'off'); const [a, b] = m.$$('.app');
    a.onclick(); b.onclick(); await flush(); assert.deepEqual(m.calls, [call], tv); assert.equal(a.querySelector('.as').textContent, 'waking…');
    m.set('on'); t.mock.timers.tick(400); await flush(); t.mock.timers.tick(2500); await flush();
    assert.deepEqual(m.calls.slice(1).map(c => c[1].source), ['Netflix', 'B'], tv);
  }
  const m = mount({ ...SAMSUNG, shortcuts: [{ name: 'A', source: 'X' }] }, 'unavailable'); m.$('.app').onclick(); await flush();      // it may be on: the power key is a toggle
  assert.deepEqual(m.calls, []); assert.equal(m.$('.as').textContent, 'unavailable');
});

test('held down: volume and arrows repeat until released, the others do not', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const m = mount(SAMSUNG), b = m.$('[data-a=vol_up]'), fire = (el, type) => el.dispatchEvent({ type, button: 0, preventDefault() {} });
  fire(b, 'pointerdown'); t.mock.timers.tick(449); assert.equal(m.calls.length, 0); t.mock.timers.tick(1); assert.equal(m.calls.length, 1);
  t.mock.timers.tick(180 * 3); assert.equal(m.calls.length, 4); fire(b, 'pointerup'); b.onclick(); t.mock.timers.tick(5000); assert.equal(m.calls.length, 4);       // the click of the release does not count
  fire(b, 'pointerdown'); fire(b, 'pointerup'); b.onclick(); assert.equal(m.calls.length, 5);                                                              // a normal tap
  fire(b, 'pointerdown'); t.mock.timers.tick(450); fire(b, 'pointercancel'); t.mock.timers.tick(5000); assert.equal(m.calls.length, 6);                       // taken by the system, no click
  fire(b, 'pointerdown'); fire(b, 'pointerup'); b.onclick(); assert.equal(m.calls.length, 7);
  const p = m.$('[data-a=power]'); fire(p, 'pointerdown'); t.mock.timers.tick(5000); assert.equal(m.calls.length, 7);
});

test('the shortcut of what is on is marked', () => {
  const m = mount({ ...SAMSUNG, tv: 'lg_webos', shortcuts: [{ name: 'N', source: 'Netflix' }, { name: 'Y', app: 'YouTube' }, { name: 'H', key: 'home' }] }, 'on', { source: 'netflix' });
  const on = () => m.$$('.app').map(b => b.classList.contains('act'));
  assert.deepEqual(on(), [true, false, false]); m.set('playing', { app_name: 'YouTube' }); assert.deepEqual(on(), [false, true, false]); m.set('off', { source: 'Netflix' }); assert.deepEqual(on(), [false, false, false]);
});

test('`app_entity` marks the shortcut when the media player does not tell what is on', () => {
  const m = mount({ ...SAMSUNG, app_entity: 'sensor.app', shortcuts: [{ name: 'Netflix', app: '111' }, { name: 'Prime Video', app: '222' }, { name: 'Home', key: 'home' }] });
  const on = () => m.$$('.app').map(b => b.classList.contains('act')), say = state => { m.hass.states['sensor.app'] = { state }; m.c.hass = m.hass; };
  assert.deepEqual(on(), [false, false, false]);                                    // the sensor is not there yet
  say('netflix'); assert.deepEqual(on(), [true, false, false]); assert.equal(m.$('.app').getAttribute('aria-current'), 'true');
  say('222'); assert.deepEqual(on(), [false, true, false]);
  for (const s of ['none', 'unknown', 'unavailable', '']) { say(s); assert.deepEqual(on(), [false, false, false], s); }
  say('Netflix'); m.set('off'); assert.deepEqual(on(), [false, false, false]);      // the sensor may be a few seconds late
  const n = mount({ ...SAMSUNG, shortcuts: [{ name: 'Netflix', app: '111' }] }, 'on', { app_name: 'Netflix' });
  assert.equal(n.$('.app').classList.contains('act'), false);                       // without it, names are not guessed
});

test('visual editor: every brand and field, and it steps aside for what it cannot keep', () => {
  const f = Card.getConfigForm(), [tv, grid, app, name, sc] = f.schema;
  assert.deepEqual(tv.selector.select.options.map(o => o.value), ['samsung', 'lg_webos', 'android_tv', 'roku', 'apple_tv']); assert.deepEqual(grid.schema.map(x => x.name), ['media_player', 'remote']);
  assert.equal(app.name, 'app_entity'); for (const x of [tv, ...grid.schema, app, name, sc]) assert.ok(f.computeLabel(x), x.name);
  f.assertConfig({ ...SAMSUNG }); f.assertConfig({ ...SAMSUNG, keys: { ok: 'X' }, shortcuts: [{ name: 'N', brand: 'netflix', app: '1' }] });
  for (const s of [{ name: 'x', service: 'a.b' }, { name: 'x', brand: { d: 'M0' } }, null]) assert.throws(() => f.assertConfig({ shortcuts: [s] }), /code editor/);
});

test('a new card starts with a TV of the home when there is one', () => {
  const e = (entity_id, platform, device_id, hidden) => [entity_id, { entity_id, platform, device_id, hidden }], stub = (...l) => Card.getStubConfig({ entities: Object.fromEntries(l) });
  assert.deepEqual(stub(e('media_player.a', 'roku', '1'), e('remote.b', 'roku', '2'), e('remote.a', 'roku', '1')), { tv: 'roku', media_player: 'media_player.a', remote: 'remote.a' });
  assert.deepEqual(stub(e('media_player.tv', 'samsungtv', '1'), e('remote.tv', 'samsungtv', '1', true)), { tv: 'samsung', media_player: 'media_player.tv', remote: 'remote.tv' });
  assert.deepEqual(stub(e('media_player.lg', 'webostv', '1')), { tv: 'lg_webos', media_player: 'media_player.lg' });
  for (const c of [stub(), stub(e('media_player.a', 'cast', '1')), stub(e('media_player.a', 'samsungtv', '1', true)), Card.getStubConfig()]) assert.equal(c.tv, 'samsung');
  for (const c of [stub(), stub(e('media_player.lg', 'webostv', '1'))]) document.createElement('glass-tv-remote-card').setConfig(c);
});

test('embedded in another card: no header, no background', () => {
  const m = mount({ ...SAMSUNG, embedded: true }); assert.equal(m.$('.tc-h').hidden, true); assert.ok(m.$('.tc').classList.contains('embedded'));
});

test('release: the version is the same in the card and in the changelog', () => {
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.equal(read('glass-tv-remote-card.js').match(/const VERSION = '([^']+)'/)[1], read('CHANGELOG.md').match(/^## (\S+)/m)[1]);
});
