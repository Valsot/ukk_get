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
      insertBefore(child, reference) {
        child.remove();
        child.parentNode = node;
        const index = reference ? node.children.indexOf(reference) : -1;
        if (index < 0) node.children.push(child);
        else node.children.splice(index, 0, child);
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
          const descendants = s.split(/\s+/);
          if (descendants.length > 1) {
            if (!node.matches(descendants.pop())) return false;
            let ancestor = node.parentNode;
            for (const selector of descendants.reverse()) {
              while (ancestor && !ancestor.matches(selector)) ancestor = ancestor.parentNode;
              if (!ancestor) return false;
              ancestor = ancestor.parentNode;
            }
            return true;
          }
          const attributes = s.match(/\[[^\]]+\]/g) || [];
          if (attributes.length && (s[0] !== '[' || attributes.length > 1)) {
            const base = s.slice(0, s.indexOf('['));
            return (!base || node.matches(base)) && attributes.every(attribute => node.matches(attribute));
          }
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
      contains(child) {
        for (let current = child; current; current = current.parentNode) {
          if (current === node) return true;
        }
        return false;
      },
      querySelectorAll(selector) {
        return nodes.filter((child) => child !== node && node.contains(child) && child.matches(selector));
      },
      querySelector(selector) { return node.querySelectorAll(selector)[0] || null; },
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
      nextSibling: {
        get: () => node.parentNode ? node.parentNode.children[node.parentNode.children.indexOf(node) + 1] || null : null,
      },
      innerHTML: {
        get: () => node._html || '',
        set(value) {
          for (const child of node.children) child.parentNode = null;
          node.children = [];
          node._html = String(value);
        },
      },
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
  document.createElementNS = (_namespace, tag) => element(tag);
  document.body = element('body');
  document.appendChild(document.body);
  document.querySelectorAll = (selector) => nodes.filter((n) => n.isConnected && n.matches(selector));
  document.querySelector = (selector) => document.querySelectorAll(selector)[0] || null;
  document.getElementById = (id) => document.querySelector('#' + id);
  for (const id of [
    'bOkr', 'bShow', 'secT', 'bRe', 'bBack', 'bNext', 'bFF', 'bSnd', 'selSec',
    'bGv', 'gvX', 'gvPrev', 'gvNext', 'gvName', 'gvMode', 'gvBack',
    'gvRe', 'gvForward', 'gvAbout', 'gvSel', 'gvStage', 'gvList', 'gvFb', 'sheet', 'sbox', 'glpop', 'z-car',
    'car', 'carN', 'walkPanel', 'walkStatus', 'walkObserve',
  ]) {
    const node = element(id === 'walkObserve' ? 'button' : id === 'car' ? 'svg' : 'div');
    node.id = id;
    if (id === 'walkObserve') node.dataset.look = 'walk_observe';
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

function simulator({ mobile = true, onRender = () => {}, wagonGraphics = false } = {}) {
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
    document, window, console, actions, onRender, wagonGraphics,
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
    'render = function () { if (wagonGraphics) { if (!CV.F) buildCar(); renderCar(); } onRender(document.getElementById("selSec").value); };',
    'closeSheet = function () {};',
    'sheet = function (html) { document.getElementById("sbox").innerHTML = html; };',
    'gvList = function () {};',
    'gvHead = function () {};',
    'fillSel = function () {};',
    'if (!wagonGraphics) buildCar = renderCar = function () {};',
    'const markCabinForTest = gvMarks;',
    'gvMarks = function () {};',
    'gvModeBtn = function () {};',
    'gvUpdate = function () {};',
    'globalThis.app = {',
    '  get state() { return S; }, run, GV, phys, carVisible, setTab,',
    '  get tab() { return tab; }, set exterior(value) { exterior = value; },',
    '  setCar, start, next, SEC, quizPick,',
    '  stepForward, stepBack, canForward, canBack, open, act, look, restartSec, held,',
    '  get sections() { return SECTIONS; }, get derived() { return D; }, get wagon() { return CV; },',
    '  resume() { run.paused = false; progress(); },',
    '  tick(dt = 0.1) { phys(dt); D = derive(); trans(D); progress(); },',
    '  bind, gvBind, gvBuildPhoto, gvView, begin, say, gvRender,',
    '  monitorPosition, updateMonitorPosition, targetEl, gvShow, gvSync, moveTo,',
    '  stepTargets, stepKey, stepTargetSignature, gvTargets, gvSpots, gvSpotMatches, lookv,',
    '  gvZoneCount, canLocateStep, markCabin: markCabinForTest,',
    '  get pultOff() { return C42() ? PULT_OFF42 : PULT_OFF; },',
    '  get overview() { return GVOV[CAR]; }',
    '};',
  ].join('\n');
  vm.createContext(context);
  vm.runInContext(inlineScript[1].replace(bootstrap, exports), context, {
    filename: htmlPath, timeout: 1000,
  });
  return { app: context.app, document, window, actions };
}

