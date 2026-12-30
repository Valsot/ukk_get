'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// An alternate HTML file lets the same regressions be checked against an older
// revision without changing the working tree.
const htmlPath = process.env.UKK_CABIN_TEST_HTML ||
  path.join(__dirname, '..', 'vklyuchenie', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const inlineScript = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(inlineScript, 'The simulator must contain its application script');
const bootstrap =
  "if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();";
assert.ok(inlineScript[1].includes(bootstrap), 'Locate the application bootstrap explicitly');

// This small DOM/event fixture is sufficient for the real photo-button builder
// and its delegated handlers. It deliberately does not emulate browser layout.
function makeDocument() {
  const nodes = [];
  function element(tag = 'div') {
    const listeners = new Map();
    const node = {
      tagName: tag.toUpperCase(), id: '', className: '', dataset: {}, children: [],
      parentNode: null, textContent: '', hidden: false,
      style: { setProperty() {} },
      addEventListener(type, fn) {
        listeners.set(type, (listeners.get(type) || []).concat(fn));
      },
      listeners,
      appendChild(child) {
        child.remove();
        child.parentNode = node;
        node.children.push(child);
        return child;
      },
      remove() {
        if (node.parentNode) {
          node.parentNode.children = node.parentNode.children.filter((child) => child !== node);
          node.parentNode = null;
        }
      },
      setAttribute(name, value) {
        if (name === 'class') node.className = String(value);
        else node[name] = String(value);
      },
      getAttribute(name) { return name === 'class' ? node.className : node[name] || null; },
      matches(selector) {
        return selector.split(',').some((part) => {
          const s = part.trim();
          if (s.startsWith('.')) return s.slice(1).split('.').every((c) => node.classList.contains(c));
          if (s.startsWith('#')) return node.id === s.slice(1);
          const data = s.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);
          if (data) {
            const key = data[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
            return key in node.dataset && (data[2] === undefined || node.dataset[key] === data[2]);
          }
          return node.tagName.toLowerCase() === s;
        });
      },
      closest(selector) {
        for (let current = node; current && current.matches; current = current.parentNode) {
          if (current.matches(selector)) return current;
        }
        return null;
      },
      setPointerCapture() {},
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100, bottom: 100 }; },
      getClientRects() { return node.isConnected ? [{}] : []; },
    };
    node.classList = {
      contains(name) { return node.className.split(/\s+/).includes(name); },
      add(...names) {
        node.className = [...new Set(node.className.split(/\s+/).filter(Boolean).concat(names))].join(' ');
      },
      remove(...names) { node.className = node.className.split(/\s+/).filter((c) => !names.includes(c)).join(' '); },
      toggle(name, force) {
        const enabled = force === undefined ? !this.contains(name) : !!force;
        if (enabled) this.add(name); else this.remove(name);
        return enabled;
      },
    };
    Object.defineProperties(node, {
      firstChild: { get: () => node.children[0] || null },
      isConnected: {
        get() {
          for (let current = node; current; current = current.parentNode) {
            if (current === document) return true;
          }
          return false;
        },
      },
    });
    nodes.push(node);
    return node;
  }
  const document = element('document');
  document.createElement = element;
  document.body = element('body');
  document.appendChild(document.body);
  document.querySelectorAll = (selector) => nodes.filter((n) => n.isConnected && n.matches(selector));
  document.querySelector = (selector) => document.querySelectorAll(selector)[0] || null;
  document.getElementById = (id) => document.querySelector('#' + id);
  for (const id of [
    'bOkr', 'bShow', 'secT', 'bRe', 'bBack', 'bNext', 'bFF', 'bSnd', 'selSec',
    'bGv', 'gvX', 'gvPrev', 'gvNext', 'gvName', 'gvMode', 'gvBack',
    'gvRe', 'gvForward', 'gvAbout', 'gvSel', 'gvStage', 'gvList', 'gvFb', 'sheet', 'sbox', 'glpop', 'z-car',
  ]) {
    const node = element();
    node.id = id;
    document.body.appendChild(node);
  }
  return document;
}

function emit(target, type, properties = {}) {
  const event = {
    type, target, key: '', code: '', repeat: false, detail: 0,
    pointerId: 7, button: 0, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...properties,
  };
  // Capture the propagation path before handlers can remove or replace a photo.
  const route = [];
  for (let node = target; node; node = node.parentNode) route.push(node);
  for (const node of route) {
    for (const listener of node.listeners.get(type) || []) listener(event);
  }
  return event;
}

