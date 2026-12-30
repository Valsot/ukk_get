const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../vklyuchenie/index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(script, 'The trainer inline script must exist');

const sandbox = {
  document: {
    readyState: 'loading',
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
  },
  window: {
    matchMedia() { return { matches: false }; },
    addEventListener() {},
  },
  localStorage: { getItem() { return null; } },
  setTimeout,
  clearTimeout,
  requestAnimationFrame() {},
};

const bootstrap = "if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();";
assert.ok(script[1].includes(bootstrap), 'The trainer bootstrap must be found before inspecting its scenario');

vm.runInNewContext(script[1].replace(bootstrap, `
  globalThis.bagSnapshot = JSON.stringify({
    sections: [SECTIONS_1741, SECTIONS_1742].map(sections => {
      const section = sections.find(item => item.id === 'sum');
      return {
        title: section.title,
        short: section.short,
        about: section.about,
        steps: section.steps.map(step => ({
          id: step.id, no: step.no, t: step.t, h: step.h, see: step.see,
          chk: step.chk,
          interactive: ['w', 'gv', 'exp', 'look', 'done', 'auto'].some(key => key in step),
        })),
      };
    }),
    hasRecorderOverride: Object.prototype.hasOwnProperty.call(TXTC, 's19'),
    commonText: [TXTC.sec.sum, ...Object.entries(TXTC)
      .filter(([key]) => /^s\\d+$/.test(key)).map(([, value]) => value)],
  });
`), sandbox, { timeout: 1000 });

const snapshot = JSON.parse(sandbox.bagSnapshot);
const expectedIds = [
  's1', 's2', 's3', 's4', 's6', 's7', 's8', 's9', 's10', 's11',
  's12', 's13', 's15', 's16', 's17', 's18', 's20', 's21', 's22', 's23',
];

test('Both wagons use the renamed 20-item checklist with stable IDs and numbers', () => {
  for (const section of snapshot.sections) {
    assert.equal(section.title, 'Что взять из ручечной');
    assert.equal(section.short, '1. Что взять из ручечной');
    assert.deepEqual(section.steps.map(step => step.id), expectedIds);
    assert.equal(new Set(section.steps.map(step => step.id)).size, 20);
    for (const step of section.steps) assert.equal(step.no, Number(step.id.slice(1)));
  }
  assert.deepEqual(snapshot.sections[0], snapshot.sections[1]);
});

test('The removable recorder is absent from both displayed steps and common text overrides', () => {
  assert.equal(snapshot.hasRecorderOverride, false);
  assert.doesNotMatch(JSON.stringify(snapshot), /видеорегистратор|при[её]мка сумки/i);
});

test('Route documents are present once and remain theoretical confirmations', () => {
  for (const section of snapshot.sections) {
    const steps = section.steps;
    assert.equal(steps.filter(step => /расписание/i.test(step.t)).length, 1);
    assert.match(steps.find(step => step.id === 's20').t, /Путевой лист/);
    assert.match(steps.find(step => step.id === 's21').t, /Схема маршрута/);
    assert.match(steps.find(step => step.id === 's22').h, /в салоне и на двери в кабину/);
    assert.match(steps.find(step => step.id === 's23').h, /пластиковую табличку с номером маршрута и основными пунктами следования/);
    assert.match(section.about, /теоретическая проверка/);
    for (const step of steps) {
      assert.equal(step.chk, true, `${step.id} must use checklist confirmation`);
      assert.equal(step.interactive, false, `${step.id} must not require a simulated control or document data`);
    }
  }
});