function enterLiveWalk(app, car = '1741', step = 'w2_front') {
  enterTraining(app, car, 'walk2');
  const viewer = { showing: false, reset() {}, update() {} };
  app.exterior = viewer;
  app.GV.on = true;
  app.GV.cur = 'L:car';
  advanceTo(app, step);
  app.tick();
  return viewer;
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
  test(car + ' renders the real SVG wagon at startup and through second-walk observations', () => {
    const { app, document } = simulator({ wagonGraphics: true });
    app.setCar(car, true);
    app.start(0, true); app.resume();
    assert.equal(document.getElementById('car').children.length, 5, 'buildCar creates all five actual wagon views');
    assert.equal(app.wagon.F.getAttribute('display'), 'inline');
    assert.equal(app.wagon.S.getAttribute('display'), 'none');
    assert.match(document.getElementById('carN').textContent, /Спереди:/,
      'renderCar reaches the hint and observation-panel code even outside the second walk');
    assert.equal(document.getElementById('walkPanel').hidden, true);
    for (const sand of app.wagon.s.sand) assert.equal(sand.getAttribute('display'), 'none');

    enterLiveWalk(app, car, 'w2_sand_right');
    assert.equal(app.wagon.S.getAttribute('display'), 'inline');
    assert.equal(app.wagon.F.getAttribute('display'), 'none');
    for (const sand of app.wagon.s.sand) assert.equal(sand.getAttribute('display'), 'inline');
    assert.equal(document.getElementById('walkPanel').hidden, false);
    assert.match(document.getElementById('walkStatus').textContent, /Справа: песок/);
    assert.match(document.getElementById('carN').textContent, /подтверждено наблюдений 0 из 7/);
    app.look('walk_observe');
    assert.equal(app.wagon.Lf.getAttribute('display'), 'inline');
    assert.equal(app.wagon.S.getAttribute('display'), 'none');
    assert.match(document.getElementById('walkStatus').textContent, /Слева: песок/);
    assert.match(document.getElementById('carN').textContent, /подтверждено наблюдений 1 из 7/);
    assert.equal(document.getElementById('walkObserve').disabled, false);
  });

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

  test(car + ' keeps the classic course and inserts a second walk before traction power', () => {
    const { app } = simulator();
    app.setCar(car, true);
    const classic = ['sum', 'lob', 'prav', 'tel', 'zad', 'lev', 'kab',
      ...(car === '1741' ? ['vkl', 'vvaux', 'nvaux', 'upr', 'sal', 'sil'] : ['v42', 'c42', 'sal', 'pusk42']),
      'vyezd', 'otkl'];
    const ids = Array.from(app.sections, section => section.id);
    assert.deepEqual(ids.filter(id => id !== 'walk2'), classic, 'all old sections retain their order');
    const walk = ids.indexOf('walk2');
    assert.equal(walk, ids.indexOf(car === '1741' ? 'upr' : 'c42') + 1);
    assert.equal(ids[walk + 1], 'sal');
    assert.ok(walk < ids.indexOf(car === '1741' ? 'sil' : 'pusk42'));
    assert.equal(app.sections[walk].liveExterior, true);
    assert.equal(app.sections[walk].no, '5а.');
    assert.ok(!app.sections.some(section => section.steps.some(step => step.id === 'f13')),
      'the old late walk is not duplicated after traction power');

    app.start(walk, false); app.resume();
    assert.equal(app.state.sand, true, 'direct entry includes the preceding sand-pedal check');
    assert.equal(app.state.tp, 0);
    assert.equal(app.state.c.brk_rn, false);
    assert.equal(app.derived.powerOK, false);
    assert.equal(app.state.c.pos, 0);
    assert.equal(app.state.c.rev, 0);
    assert.equal(app.state.c.key, false);
  });

  test(car + ' preserves actual sand on the full-course transition instead of inventing deposits', () => {
    for (const deposited of [false, true]) {
      const { app } = simulator();
      enterTraining(app, car, car === '1741' ? 'upr' : 'c42');
      for (let guard = 0; !app.run.fin && guard < 300; guard++) {
        assert.equal(app.stepForward(), true);
        app.tick();
      }
      assert.equal(app.run.fin, true);
      app.state.sand = deposited;
      app.next(); app.resume();
      assert.equal(app.SEC().id, 'walk2');
      assert.equal(app.state.sand, deposited, 'entering the walk does not run previous auto actions');
      assert.equal(app.derived.powerOK, false);
    }
  });

  test(car + ' needs explicit observation of sand from both sides in the second walk', () => {
    const { app } = simulator();
    enterLiveWalk(app, car, 'w2_sand_right');
    assert.equal(app.state.view, 'side');
    // Evidence from an earlier visit is not a second-walk observation.
    app.state.seen = { front: true, side: true, rear: true, left: true };
    app.tick();
    assert.ok(!app.run.doneIds.has('w2_sand_right'));
    app.quizPick('ok');
    assert.ok(!app.run.doneIds.has('w2_sand_right'), 'generic checklist confirmation cannot pass a live observation');

    app.state.sand = false; app.tick(); app.look('walk_observe');
    assert.ok(!app.run.doneIds.has('w2_sand_right'), 'no visible deposit means no passed sand check');
    app.state.sand = true;
    app.state.view = 'front'; app.tick(); app.look('walk_observe');
    assert.ok(!app.run.doneIds.has('w2_sand_right'), 'the required side must be visible');
    app.state.view = 'side'; app.tick(); app.look('walk_observe');
    assert.ok(app.run.doneIds.has('w2_sand_right'));
    assert.ok(!app.run.skipped.has('w2_sand_right'));
    assert.ok(app.open().some(step => step.id === 'w2_sand_left'));
    assert.equal(app.state.view, 'left', 'the next observation opens the left side');
    assert.ok(!app.run.doneIds.has('w2_sand_left'));
    assert.equal(app.state.sand, true, 'the deposits persist after releasing the pedal and changing view');
    app.tick(); app.look('walk_observe');
    assert.ok(app.run.doneIds.has('w2_sand_left'));
  });

  test(car + ' confirms each live light view separately, including high beams and the left side', () => {
    const { app } = simulator();
    enterLiveWalk(app, car);
    for (const [id, view] of [
      ['w2_front', 'front'], ['w2_high', 'front'], ['w2_right', 'side'], ['w2_rear', 'rear'], ['w2_left', 'left'],
    ]) {
      advanceTo(app, id);
      assert.equal(app.state.view, view, id + ' opens its actual view');
      app.tick();
      assert.ok(!app.run.doneIds.has(id), 'looking at the view alone does not confirm ' + id);
      if (id === 'w2_high') {
        app.look('walk_observe');
        assert.ok(!app.run.doneIds.has(id), 'the low beam cannot satisfy a high-beam observation');
        assert.equal(app.act(car === '1741' ? 'fary' : 'faryd', car === '1741' ? 2 : true), true);
        app.tick();
      }
      app.look('walk_observe');
      assert.ok(app.run.doneIds.has(id), id + ' is confirmed');
      assert.ok(!app.run.skipped.has(id), 'explicit observation remains distinct from skipping');
    }
  });

  test(car + ' does not accept a live light check with power or the headlights off', () => {
    const { app } = simulator();
    enterLiveWalk(app, car);
    for (const key of ['nvc', 'fary', ...(car === '1742' ? ['a_fary'] : [])]) {
      const previous = app.state.c[key];
      app.state.c[key] = false; app.tick();
      app.look('walk_observe');
      assert.ok(!app.run.doneIds.has('w2_front'), key + ' disables the visible headlights');
      app.state.c[key] = previous; app.tick();
    }
    app.look('walk_observe');
    assert.ok(app.run.doneIds.has('w2_front'));
  });

  test(car + ' requires the live wagon instead of reference pictures or a hidden schematic', () => {
    const { app } = simulator();
    const viewer = enterLiveWalk(app, car);
    viewer.showing = true;
    app.look('walk_observe');
    assert.ok(!app.run.doneIds.has('w2_front'), 'a reference image cannot demonstrate working lights');
    viewer.showing = false;
    app.GV.cur = 'right';
    app.look('walk_observe');
    assert.ok(!app.run.doneIds.has('w2_front'), 'the wagon behind a cabin photograph is not visible');
    app.setTab('mon', true);
    app.GV.cur = 'L:car';
    app.look('walk_observe');
    assert.ok(app.run.doneIds.has('w2_front'), 'the cabin live wagon is sufficient even with another schematic tab');
  });

  test(car + ' keeps rear reference items distinct and requires the actual rear walk view', () => {
    const { app } = simulator();
    const viewer = enterLiveWalk(app, car, 'w2_stop');
    for (const id of ['w2_stop', 'w2_reverse', 'w2_fog']) {
      advanceTo(app, id);
      const step = app.open().find(candidate => candidate.id === id);
      assert.equal(step.walkTheory, true, id + ' is a reference item, not a simulated functional check');
      assert.equal(step.look, undefined);
      assert.equal(app.state.view, 'rear');
      app.state.view = 'front'; app.tick(); app.quizPick('ok');
      assert.ok(!app.run.doneIds.has(id), 'a front view cannot confirm the rear item');
      app.state.view = 'rear'; app.tick();
      viewer.showing = true; app.quizPick('ok');
      assert.ok(!app.run.doneIds.has(id), 'a static reference image does not satisfy the walk context');
      viewer.showing = false;
      app.state.tp = 1; app.tick(); app.quizPick('ok');
      assert.ok(!app.run.doneIds.has(id), 'the second walk still requires the pre-power state');
      app.state.tp = 0; app.tick();
      app.look('walk_observe');
      assert.ok(!app.run.doneIds.has(id), 'live-observation control cannot claim a theoretical lamp test');
      app.quizPick('ok');
      assert.ok(app.run.doneIds.has(id));
      assert.ok(!app.run.skipped.has(id));
    }
  });

  test(car + ' restores second-walk observations with Back and clears them on restart', () => {
    const { app } = simulator();
    enterLiveWalk(app, car, 'w2_sand_right');
    app.look('walk_observe');
    assert.ok(app.run.doneIds.has('w2_sand_right'));
    app.stepBack();
    assert.ok(app.open().some(step => step.id === 'w2_sand_right'));
    assert.equal(app.state.view, 'side');
    assert.ok(!app.run.hits.has('w2_sand_right'));
    assert.equal(app.state.sand, true);
    app.stepForward();
    assert.ok(app.run.skipped.has('w2_sand_right'));
    app.stepBack();
    assert.ok(!app.run.skipped.has('w2_sand_right'));
    app.restartSec(); app.resume();
    assert.equal(app.state.sand, true, 'restart returns to the real starting state of this walk');
    assert.equal([...app.run.doneIds].filter(id => id.startsWith('w2_sand')).length, 0);
    assert.equal(app.run.skipped.size, 0);
    app.start(0, true); app.resume();
    assert.equal(app.state.sand, false, 'a new acceptance starts with no historical deposits');
  });

  test(car + ' observation button uses the real click handler exactly once', () => {
    const { app, document } = simulator();
    enterLiveWalk(app, car, 'w2_sand_right');
    assert.match(html, /id="walkObserve"/);
    app.bind();
    emit(document.getElementById('walkObserve'), 'click');
    assert.ok(app.run.doneIds.has('w2_sand_right'));
    assert.ok(!app.run.doneIds.has('w2_sand_left'), 'one click cannot confirm the next observation');
    assert.ok(!app.run.skipped.has('w2_sand_right'));
  });
}