function simulator({ mobile = true, onRender = () => {} } = {}) {
  const document = makeDocument();
  const windowListeners = new Map();
  const window = {
    matchMedia: () => ({ matches: mobile }),
    addEventListener(type, fn) {
      windowListeners.set(type, (windowListeners.get(type) || []).concat(fn));
    },
    listeners: windowListeners,
  };
  const actions = [];
  const context = {
    document, window, console, actions, onRender,
    localStorage: { getItem: () => null, setItem() {} },
    setTimeout, clearTimeout, requestAnimationFrame() {},
  };
  // Keep the actual simulator, input handlers and feedback renderer. Disable
  // startup, audio and unrelated drawing so these tests need no browser or audio.
  const exports = [
    'const originalApplyForTest = apply;',
    'apply = function (k, v) { actions.push([k, v]); return originalApplyForTest(k, v); };',
    'audio = function () {};',
    'snd = function () {};',
    'render = function () { onRender(document.getElementById("selSec").value); };',
    'closeSheet = function () {};',
    'sheet = function (html) { document.getElementById("sbox").innerHTML = html; };',
    'gvList = function () {};',
    'gvHead = function () {};',
    'fillSel = buildCar = function () {};',
    'gvMarks = function () {};',
    'gvModeBtn = function () {};',
    'gvUpdate = function () {};',
    'globalThis.app = {',
    '  get state() { return S; }, run, GV, phys, carVisible, setTab,',
    '  get tab() { return tab; }, set exterior(value) { exterior = value; },',
    '  setCar, start, next, SEC, quizPick,',
    '  stepForward, stepBack, canForward, canBack, open, act, look, restartSec, held,',
    '  get sections() { return SECTIONS; }, get derived() { return D; },',
    '  resume() { run.paused = false; progress(); },',
    '  tick(dt = 0.1) { phys(dt); D = derive(); trans(D); progress(); },',
    '  bind, gvBind, gvBuildPhoto, gvView, begin, say, gvRender',
    '};',
  ].join('\n');
  vm.createContext(context);
  vm.runInContext(inlineScript[1].replace(bootstrap, exports), context, {
    filename: htmlPath, timeout: 1000,
  });
  return { app: context.app, document, window, actions };
}

function lightExterior(app) {
  Object.assign(app.state.c, { ab: true, nvc: true, fary: 1, gab: true });
}

function inspectExterior(app) {
  for (const view of ['front', 'side', 'rear']) {
    app.state.view = view;
    app.phys(0.1);
  }
}

function photoBell() {
  const harness = simulator();
  const { app, document } = harness;
  // The source is the existing momentary control on the schematic. The photo
  // hotspot itself is created by the application's unchanged gvBuildPhoto().
  const source = document.createElement('button');
  source.className = 'pb js-mom';
  source.dataset.k = 'zvonok';
  document.body.appendChild(source);
  app.bind();
  app.gvBind();
  app.GV.on = true;
  app.GV.cur = 'right';
  const view = app.gvView('right');
  app.gvBuildPhoto(document.getElementById('gvStage'), view);
  const photo = view.spots.find((spot) => spot.k === 'zvonok').el;
  return { ...harness, photo };
}

for (const car of ['1741', '1742']) {
  test(car + ' sets the section before the first cabin render on direct entry and next', () => {
    const values = [];
    const { app, document } = simulator({ onRender: value => values.push(value) });
    app.setCar(car, true);
    document.getElementById('selSec').value = 'all';
    app.start(1, false);
    assert.equal(app.SEC().view, 'front');
    assert.equal(values.at(-1), '1');
    app.next();
    assert.equal(app.SEC().view, 'side');
    assert.equal(values.at(-1), '2');
    app.start(0, true);
    assert.equal(values.at(-1), 'all');
  });

  test(car + ' opens the correct mobile wagon view throughout exterior inspection', () => {
    const { app, document } = simulator();
    app.setCar(car, true);
    app.start(0, true);
    app.GV.on = true;
    for (const [section, view] of [
      ['lob', 'front'], ['prav', 'side'], ['tel', 'side'], ['zad', 'rear'], ['lev', 'left'],
    ]) {
      app.setTab('mon', true);
      app.state.view = 'salon';
      app.next();
      app.gvRender(false);
      assert.equal(app.SEC().id, section);
      assert.equal(app.state.view, view, section);
      assert.equal(app.tab, 'car', section);
      assert.equal(app.GV.cur, 'L:car', section);
      assert.equal(document.getElementById('z-car').closest('#gvStage'), document.getElementById('gvStage'));

      // Checklists have no cockpit control to point to. Completing a step must
      // leave the wagon visible instead of falling back to the cabin overview.
      app.quizPick('ok');
      app.gvRender(false);
      assert.equal(app.run.i, 1);
      assert.equal(app.GV.cur, 'L:car', section);
    }
    app.next();
    app.gvRender(false);
    assert.equal(app.SEC().id, 'kab');
    assert.equal(app.GV.cur, 'over');
  });

  test(car + ' requires the live view to count the lights inspection', () => {
    const { app } = simulator();
    app.setCar(car, true);
    app.start(0, true);
    lightExterior(app);
    app.GV.on = true;
    app.GV.cur = 'L:car';
    const viewer = { showing: true };
    app.exterior = viewer;
    inspectExterior(app);
    assert.deepEqual(Object.keys(app.state.seen), []);
    viewer.showing = false;
    inspectExterior(app);
    for (const view of ['front', 'side', 'rear']) assert.equal(app.state.seen[view], true);
  });
}

