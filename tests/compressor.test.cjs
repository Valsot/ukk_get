'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const htmlPath = path.resolve(__dirname, '../vklyuchenie/index.html');
const script = fs.readFileSync(htmlPath, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const bootstrap = "if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();";
assert.ok(script.includes(bootstrap), 'Locate the application bootstrap explicitly');

const names = {
  '1741': ['comp_start', 'comp_loop', 'comp_stop'],
  '1742': ['comp1742_start', 'comp1742_loop', 'comp1742_stop'],
};

// Run the actual audio state machine. Only the Web Audio device and unrelated
// page rendering are replaced: start() and setCar() retain their real cleanup.
function harness(car = '1741', missing = []) {
  const started = [], timers = [], nodes = [];
  const param = (value = 0) => ({
    value, events: [],
    setTargetAtTime(value, at, tc) { this.events.push({ value, at, tc }); this.value = value; },
    setValueAtTime(value, at) { this.events.push({ value, at }); this.value = value; },
  });
  const node = fields => {
    const n = Object.assign({ connections: [], connect(to) { this.connections.push(to); } }, fields);
    nodes.push(n);
    return n;
  };
  const source = kind => node({
    kind, playbackRate: param(1), frequency: param(0), stopCalls: [],
    start(...args) {
      this.startedAt = audio.currentTime;
      this.args = args;
      started.push(this);
    },
    stop(at = audio.currentTime) { this.stopCalls.push(at); },
  });
  const audio = {
    currentTime: 100,
    createBufferSource: () => source('buffer'),
    createOscillator: () => source('oscillator'),
    createGain: () => node({ gain: param(1) }),
    createBiquadFilter: () => node({ frequency: param(0), Q: param(0) }),
  };
  const elements = new Map();
  const context = {
    console, window: {},
    document: {
      body: { dataset: {} },
      querySelectorAll: () => [],
      querySelector: selector => {
        if (!elements.has(selector)) elements.set(selector, { hidden: true, textContent: '', value: '' });
        return elements.get(selector);
      },
    },
    localStorage: { getItem: () => null, setItem() {} },
    history: { replaceState() {} }, location: { pathname: '/', search: '' },
    setTimeout(fn, ms) { timers.push({ fn, at: audio.currentTime + ms / 1000 }); return timers.length; },
  };
  const expose = `
    fillSel = () => {}; relabelCtrl = () => {}; buildCar = () => {};
    closeSheet = () => {}; syncSel = () => {}; begin = () => {}; render = () => {};
    globalThis.app = {
      AU, compressor, resetCompressor, stopCompressorAudio, setSound, loop, start, restartSec, setCar,
      configure(car) { CAR = car; SECTIONS = C42() ? SECTIONS_1742 : SECTIONS_1741; S = fresh(); },
      saveSection() { run.s0 = clone(S); },
      get state() { return S; },
    };
  `;
  vm.runInNewContext(script.replace(bootstrap, expose), context, { filename: htmlPath, timeout: 1000 });
  const app = context.app;
  app.configure(car);
  const buffers = Object.fromEntries(Object.values(names).flat().map(name => [name, { name, duration: 12 }]));
  Object.assign(app.AU, { ctx: audio, g: audio.createGain(), sg: audio.createGain(), buf: { ...buffers } });
  for (const name of missing) delete app.AU.buf[name];
  function advance(seconds) {
    audio.currentTime += seconds;
    for (const timer of timers) {
      if (!timer.done && timer.at <= audio.currentTime) { timer.done = true; timer.fn(); }
    }
  }
  return { app, audio, started, nodes, buffers, advance, run: on => app.compressor({ mkRun: on }) };
}

const gainOf = source => {
  let node = source;
  while (node && !node.gain) node = node.connections[0];
  return node?.gain;
};
const played = h => h.started.filter(s => s.buffer).map(s => s.buffer.name);
const last = h => h.started.at(-1);
const silenced = (source, now) => {
  assert.ok(source.stopCalls.some(at => at <= now + 0.3), 'source has a prompt stop scheduled');
  assert.ok(gainOf(source).events.some(e => e.value <= 0.0001), 'source fades instead of clicking off');
};
function running(h) {
  h.run(false);
  h.run(true);
  h.advance(10);
  h.run(true);
  return last(h);
}

for (const car of ['1741', '1742']) {
  test(car + ' uses its own start, steady loop and stop recordings', () => {
    const h = harness(car);
    h.run(false);
    h.run(true);
    assert.deepEqual(played(h), [names[car][0]], 'a real motor transition plays one start');
    assert.equal(last(h).playbackRate.value, 1, 'compressor timing and pitch stay reproducible');
    h.advance(0.05);
    h.run(true);
    assert.equal(h.started.length, 1, 'the steady loop waits for startup');
    h.advance(10);
    h.run(true);
    const loop = last(h);
    assert.equal(loop.buffer.name, names[car][1]);
    assert.equal(loop.loop, true);
    assert.ok(loop.loopEnd > loop.loopStart && loop.loopEnd <= loop.buffer.duration);
    assert.ok(gainOf(loop).value > 0);
    h.run(true);
    assert.equal(h.started.length, 2, 'steady updates do not duplicate sources');
    h.run(false);
    assert.deepEqual(played(h), names[car]);
    assert.equal(last(h).playbackRate.value, 1);
    assert.ok(gainOf(loop).events.some(e => e.value === 0), 'stopping the motor fades its loop');
  });

  test(car + ' interrupts startup on a quick stop and interrupts the stop on restart', () => {
    const h = harness(car);
    h.run(true);
    const first = last(h);
    h.advance(0.1);
    h.run(false);
    const stop = last(h);
    assert.equal(stop.buffer.name, names[car][2], 'a short press still gets a shutdown');
    silenced(first, h.audio.currentTime);
    h.advance(0.1);
    h.run(true);
    const restart = last(h);
    assert.equal(restart.buffer.name, names[car][0]);
    silenced(stop, h.audio.currentTime);
    // A scheduled ended callback from an old phase must not forget the current one.
    first.onended();
    stop.onended();
    h.app.setSound(false);
    silenced(restart, h.audio.currentTime);
  });

  test(car + ' mute stops startup, running loop and shutdown promptly', () => {
    for (const phase of ['start', 'loop', 'stop']) {
      const h = harness(car);
      h.run(true);
      if (phase !== 'start') { h.advance(10); h.run(true); }
      if (phase === 'stop') h.run(false);
      const active = last(h);
      h.app.setSound(false);
      silenced(active, h.audio.currentTime);
      const count = h.started.length;
      h.advance(10);
      h.run(true);
      h.run(false);
      assert.equal(h.started.length, count, phase + ': muted transitions create no new sources');
    }
  });

  test(car + ' unmute joins the current motor state without replaying old transitions', () => {
    for (const motorOn of [false, true]) {
      const h = harness(car);
      running(h);
      h.app.setSound(false);
      h.advance(5);
      h.run(motorOn);
      const before = h.started.length;
      h.app.setSound(true);
      h.run(motorOn);
      assert.deepEqual(h.started.slice(before).map(s => s.buffer?.name),
        motorOn ? [names[car][1]] : [], 'resume steady sound only when the motor still runs');
    }
  });

  test(car + ' history rewinding simulation time does not delay the audio loop or next start', () => {
    const h = harness(car);
    h.app.state.t = 900000;
    h.run(true);
    h.app.state.t = 0;
    h.advance(10);
    h.run(true);
    assert.equal(last(h).buffer.name, names[car][1], 'audio transition uses its monotonic clock');
    h.run(false);
    h.app.state.t = 0;
    h.advance(0.1);
    h.run(true);
    assert.equal(last(h).buffer.name, names[car][0]);
  });

  test(car + ' falls back while its profile is incomplete and joins the recording after load', () => {
    const h = harness(car, [names[car][2]]);
    h.run(true);
    const fallback = last(h);
    assert.equal(fallback.kind, 'oscillator');
    assert.equal(played(h).length, 0, 'does not use a partial or another car\'s profile');
    h.advance(10);
    Object.assign(h.app.AU.buf, h.buffers);
    h.run(true);
    assert.deepEqual(played(h), [names[car][1]], 'loading does not replay a motor start');
    h.advance(0.3);
    silenced(fallback, h.audio.currentTime);
    h.run(false);
    assert.equal(last(h).buffer.name, names[car][2]);
  });
}

test('switching cars discards the old loop and uses the selected car immediately', () => {
  const h = harness('1741');
  const oldLoop = running(h);
  h.app.state.t = 800000;
  h.app.setCar('1742');
  silenced(oldLoop, h.audio.currentTime);
  const before = h.started.length;
  h.run(true);
  h.advance(10);
  h.run(true);
  assert.deepEqual(played(h).slice(before), ['comp1742_start', 'comp1742_loop']);
  assert.notEqual(last(h), oldLoop);
});

test('starting a section clears an earlier compressor before simulation time resets', () => {
  const h = harness('1741');
  const oldLoop = running(h);
  h.app.state.t = 800000;
  h.app.start(0, true);
  silenced(oldLoop, h.audio.currentTime);
  assert.equal(h.app.state.t, 0);
  const before = h.started.length;
  h.run(true);
  assert.deepEqual(played(h).slice(before), ['comp_start'], 'the new section can start without waiting for old timestamps');
});

test('restarting a saved section silences a shutdown tail even when the motor stays off', () => {
  const h = harness('1741');
  h.app.saveSection();
  running(h);
  h.run(false);
  const shutdown = last(h);
  assert.equal(shutdown.buffer.name, 'comp_stop');
  const before = h.started.length;
  h.app.restartSec();
  silenced(shutdown, h.audio.currentTime);
  h.run(false);
  assert.equal(h.started.length, before, 'restoring an idle state creates no replacement sound');
});

test('a loop name change replaces its AudioBufferSource instead of keeping the old sound', () => {
  const h = harness();
  h.app.loop('comp', 'comp_loop', 0.5);
  const first = last(h);
  h.app.loop('comp', 'comp1742_loop', 0.5);
  silenced(first, h.audio.currentTime);
  assert.equal(last(h).buffer.name, 'comp1742_loop');
  assert.notEqual(last(h), first);
});

test('the close microphone recording for 1742 has a lower playback gain in every phase', () => {
  const phases = {};
  for (const car of ['1741', '1742']) {
    const h = harness(car);
    h.run(true);
    const startGain = gainOf(last(h)).value;
    h.advance(10);
    h.run(true);
    const loopGain = gainOf(last(h)).value;
    h.run(false);
    phases[car] = [startGain, loopGain, gainOf(last(h)).value];
  }
  for (let i = 0; i < 3; i++) {
    assert.ok(phases['1742'][i] > 0 && phases['1742'][i] < phases['1741'][i],
      ['start', 'loop', 'stop'][i] + ' is attenuated without muting');
  }
});