test('1742 waits for ИСКРА to finish rebooting before confirming the exterior route display', () => {
  const { app } = simulator();
  enterLiveWalk(app, '1742');
  assert.equal(app.act('inf_pwr', false), true);
  app.look('walk_observe');
  assert.ok(!app.run.doneIds.has('w2_front'), 'a powered-off informator cannot pass the front light check');
  assert.equal(app.act('inf_pwr', true), true);
  app.look('walk_observe');
  assert.ok(!app.run.doneIds.has('w2_front'), 'power-on alone does not mean the display has loaded');
  app.tick(2); app.look('walk_observe');
  assert.ok(!app.run.doneIds.has('w2_front'), 'the observation is still unavailable during boot');
  app.tick(0.9); app.look('walk_observe');
  assert.ok(app.run.doneIds.has('w2_front'), 'the observation is accepted after the 2.8-second boot interval');
  assert.ok(!app.run.skipped.has('w2_front'));
});

test('a live wagon hidden behind a cabin photograph is not observed on desktop', () => {
  const { app } = simulator({ mobile: false });
  enterLiveWalk(app);
  app.GV.cur = 'right';
  app.look('walk_observe');
  assert.ok(!app.run.doneIds.has('w2_front'));
});

test('mobile second-walk observation requires the wagon tab outside cabin mode', () => {
  const { app } = simulator({ mobile: true });
  enterLiveWalk(app);
  app.GV.on = false;
  app.setTab('mon', true);
  app.look('walk_observe');
  assert.ok(!app.run.doneIds.has('w2_front'));
  app.setTab('car', true);
  app.look('walk_observe');
  assert.ok(app.run.doneIds.has('w2_front'));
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
            if (s.id === 'w2_high') {
              assert.equal(app.act(car === '1741' ? 'fary' : 'faryd', car === '1741' ? 2 : true), true);
              app.tick();
            }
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

// Position readouts share the real document-level look handler with the full
// monitor. Build only the DOM nodes their renderer needs, using the shipped
// button attributes so this fixture also exercises the actual delegated route.
function addPositionControls(document) {
  const readouts = {};
  for (const id of ['stripPos', 'gvPos']) {
    const tag = html.match(new RegExp('<button\\b[^>]*\\bid="' + id + '"[^>]*>'));
    assert.ok(tag, id + ' exists in the simulator');
    const button = document.createElement('button');
    button.id = id;
    button.className = tag[0].match(/class="([^"]*)"/)[1];
    button.dataset.look = tag[0].match(/data-look="([^"]*)"/)[1];
    const value = document.createElement('b');
    button.appendChild(value);
    document.body.appendChild(button);
    readouts[id] = button;
  }
  for (const [zone, ids] of [['ctl', ['ctrl']], ['mon', ['mon', 'monC']]]) {
    const container = document.createElement('div');
    container.id = 'z-' + zone;
    container.className = 'zone';
    container.dataset.tab = zone;
    document.body.appendChild(container);
    for (const id of ids) {
      const node = document.createElement('div'); node.id = id;
      container.appendChild(node);
    }
  }
  const fullMonitorLink = document.createElement('button');
  fullMonitorLink.dataset.positionMonitor = '';
  document.body.appendChild(fullMonitorLink);
  const originalMonitorPosition = document.createElement('button');
  originalMonitorPosition.dataset.look = 'scr_pos';
  document.getElementById('mon').appendChild(originalMonitorPosition);
  return { ...readouts, fullMonitorLink, originalMonitorPosition };
}