test('mobile cabin exterior views satisfy the inspection even when the schematic tab is monitor', () => {
  const { app } = simulator({ mobile: true });
  lightExterior(app);
  app.GV.on = true;
  app.GV.cur = 'L:car';
  inspectExterior(app);
  for (const view of ['front', 'side', 'rear']) {
    assert.equal(app.state.seen[view], true, view + ' must be counted while visible in the cabin');
  }
});

test('a wagon hidden behind a cabin photograph is not counted as inspected on desktop', () => {
  const { app } = simulator({ mobile: false });
  lightExterior(app);
  app.GV.on = true;
  app.GV.cur = 'right';
  inspectExterior(app);
  assert.deepEqual(Object.keys(app.state.seen), []);
});

test('mobile schematic inspection still requires the wagon tab outside cabin mode', () => {
  const { app } = simulator({ mobile: true });
  lightExterior(app);
  app.GV.on = false;
  inspectExterior(app);
  assert.deepEqual(Object.keys(app.state.seen), []);
  app.setTab('car', true);
  inspectExterior(app);
  for (const view of ['front', 'side', 'rear']) assert.equal(app.state.seen[view], true);
});

for (const keyboard of [{ key: 'Enter', code: 'Enter' }, { key: ' ', code: 'Space' }]) {
  test('photo momentary button responds to ' + keyboard.code + ' and releases after the photo is removed', () => {
    const { app, document, photo, actions } = photoBell();
    emit(photo, 'keydown', keyboard);
    assert.equal(app.state.c.zvonok, true, 'keydown must press the control');
    assert.equal(actions.length, 1, 'a key press must be applied once');

    emit(photo, 'keydown', { ...keyboard, repeat: true });
    assert.equal(actions.length, 1, 'keyboard auto-repeat must not press the momentary control again');

    // Completing a step can immediately change the displayed photograph and
    // move focus to the body before the corresponding keyup arrives.
    photo.remove();
    app.GV.cur = 'over';
    emit(document.body, 'keyup', keyboard);
    assert.equal(app.state.c.zvonok, false, 'keyup must release the original control regardless of focus');
    assert.deepEqual(JSON.parse(JSON.stringify(actions)), [['zvonok', true], ['zvonok', false]]);
  });
}

test('losing window focus releases a photo button held with the keyboard', () => {
  const { app, window, photo } = photoBell();
  emit(photo, 'keydown', { key: ' ', code: 'Space' });
  assert.equal(app.state.c.zvonok, true);
  emit(window, 'blur');
  assert.equal(app.state.c.zvonok, false);
});

test('photo pointer input applies exactly one press and one release', () => {
  const { app, document, photo, actions } = photoBell();
  emit(photo, 'pointerdown', { pointerId: 42 });
  assert.equal(app.state.c.zvonok, true);
  assert.equal(actions.length, 1, 'stage and document delegation must not double-press the control');
  emit(document.body, 'pointerup', { pointerId: 42 });
  assert.equal(app.state.c.zvonok, false);
  assert.deepEqual(JSON.parse(JSON.stringify(actions)), [['zvonok', true], ['zvonok', false]]);
});

test('restarting a section clears the displayed cabin feedback together with the error count', () => {
  const { app, document } = simulator();
  const feedback = document.getElementById('gvFb');
  app.run.err = 1;
  app.say('bad', 'An error from the previous attempt');
  app.gvRender(true);
  assert.equal(feedback.textContent, 'An error from the previous attempt');

  app.begin();
  app.gvRender(false);
  assert.equal(app.run.err, 0);
  assert.equal(app.run.fb, null);
  assert.equal(feedback.textContent, '');
  assert.equal(feedback.className, 'fb');
});

