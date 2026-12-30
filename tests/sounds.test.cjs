'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appDir = path.resolve(__dirname, '../vklyuchenie');
const htmlPath = process.env.UKK_SOUNDS_TEST_HTML || path.join(appDir, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const bootstrap = "if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();";
assert.ok(script.includes(bootstrap), 'Locate the application bootstrap explicitly');

// Exercise the real load, transition, cock and sample functions. The fake audio
// device records playback and gain changes without needing a browser or speakers.
function audioHarness({ car = '1741', samples = ['air', 'zatorm', 'ottorm'] } = {}) {
  const started = [], synth = [], requested = [];
  const audio = {
    currentTime: 1,
    createBufferSource() {
      return {
        playbackRate: { value: 1 }, connect() {},
        start(...args) { started.push({ name: this.buffer.name, source: this, args }); },
        stop(time) { this.stoppedAt = time; },
      };
    },
    createGain() {
      return {
        connect() {},
        gain: { value: 1, setValueAtTime() {}, setTargetAtTime() {} },
      };
    },
    decodeAudioData(data, resolve) { resolve(data); },
  };
  const context = {
    console, synth, window: {},
    document: { querySelectorAll: () => [], querySelector: () => null },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async url => {
      requested.push(url);
      return { ok: true, arrayBuffer: async () => ({ name: path.basename(url, '.mp3') }) };
    },
  };
  const expose = `
    tone = (...args) => synth.push(['tone', ...args]);
    hiss = (...args) => synth.push(['hiss', ...args]);
    globalThis.app = {
      AU, loadSamples, snd, apply, trans,
      get state() { return S; },
      set car(value) { CAR = value; S = fresh(); },
      set previous(value) { P = value; },
    };
  `;
  vm.runInNewContext(script.replace(bootstrap, expose), context, { filename: htmlPath, timeout: 1000 });
  const app = context.app;
  app.car = car;
  Object.assign(app.AU, { ctx: audio, g: {}, sg: {}, buf: Object.fromEntries(samples.map(name => [name, { name }])) });
  app.state.vd = 6;
  app.previous = { pw: true, air: false };
  return { app, audio, started, synth, requested };
}

test('both uploaded brake recordings are loaded from existing app files', async () => {
  const { app, requested } = audioHarness({ samples: [] });
  app.loadSamples();
  await new Promise(resolve => setImmediate(resolve));
  for (const name of ['zatorm', 'ottorm']) {
    assert.ok(requested.includes('snd/' + name + '.mp3'), name + ' requested');
    assert.equal(app.AU.buf[name]?.name, name, name + ' decoded');
  }
  for (const url of requested) assert.ok(fs.existsSync(path.join(appDir, url)), url);
});

for (const car of ['1741', '1742']) {
  test(car + ' plays distinct brake recordings while the end cock still uses air', () => {
    const { app, audio, started, synth } = audioHarness({ car });
    app.trans({ pw: true, air: true });
    audio.currentTime += 0.4;
    app.trans({ pw: true, air: false });
    app.state.c.cock = 'closed';
    app.apply('cock', 'open');
    assert.deepEqual(started.map(s => s.name), ['zatorm', 'ottorm', 'air']);
    assert.equal(synth.length, 0, 'successful recordings replace fallback synthesis');
  });
}

test('reversing the brake fades its previous recording without cutting off the end cock', () => {
  const { app, audio, started } = audioHarness();
  app.state.c.cock = 'closed';
  app.apply('cock', 'open');
  app.trans({ pw: true, air: true });
  audio.currentTime += 0.4;
  app.trans({ pw: true, air: false });
  assert.deepEqual(started.map(s => s.name), ['air', 'zatorm', 'ottorm']);
  assert.equal(started[0].source.stoppedAt, undefined);
  assert.ok(started[1].source.stoppedAt > audio.currentTime);
  assert.equal(started[2].source.stoppedAt, undefined);
  // An old ended event must not discard the current recording's handle.
  started[1].source.onended();
  audio.currentTime += 0.4;
  app.trans({ pw: true, air: true });
  assert.ok(started[2].source.stoppedAt > audio.currentTime);
});

test('missing brake recordings fall back to the existing air sample or synthesis', () => {
  const old = audioHarness({ samples: ['air'] });
  old.app.trans({ pw: true, air: true });
  assert.equal(old.started[0].name, 'air');
  assert.ok(old.synth.length > 0);
  old.audio.currentTime += 0.4;
  old.app.trans({ pw: true, air: false });
  assert.equal(old.started[1].name, 'air');

  const empty = audioHarness({ samples: [] });
  empty.app.trans({ pw: true, air: true });
  assert.ok(empty.synth.length > 0);
  empty.synth.length = 0;
  empty.app.trans({ pw: true, air: false });
  assert.ok(empty.synth.some(event => event[0] === 'hiss'));
  assert.equal(empty.started.length, 0);
});

test('brake recordings respect mute, pressure and power prerequisites', () => {
  for (const condition of ['muted', 'no pressure', 'no power']) {
    const { app, started, synth } = audioHarness();
    if (condition === 'muted') app.AU.on = false;
    if (condition === 'no pressure') app.state.vd = 0;
    app.trans({ pw: condition !== 'no power', air: true });
    assert.equal(started.length, 0, condition);
    assert.equal(synth.length, 0, condition);
  }
});