function enterPositionCheck(car) {
  const harness = simulator();
  const { app, document } = harness;
  const controls = addPositionControls(document);
  enterTraining(app, car, car === '1741' ? 'upr' : 'c42');
  const first = car === '1741' ? 'dt1' : 'ut1';
  advanceTo(app, first);
  app.bind();
  return { ...harness, controls, first };
}

for (const car of ['1741', '1742']) {
  test(car + ' confirms every brake and traction position through either pinned readout', () => {
    const { app, controls } = enterPositionCheck(car);
    const positions = [
      ...Array.from({ length: 8 }, (_, i) => ({
        value: -i - 1,
        id: car === '1741' ? 'dt' + (i + 1) : i === 7 ? 'u6' : 'ut' + (i + 1),
        label: i === 7 && car === '1741' ? 'Т7+' : 'Т' + (i + 1),
      })),
      ...Array.from({ length: 7 }, (_, i) => ({
        value: i + 1, id: (car === '1741' ? 'dx' : 'ux') + (i + 1), label: 'Х' + (i + 1),
      })),
    ];
    for (const [index, position] of positions.entries()) {
      advanceTo(app, position.id);
      assert.equal(app.moveTo(position.value), true, position.id);
      const confirmation = position.id + 'm';
      assert.ok(app.run.doneIds.has(position.id), 'controller action is complete');
      assert.ok(app.open().some(s => s.id === confirmation), 'monitor check is a separate step');
      assert.ok(!app.run.hits.has(confirmation), 'moving the lever does not confirm the monitor');
      app.updateMonitorPosition();
      for (const button of [controls.stripPos, controls.gvPos]) {
        assert.equal(button.querySelector('b').textContent, position.label);
        assert.equal(button.disabled, false);
        assert.equal(button.classList.contains('pending'), true);
      }
      // Click the nested value, as a phone user would, rather than calling look.
      emit((index % 2 ? controls.gvPos : controls.stripPos).querySelector('b'), 'click');
      assert.ok(app.run.doneIds.has(confirmation), confirmation + ' is confirmed');
      assert.ok(!app.run.skipped.has(confirmation), 'confirmation is not recorded as a skip');
    }
    assert.equal(app.run.err, 0);
  });

  test(car + ' pinned position is live and refuses a mismatched monitor confirmation', () => {
    const { app, controls, first } = enterPositionCheck(car);
    app.act('pos', -1);
    const confirmation = first + 'm';
    app.state.c.pos = -2; app.tick(0);
    app.updateMonitorPosition();
    assert.equal(controls.stripPos.querySelector('b').textContent, 'Т2', 'show the actual position, not the requested Т1');
    emit(controls.stripPos, 'click');
    assert.ok(!app.run.hits.has(confirmation));
    assert.ok(!app.run.doneIds.has(confirmation));
    assert.equal(app.run.fb.type, 'warn');
    app.state.c.pos = -1; app.tick(0);
    emit(controls.gvPos, 'click');
    assert.ok(app.run.doneIds.has(confirmation));
  });

  test(car + ' cannot skip a monitor check by advancing the controller again', () => {
    const { app, controls, first } = enterPositionCheck(car);
    assert.equal(app.moveTo(-2), false, 'a distant selection stops at the pending monitor check');
    assert.equal(app.state.c.pos, -1);
    assert.ok(app.run.doneIds.has(first));
    assert.ok(!app.run.doneIds.has(first + 'm'));
    assert.ok(!app.run.doneIds.has(car === '1741' ? 'dt2' : 'ut2'));
    emit(controls.stripPos, 'click');
    assert.ok(app.run.doneIds.has(first + 'm'));
    assert.equal(app.moveTo(-2), true, 'the next position is accepted after explicit confirmation');
  });

  test(car + ' unavailable or paused position readouts cannot add a hidden confirmation hit', () => {
    const { app, controls, first } = enterPositionCheck(car);
    app.act('pos', -1);
    const confirmation = first + 'm';
    for (const page of ['off', 'boot']) {
      app.state.mon = page; app.state.bootT = app.state.t;
      app.tick(0); app.updateMonitorPosition();
      assert.equal(app.monitorPosition().available, false);
      for (const button of [controls.stripPos, controls.gvPos, controls.originalMonitorPosition]) {
        // The fixture deliberately delivers even a disabled button's event to
        // prove the shared look handler, not browser suppression, is the guard.
        emit(button, 'click');
        assert.ok(!app.run.hits.has(confirmation), page);
      }
      assert.equal(controls.stripPos.disabled, true);
      assert.equal(controls.stripPos.querySelector('b').textContent, '—');
    }
    app.state.mon = 'main'; app.tick(0);
    app.run.paused = true; app.updateMonitorPosition();
    for (const button of [controls.stripPos, controls.gvPos, controls.originalMonitorPosition]) emit(button, 'click');
    assert.ok(!app.run.hits.has(confirmation), 'a paused click must not be credited on resume');
    app.resume();
    assert.ok(!app.run.doneIds.has(confirmation));
    emit(controls.originalMonitorPosition, 'click');
    assert.ok(app.run.doneIds.has(confirmation), 'the original full-monitor check still works');
  });

  test(car + ' controller view stays mounted through position, confirmation, next position and Back', () => {
    const { app, document, controls, first } = enterPositionCheck(car);
    app.GV.on = true;
    app.gvShow('L:ctl'); app.gvRender(true);
    const stage = document.getElementById('gvStage');
    const panel = stage.firstChild;
    assert.equal(app.targetEl('scr_pos'), controls.gvPos);
    app.act('pos', -1); app.gvRender(false);
    assert.equal(app.GV.cur, 'L:ctl');
    assert.equal(stage.firstChild, panel, 'confirming must not replace the controller DOM');
    emit(controls.gvPos, 'click'); app.gvRender(false);
    assert.equal(app.GV.cur, 'L:ctl');
    assert.equal(stage.firstChild, panel, 'the next position keeps the same mounted controls');
    app.stepBack(); app.gvRender(false); app.updateMonitorPosition();
    assert.ok(app.open().some(s => s.id === first + 'm'));
    assert.ok(!app.run.doneIds.has(first + 'm'));
    assert.equal(controls.gvPos.querySelector('b').textContent, 'Т1');
    assert.equal(app.GV.cur, 'L:ctl');
    assert.equal(stage.firstChild, panel);
    app.GV.on = false;
    assert.equal(app.targetEl('scr_pos'), controls.stripPos);
  });

  test(car + ' still opens the full monitor explicitly without completing the position check', () => {
    const { app, document, controls, first } = enterPositionCheck(car);
    app.act('pos', -1);
    app.state.mon = 'analog';
    app.setTab('ctl', true);
    emit(controls.fullMonitorLink, 'click');
    assert.equal(app.state.mon, 'main');
    assert.equal(app.tab, 'mon');
    assert.ok(!app.run.doneIds.has(first + 'm'));
    app.GV.on = true; app.gvShow('L:ctl');
    emit(controls.fullMonitorLink, 'click');
    assert.equal(app.GV.cur, 'L:mon');
    assert.equal(document.getElementById('z-mon').closest('#gvStage'), document.getElementById('gvStage'));
    assert.equal(document.getElementById('z-ctl').parentNode, document.body, 'controller returns to its original container');
    assert.ok(!app.run.hits.has(first + 'm'));
    emit(controls.originalMonitorPosition, 'click');
    assert.ok(app.run.doneIds.has(first + 'm'));
  });
}