function enterTraining(app, car, section = 'sum') {
  app.setCar(car, true);
  app.start(app.sections.findIndex(s => s.id === section), true);
  app.resume();
}
function advanceTo(app, id) {
  for (let i = 0; i < 400 && !app.open().some(s => s.id === id); i++) {
    assert.equal(app.stepForward(), true, 'reach ' + id);
  }
  assert.ok(app.open().some(s => s.id === id), 'found ' + id);
  app.run.focus = id;
}
for (const car of ['1741', '1742']) {
  for (const manualChecks of [false, true]) {
    test(car + (manualChecks ? ' resumes instrument checks after skipped actions' : ' skips through every section with honest completion totals'), () => {
      const { app, document } = simulator();
      enterTraining(app, car);
      let count = 0, skipped = 0, checks = 0;
      for (let section = 0; section < app.sections.length; section++) {
        assert.equal(app.run.sec, section);
        while (!app.run.fin && count++ < 500) {
          const s = app.open()[0];
          assert.ok(s, 'unfinished section has an open step');
          if (manualChecks && s.look && !s.auto) {
            assert.ok(s.look.ok(app.derived), car + ' ' + s.id + ' ' + s.t);
            app.look(s.look.tg[0]);
            assert.ok(app.run.doneIds.has(s.id));
            checks++;
          } else {
            assert.equal(app.stepForward(), true, s.id);
            assert.ok(app.run.skipped.has(s.id));
            skipped++;
          }
          app.tick();
        }
        assert.ok(app.run.fin, 'section terminates');
        assert.equal(app.run.err, 0);
        assert.equal(app.run.rem.length, 0, 'skip does not penalize manual timing');
        if (section < app.sections.length - 1) { app.next(); app.resume(); }
      }
      assert.equal(app.run.res.reduce((n, r) => n + r.skipped.length, 0), skipped);
      assert.match(document.getElementById('sbox').innerHTML, new RegExp('Пропущено пунктов ' + skipped));
      assert.doesNotMatch(document.getElementById('sbox').innerHTML, /Всё по порядку пройдено/);
      if (manualChecks) assert.ok(checks > 10);
    });
  }
  test(car + ' skipping a selected door check closes partially tested doors and preserves other items', () => {
    const { app } = simulator();
    enterTraining(app, car, car === '1741' ? 'nvaux' : 'v42');
    const id = car === '1741' ? 'c12' : 'k33';
    advanceTo(app, id);
    app.state.c.door1 = app.state.c.door4 = true;
    const other = app.open().map(s => s.id).filter(k => k !== id);
    const skipped = app.run.skipped.size;
    app.stepForward();
    assert.ok(app.run.skipped.has(id));
    assert.equal(app.run.skipped.size, skipped + 1);
    for (const k of other) assert.ok(!app.run.skipped.has(k));
    for (let i = 1; i <= 4; i++) assert.equal(app.state.c['door' + i], false);
    app.stepBack();
    assert.ok(!app.run.skipped.has(id));
    assert.ok(app.open().some(s => s.id === id));
  });
  test(car + ' skip settles the pantograph and pressure while back restores the wagon', () => {
    const { app } = simulator();
    enterTraining(app, car, car === '1741' ? 'vvaux' : 'v42');
    advanceTo(app, car === '1741' ? 'b1' : 'k9');
    const before = JSON.stringify(app.state);
    app.state.c.rope = 1; app.state.tpLower = true; app.held.set(7, 'rope');
    app.stepForward();
    assert.equal(app.state.tp, 1);
    assert.equal(app.state.c.rope, 0);
    assert.equal(app.state.tpLower, false);
    assert.equal(app.held.size, 0);
    app.tick();
    assert.equal(app.state.tp, 1);
    app.stepBack();
    assert.equal(JSON.stringify(app.state), before);
    app.stepForward();
    advanceTo(app, car === '1741' ? 'b11' : 'k15b');
    app.stepForward();
    assert.equal(app.state.vd, 6);
    assert.equal(app.state.nd, 3);
    assert.equal(app.state.ak, true);
    assert.equal(app.state.akStart, true);
    assert.ok(app.derived.mkRun);
  });
  for (const control of ['rope', 'antiyuz']) {
    test(car + ' back releases historical ' + control + ' after a manual hold, release and skip', () => {
      const { app } = simulator();
      const rope = control === 'rope';
      const section = rope ? (car === '1741' ? 'vvaux' : 'v42') : (car === '1741' ? 'upr' : 'c42');
      const id = rope ? (car === '1741' ? 'b1' : 'k9') : (car === '1741' ? 'dt4a' : 'u5');
      enterTraining(app, car, section);
      advanceTo(app, id);
      if (!app.state.c.key) assert.equal(app.act('pedal', true), true);
      assert.equal(app.act(control, rope ? 1 : true), true);
      app.held.set(7, control);
      for (let i = 0; i < 30 && !app.run.doneIds.has(id); i++) app.tick();
      assert.ok(app.run.doneIds.has(id), 'manual hold completes its step');
      assert.ok(app.run.hist.at(-1).S.c[control], 'history was captured while held');
      assert.equal(app.act(control, rope ? 0 : false), true);
      app.held.clear();
      const controls = JSON.stringify(app.state.c), done = [...app.run.doneIds], skipped = [...app.run.skipped];
      const historyLength = app.run.hist.length;
      assert.equal(app.stepForward(), true);
      // Another finger may still hold a control when Back is tapped.
      assert.equal(app.act('zvonok', true), true);
      app.held.set(8, 'zvonok');
      app.stepBack();
      assert.equal(app.held.size, 0);
      assert.equal(JSON.stringify(app.state.c), controls, 'stable controls, including the safety pedal, are preserved');
      assert.deepEqual([...app.run.doneIds], done);
      assert.deepEqual([...app.run.skipped], skipped);
      assert.equal(app.run.hist.length, historyLength, 'release does not create progress');
      assert.equal(app.run.err, 0);
      if (rope) {
        app.state.tpLower = true;
        app.phys(1); app.phys(1);
        assert.equal(app.state.tp, 0, 'lowered pantograph does not rise from a restored stale hold');
      }
    });
  }
  test(car + ' skip is reversible and unavailable outside active training', () => {
    const { app } = simulator();
    enterTraining(app, car, 'lob');
    const first = app.open()[0].id;
    app.stepForward(); app.stepBack();
    assert.equal(app.run.skipped.size, 0);
    assert.equal(app.open()[0].id, first);
    app.stepForward(); app.restartSec(); app.resume();
    assert.equal(app.run.skipped.size, 0);
    for (const mode of ['exam', 'free']) {
      app.run.mode = mode;
      const before = JSON.stringify(app.state);
      assert.equal(app.canForward(), false);
      assert.equal(app.stepForward(), false);
      assert.equal(JSON.stringify(app.state), before);
      assert.equal(app.run.skipped.size, 0);
    }
    app.run.mode = 'learn'; app.run.paused = true;
    assert.equal(app.stepForward(), false);
    app.resume();
    while (!app.run.fin) assert.equal(app.stepForward(), true);
    assert.equal(app.stepForward(), false);
    assert.ok(app.canBack());
  });
}
test('back cancels a historical microphone hold without completing its check', () => {
  const { app } = simulator();
  enterTraining(app, '1741', 'nvaux');
  advanceTo(app, 'c19'); app.stepForward();
  app.act('mic', true); app.tick(1.3); app.act('mic', false);
  app.act('mic', true); app.tick(1.6);
  assert.equal(app.state.mic.st, 3);
  app.act('sfary', true); app.act('sfary', false);
  assert.equal(app.run.hist.at(-1).S.mic.st, 3);
  assert.ok(!app.run.hist.at(-1).S.fl.micOk);
  const done = [...app.run.doneIds];
  app.run.focus = 'c2'; app.stepForward(); app.stepBack();
  assert.equal(app.state.c.mic, false);
  assert.equal(app.state.mic.st, 2);
  assert.ok(!app.state.fl.micOk);
  assert.deepEqual([...app.run.doneIds], done);
  app.tick(2);
  assert.ok(!app.run.doneIds.has('c20'), 'restoring a held microphone does not count as a new release');
  assert.ok(!app.state.fl.micOk);
});
test('1742 AVDU stay enabled on the next physics frame after a skipped raise or direct entry', () => {
  for (const direct of [false, true]) {
    const { app } = simulator();
    enterTraining(app, '1742', direct ? 'vyezd' : 'pusk42');
    if (!direct) { advanceTo(app, 'u16a'); app.stepForward(); app.run.focus = 'u16b'; app.stepForward(); }
    app.tick();
    assert.equal(app.state.avdu[0], true);
    assert.equal(app.state.avdu[1], true);
    assert.ok(app.state.cap >= 0.6);
  }
});
test('both forward buttons trigger a single skip through their actual click handlers', () => {
  for (const id of ['bNext', 'gvForward']) {
    const { app, document } = simulator();
    enterTraining(app, '1741', 'lob');
    app.bind(); app.gvBind();
    const first = app.open()[0].id;
    emit(document.getElementById(id), 'click');
    assert.ok(app.run.skipped.has(first));
    assert.equal(app.run.skipped.size, 1);
  }
});