test('pinned readouts preserve each wagon monitor acceptance and zero-position conventions', () => {
  for (const car of ['1741', '1742']) {
    const { app } = enterPositionCheck(car);
    app.state.c.pos = 0; app.tick(0);
    assert.equal(app.monitorPosition().text, car === '1741' ? '0' : 'В0');
    app.state.c.pos = -8; app.tick(0);
    assert.equal(app.monitorPosition().text, car === '1741' ? 'Т7+' : 'Т8');
    app.state.c.key = false; app.tick(0);
    assert.equal(app.derived.reg, false);
    assert.equal(app.derived.upr, true);
    assert.equal(app.monitorPosition().available, car === '1742', '1741 uses reg; 1742 uses upr, just like its full monitor');
    app.state.upr = false; app.tick(0);
    assert.equal(app.monitorPosition().available, false);
    assert.equal(app.monitorPosition().text, '—');
  }
});

function addZoneControl(document, key, zone, className = 'js-tog') {
  let container = document.getElementById('z-' + zone);
  if (!container) {
    container = document.createElement('div'); container.id = 'z-' + zone;
    container.className = 'zone'; container.dataset.tab = zone;
    document.body.appendChild(container);
  }
  container.classList.add('zone');
  container.dataset.tab = zone;
  const control = document.createElement('button');
  control.className = className; control.dataset.k = key;
  container.appendChild(control);
  return control;
}
const targetKeys = (app, step) => Array.from(app.stepTargets(step));

test('a selected grouped item highlights its remaining controls without highlighting neighbouring items', () => {
  const { app } = simulator();
  enterTraining(app, '1741', 'upr');
  const heating = app.open().find(s => s.id === 'd2');
  assert.ok(heating);
  app.run.focus = 'd1';
  assert.deepEqual(Array.from(app.gvTargets()), ['komp']);
  app.run.focus = 'd2';
  assert.deepEqual(Array.from(app.gvTargets()), ['otsal', 'otkab']);
  const signature = app.stepTargetSignature(heating);
  assert.equal(app.act('otsal', 0), true);
  assert.ok(app.open().includes(heating));
  assert.deepEqual(Array.from(app.gvTargets()), ['otkab']);
  assert.equal(app.stepKey(heating), 'otkab');
  assert.notEqual(app.stepTargetSignature(heating), signature, 'partial progress changes the render signature');
});

for (const car of ['1741', '1742']) {
  test(car + ' compound shutdown highlights only heaters and breakers that remain on', () => {
    const { app } = simulator();
    enterTraining(app, car, 'otkl');
    app.state.c.otsal = app.state.c.otkab = 2;
    const heatId = car === '1741' ? 'h7' : 'y7';
    advanceTo(app, heatId);
    const heat = app.open().find(s => s.id === heatId);
    assert.deepEqual(targetKeys(app, heat), ['otsal', 'otkab']);
    app.act('otsal', 0);
    assert.deepEqual(targetKeys(app, heat), ['otkab']);
    assert.ok(!app.run.doneIds.has(heatId));
    app.act('otkab', 0);
    assert.ok(app.run.doneIds.has(heatId));
    assert.deepEqual(targetKeys(app, heat), []);

    const breakerKeys = ['brk_rn', 'brk_mk', 'brk_bpn', 'brk_os1', 'brk_os2', 'brk_kal'];
    for (const key of breakerKeys) app.state.c[key] = true;
    const breakerId = car === '1741' ? 'h8' : 'y8';
    advanceTo(app, breakerId);
    const breakers = app.open().find(s => s.id === breakerId);
    for (const [index, key] of breakerKeys.entries()) {
      assert.deepEqual(targetKeys(app, breakers), breakerKeys.slice(index));
      assert.equal(app.act(key, false), true);
      assert.ok(!targetKeys(app, breakers).includes(key), 'completed breaker leaves the highlight set');
    }
    assert.ok(app.run.doneIds.has(breakerId));
    if (car === '1742') {
      app.state.c.a_gab = app.state.c.a_tis = true;
      advanceTo(app, 'y13');
      const lights = app.open().find(s => s.id === 'y13');
      assert.deepEqual(targetKeys(app, lights), ['a_gab', 'a_tis']);
      app.act('a_gab', false);
      assert.deepEqual(targetKeys(app, lights), ['a_tis']);
      assert.ok(!app.run.doneIds.has('y13'));
      app.act('a_tis', false);
      assert.ok(app.run.doneIds.has('y13'));
    }
    assert.equal(app.run.err, 0);
  });

  test(car + ' cabin follows a changed remaining control even when the checklist item stays the same', () => {
    const { app, document } = simulator();
    const second = car === '1741' ? 'fary' : 'avar';
    addZoneControl(document, 'cabl', 'pult');
    addZoneControl(document, second, car === '1741' ? 'pult' : 'mon');
    enterTraining(app, car, 'otkl');
    Object.assign(app.state.c, app.pultOff, { cabl: true, [second]: car === '1741' ? 1 : true });
    const id = car === '1741' ? 'h10' : 'y10';
    advanceTo(app, id);
    app.GV.on = true; app.gvSync(); app.gvRender(true);
    assert.equal(app.GV.cur, car === '1741' ? 'pult' : 'L:pult');
    assert.equal(app.GV.lastF, id);
    app.act('cabl', false); app.gvRender(false);
    assert.equal(app.GV.lastF, id, 'the checklist item has not advanced');
    assert.equal(app.GV.lastK, second);
    assert.equal(app.GV.cur, car === '1741' ? 'right' : 'L:mon', 'follow the newly remaining control');
    assert.equal(app.run.focus, id, 'keep the explicitly selected item');
  });

  test(car + ' cabin preserves an explicitly opened schematic while its next control remains in that zone', () => {
    const { app, document } = simulator();
    addZoneControl(document, 'cabl', 'pult');
    addZoneControl(document, 'fary', 'pult');
    enterTraining(app, car, 'otkl');
    Object.assign(app.state.c, app.pultOff, { cabl: true, fary: car === '1741' ? 1 : true });
    advanceTo(app, car === '1741' ? 'h10' : 'y10');
    app.GV.on = true; app.gvSync(); app.gvShow('L:pult'); app.gvRender(true);
    const panel = document.getElementById('gvStage').firstChild;
    app.act('cabl', false); app.gvRender(false);
    assert.equal(app.GV.cur, 'L:pult');
    assert.equal(document.getElementById('gvStage').firstChild, panel);
    assert.equal(app.GV.lastK, 'fary');
  });

  test(car + ' every pantograph action points to the correct raise or lower control', () => {
    const cases = car === '1741'
      ? [['vvaux', 'b1', 'up'], ['sil', 'f2', 'up'], ['upr', 'd3', 'down'], ['otkl', 'h9', 'down']]
      : [['v42', 'k9', 'up'], ['pusk42', 'p1b', 'up'], ['v42', 'k40', 'down'], ['otkl', 'y9', 'down']];
    for (const [section, id, direction] of cases) {
      const { app, document } = simulator();
      const up = addZoneControl(document, 'rope', 'ctl', 'js-rope');
      const down = addZoneControl(document, 'rope', 'ctl', 'js-set');
      down.dataset.v = '-1';
      enterTraining(app, car, section); advanceTo(app, id);
      const step = app.open().find(s => s.id === id);
      const keys = targetKeys(app, step);
      assert.ok(keys.includes('rope_' + direction), car + ' ' + id);
      assert.ok(!keys.includes('rope_' + (direction === 'up' ? 'down' : 'up')));
      assert.equal(app.targetEl('rope_' + direction), direction === 'up' ? up : down);
      assert.equal(app.targetEl('rope'), direction === 'up' ? up : down, 'legacy rope navigation respects the pending action');
    }
  });

  test(car + ' salon checklist and each passenger signal open the salon in the cabin view', () => {
    const { app, document } = simulator();
    enterTraining(app, car, 'sal');
    app.GV.on = true; app.gvSync(); app.gvRender(true);
    assert.equal(app.state.view, 'salon');
    assert.equal(app.tab, 'car');
    assert.equal(app.GV.cur, 'L:car');
    for (let i = 0; i < 3; i++) {
      app.quizPick('ok'); app.gvRender(false);
      assert.equal(app.GV.cur, 'L:car');
      assert.equal(app.state.view, 'salon');
    }
    const ids = car === '1741' ? ['f8', 'f9', 'f10', 'f10b'] : ['p1g1', 'p1g2', 'p1g3', 'p1g4'];
    for (let i = 1; i <= 4; i++) addZoneControl(document, 'sv' + i, 'car');
    enterTraining(app, car, car === '1741' ? 'sil' : 'pusk42');
    advanceTo(app, ids[0]);
    app.state.view = 'front';
    for (const [index, id] of ids.entries()) {
      app.run.focus = id; app.gvRender(false);
      assert.deepEqual(Array.from(app.gvTargets()), ['sv' + (index + 1)]);
      assert.equal(app.state.view, 'salon', id);
      assert.equal(app.GV.cur, 'L:car', id);
      assert.equal(app.act('sv' + (index + 1), true), true);
      assert.ok(app.run.doneIds.has(id));
    }
  });

  test(car + ' all pending actionable steps expose distinct known targets without changing training state', () => {
    const { app } = simulator();
    enterTraining(app, car);
    const declaredControls = [...html.matchAll(/data-k="([a-zA-Z0-9_]+)"/g)].map(match => match[1]);
    const known = new Set([...Object.keys(app.state.c), ...Object.keys(app.lookv()), ...declaredControls,
      'mon', 'nav_main', 'nav_analog', 'view', 'okrik', 'pos', 'rev', 'cock',
      'rope_up', 'rope_down', 'inf_display', 'sekop_blk', 'sekop_kv', 'sekop_gg',
      'sv1', 'sv2', 'sv3', 'sv4', 'walk_observe']);
    let checked = 0, guard = 0;
    for (let section = 0; section < app.sections.length; section++) {
      while (!app.run.fin && guard++ < 700) {
        for (const step of app.open()) {
          const before = JSON.stringify(app.state);
          const keys = targetKeys(app, step);
          assert.equal(JSON.stringify(app.state), before, 'resolving targets must not perform an action');
          assert.equal(new Set(keys).size, keys.length, step.id + ' targets are distinct');
          if (step.w || step.gv || step.ks || step.targets) {
            assert.ok(keys.length, car + ' ' + step.id + ': active step has no target');
            for (const key of keys) assert.ok(known.has(key), car + ' ' + step.id + ': unregistered target ' + key);
            assert.equal(app.stepKey(step), keys[0]);
            checked++;
          }
        }
        app.stepForward(); app.tick();
      }
      assert.ok(app.run.fin, 'section completed within the iteration limit');
      if (section < app.sections.length - 1) { app.next(); app.resume(); }
    }
    assert.ok(checked > 100, 'audit traversed operational steps across the whole course');
    assert.equal(app.run.err, 0);
  });
}

test('1741 door photo highlights only the action opposite to the current door state', () => {
  const { app } = simulator();
  enterTraining(app, '1741', 'nvaux'); advanceTo(app, 'c12');
  const step = app.open().find(s => s.id === 'c12');
  const view = app.gvView('doors');
  for (let i = 1; i <= 4; i++) {
    const key = 'door' + i;
    assert.ok(targetKeys(app, step).includes(key));
    const matching = view.spots.filter(spot => app.gvSpotMatches(spot, key));
    assert.equal(matching.length, 1);
    assert.equal(matching[0].open, true);
    app.act(key, true);
    assert.ok(!targetKeys(app, step).includes(key));
    const after = view.spots.filter(spot => app.gvSpotMatches(spot, key));
    assert.equal(after.length, 1);
    assert.equal(after[0].open, false);
  }
  assert.deepEqual(targetKeys(app, step), ['doorsclose']);
  app.act('doorsclose', true);
  assert.ok(app.run.doneIds.has('c12'));
});

for (const car of ['1741', '1742']) {
  test(car + ' microphone target follows power, boot, activation and the actual speaking hold', () => {
    const { app } = simulator();
    enterTraining(app, car, car === '1741' ? 'nvaux' : 'v42');
    const id = car === '1741' ? 'c20' : 'k32';
    advanceTo(app, id);
    const step = app.open().find(s => s.id === id);
    assert.equal(app.act('inf_pwr', false), true);
    assert.deepEqual(targetKeys(app, step), ['inf_pwr']);
    assert.equal(app.act('inf_pwr', true), true, 'the highlighted prerequisite is permitted');
    assert.deepEqual(targetKeys(app, step), ['inf_display']);
    app.tick(3);
    assert.deepEqual(targetKeys(app, step), ['mic']);
    app.act('mic', true); app.act('mic', false);
    assert.equal(app.state.mic.st, 1);
    assert.deepEqual(targetKeys(app, step), ['inf_display']);
    app.tick(1.3);
    assert.deepEqual(targetKeys(app, step), ['mic']);
    assert.ok(!app.run.doneIds.has(id), 'activation alone does not complete the microphone test');
    app.act('mic', true); app.tick(1.6); app.act('mic', false);
    assert.ok(app.run.doneIds.has(id));
    assert.equal(app.run.err, 0);
  });
}

test('1741 reverse selection points to and accepts every missing prerequisite first', () => {
  const { app } = simulator();
  enterTraining(app, '1741', 'sil');
  Object.assign(app.state.c, { rev: 0, pedal: false, key: false }); app.state.upr = false;
  advanceTo(app, 'f16');
  const step = app.open().find(s => s.id === 'f16');
  for (const [key, value] of [['pedal', true], ['key', true], ['vklupr', true], ['rev', 1]]) {
    assert.deepEqual(targetKeys(app, step), [key]);
    assert.ok(!app.run.doneIds.has('f16'));
    assert.equal(app.act(key, value), true, 'accept highlighted prerequisite ' + key);
  }
  assert.ok(app.run.doneIds.has('f16'));
  assert.equal(app.run.err, 0);
});

test('1741 on/off checks keep their targets until the requested off or neutral state', () => {
  const { app } = simulator();
  enterTraining(app, '1741', 'nvaux');
  for (const [id, key] of [['c5', 'avar'], ['c10', 'wiper']]) {
    const step = app.open().find(s => s.id === id);
    app.run.focus = id;
    assert.equal(app.act(key, true), true);
    assert.ok(!app.run.doneIds.has(id), 'ON is only half of ' + id);
    assert.deepEqual(Array.from(app.gvTargets()), [key]);
    assert.equal(app.act(key, false), true);
    assert.ok(app.run.doneIds.has(id));
    assert.ok(step);
  }
  app.run.focus = 'c8';
  app.act('povor', 0); app.act('povor', 1); app.act('povor', 2);
  assert.ok(!app.run.doneIds.has('c8'), 'both directions must still be returned to neutral');
  assert.deepEqual(Array.from(app.gvTargets()), ['povor']);
  app.act('povor', 1);
  assert.ok(app.run.doneIds.has('c8'));
  assert.equal(app.run.err, 0);
});

test('1742 В парк selection can restore informator power before selecting a destination', () => {
  const { app } = simulator();
  enterTraining(app, '1742', 'v42'); advanceTo(app, 'k25');
  const step = app.open().find(s => s.id === 'k25');
  app.act('inf_pwr', false);
  assert.deepEqual(targetKeys(app, step), ['inf_pwr']);
  assert.equal(app.act('inf_pwr', true), true);
  assert.deepEqual(targetKeys(app, step), ['inf_display']);
  app.tick(3);
  assert.deepEqual(targetKeys(app, step), ['inf_up', 'inf_dn']);
  assert.ok(!app.run.doneIds.has('k25'));
  assert.equal(app.run.err, 0);
});

// The fixture has no HTML parser. Materialize just the overview zone buttons
// from the actual builder output so the real gvMarks() selector and data-zone
// routing are tested together with gvZoneCount(), rather than in isolation.
function overviewZoneButtons(app, document) {
  app.gvShow('over');
  const box = document.getElementById('gvStage').firstChild;
  const buttons = [];
  for (const match of box.innerHTML.matchAll(/<button\b([^>]*\bclass="gv-zone[^\"]*"[^>]*)>/g)) {
    const attributes = match[1];
    const index = attributes.match(/data-zone="(\d+)"/);
    assert.ok(index, 'each physical overview zone has its own identity');
    const button = document.createElement('button');
    button.className = attributes.match(/class="([^"]*)"/)[1];
    button.dataset.gv = attributes.match(/data-gv="([^"]*)"/)[1];
    button.dataset.zone = index[1];
    const badge = document.createElement('i'); badge.className = 'dotn';
    button.appendChild(badge); box.appendChild(button); buttons.push(button);
  }
  assert.equal(buttons.length, app.overview.zones.length);
  return buttons;
}

for (const car of ['1741', '1742']) {
  test(car + ' overview marks the physical СЭКОП, ГГ or door block independently of shared navigation routes', () => {
    const { app, document } = simulator();
    enterTraining(app, car, 'kab'); advanceTo(app, 'kb14');
    app.GV.on = true; app.gvSync();
    const buttons = overviewZoneButtons(app, document);
    const assertOnlyZone = (title) => {
      app.markCabin();
      const active = buttons.filter(button => button.classList.contains('hl'));
      assert.equal(active.length, 1, 'one physical block matches the selected step');
      const zone = app.overview.zones[+active[0].dataset.zone];
      assert.equal(zone.t, title);
      assert.ok(Number(active[0].querySelector('.dotn').textContent) > 0);
      for (const button of buttons.filter(button => button !== active[0])) {
        assert.equal(button.querySelector('.dotn').textContent, '', 'unrelated blocks have no badge');
      }
    };
    assertOnlyZone('СЭКОП');
    app.quizPick('ok');
    assert.equal(app.open()[0].id, 'kb15');
    assertOnlyZone('ГГ');
    const sekop = app.overview.zones.find(zone => zone.t === 'СЭКОП');
    const gg = app.overview.zones.find(zone => zone.t === 'ГГ');
    assert.equal(sekop.go, gg.go, 'the regression exercises blocks sharing a destination');

    enterTraining(app, car, car === '1741' ? 'nvaux' : 'v42');
    advanceTo(app, car === '1741' ? 'c12' : 'k33');
    assertOnlyZone(car === '1741' ? 'Двери' : 'Двери и ИСКРА');
    if (car === '1742') {
      assert.equal(sekop.go, app.overview.zones.find(zone => zone.t === 'Двери и ИСКРА').go);
      advanceTo(app, 'k37'); assertOnlyZone('ГГ');
      app.stepForward(); advanceTo(app, 'k38'); assertOnlyZone('СЭКОП');
    }
    app.GV.tg = new Set(['scr_pos']);
    for (const zone of app.overview.zones) assert.equal(app.gvZoneCount(zone), 0, 'pinned position does not light a distant cabin zone');
  });
}

for (const car of ['1741', '1742']) {
  test(car + ' locates and highlights its own СЭКОП block photo without turning an inspection into a power action', () => {
    const { app, document, actions } = simulator();
    enterTraining(app, car, 'kab'); advanceTo(app, 'kb13');
    app.GV.on = true; app.gvSync(); app.bind(); app.gvBind();
    const step = app.open().find(step => step.id === 'kb13');
    const photoId = car === '1741' ? 'sekopmod' : 'sekopmod1742';
    const otherPhotoId = car === '1741' ? 'sekopmod1742' : 'sekopmod';
    assert.equal(app.canLocateStep(step), true);
    assert.equal(app.gvView(otherPhotoId), null, 'the other wagon photo is not part of this cabin');

    app.gvShow('over');
    emit(document.getElementById('bShow'), 'click');
    assert.equal(app.GV.cur, photoId, 'the actual Show button locates the photographed block');
    app.gvShow('over'); app.gvRender(true);
    assert.equal(app.GV.cur, photoId, 'automatic step navigation uses the same wagon-specific photo');
    const photo = app.gvView(photoId);
    assert.equal(document.getElementById('gvStage').querySelector('img').src, 'img/' + photoId + '.jpg');
    app.markCabin();
    const block = photo.spots.find(spot => spot.k === 'sekop_blk');
    assert.ok(block.el.classList.contains('hl'));
    assert.ok(block.el.classList.contains('fo'));
    assert.deepEqual(Array.from(app.GV.tg), ['sekop_blk']);

    const controlsBefore = JSON.stringify(app.state.c), actionCount = actions.length;
    for (const spot of photo.spots) {
      assert.equal(spot.t, 'info', 'the photographed block and switch are inspection references');
      emit(spot.el, 'pointerdown'); emit(spot.el, 'pointerup'); emit(spot.el, 'click');
    }
    assert.ok(!app.run.doneIds.has('kb13'), 'opening the photo or its description is not a checklist confirmation');
    app.quizPick('ok');
    assert.ok(app.run.doneIds.has('kb13'));
    assert.equal(app.open()[0].id, 'kb14');
    assert.equal(JSON.stringify(app.state.c), controlsBefore, 'inspection leaves every control, including СЭКОП power, unchanged');
    assert.equal(actions.length, actionCount, 'neither the photo nor theoretical confirmation applies a control action');
    assert.equal(app.run.err, 0);
  });
}

test('switching wagons removes the previous СЭКОП photograph and routes the inspection to the current wagon', () => {
  const { app, document } = simulator();
  enterTraining(app, '1741', 'kab'); advanceTo(app, 'kb13');
  app.GV.on = true; app.gvSync(); app.gvRender(true);
  assert.equal(app.GV.cur, 'sekopmod');
  let previousPhoto = document.getElementById('gvStage').querySelector('img');
  for (const [car, photoId, otherPhotoId] of [['1742', 'sekopmod1742', 'sekopmod'], ['1741', 'sekopmod', 'sekopmod1742']]) {
    app.setCar(car); app.resume(); app.gvSync(); app.gvRender(false);
    assert.equal(app.gvView(otherPhotoId), null);
    assert.equal(app.GV.cur, 'over', 'switching wagons returns to the new course instead of retaining the old photo');
    assert.equal(previousPhoto.isConnected, false, 'the previous photo DOM has been removed');
    app.start(app.sections.findIndex(section => section.id === 'kab'), true); app.resume();
    advanceTo(app, 'kb13'); app.gvRender(false);
    assert.equal(app.GV.cur, photoId);
    assert.equal(document.getElementById('gvStage').querySelector('img').src, 'img/' + photoId + '.jpg');
    previousPhoto = document.getElementById('gvStage').querySelector('img');
  }
});

test('1741 БПН check enforces the stated minimum of 28 В', () => {
  const { app } = simulator();
  const check = app.sections.find(section => section.id === 'vvaux').steps.find(step => step.id === 'b5').look.ok;
  assert.equal(check({ bpnOn: true, uAB: 27.9 }), false);
  assert.equal(check({ bpnOn: true, uAB: 28 }), true);
  assert.equal(check({ bpnOn: false, uAB: 28 }), false);
});

test('overview navigation opens the selected 1742 lamp or control while retaining 1741 photographs', () => {
  for (const car of ['1741', '1742']) {
    const { app, document } = simulator();
    enterTraining(app, car, 'kab');
    const strip = document.createElement('div'); strip.id = 'strip';
    document.body.appendChild(strip);
    const lamp = document.createElement('button'); lamp.dataset.look = 'lamp_ks';
    strip.appendChild(lamp);
    addZoneControl(document, 'sfary', 'mon', 'js-mom');
    addZoneControl(document, 'vklupr', 'pult', 'js-mom');
    app.GV.on = true; app.gvSync(); app.gvBind();
    const title = car === '1741' ? 'Прав. блок' : 'Правый блок';
    for (const [key, liveView] of [['lamp_ks', 'L:strip'], ['sfary', 'L:mon']]) {
      const buttons = overviewZoneButtons(app, document);
      const button = buttons.find(button => app.overview.zones[+button.dataset.zone].t === title);
      app.GV.tg = new Set([key]);
      emit(button.firstChild, 'click');
      assert.equal(app.GV.cur, car === '1741' ? 'right' : liveView, key + ' opens its actual panel');
    }
    if (car === '1742') {
      const buttons = overviewZoneButtons(app, document);
      const left = buttons.find(button => app.overview.zones[+button.dataset.zone].t === 'Левый блок');
      app.GV.tg = new Set();
      emit(left, 'click');
      assert.equal(app.GV.cur, 'L:pult', 'the left block also has the correct default destination without a target');
    }
  }
});
