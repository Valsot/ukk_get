'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'vklyuchenie');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(dir, 'exterior.js'), 'utf8');

// Only the DOM operations used by the viewer. Keep the actual button handlers,
// image selection, marker placement and zoom calculations from exterior.js.
function element() {
  const handlers = {};
  return {
    children: [], hidden: false, open: false, classList: { toggle() {} },
    style: { setProperty(name, value) { this[name] = String(value); } },
    setAttribute(name, value) { this[name] = String(value); },
    getAttribute(name) { return this[name] ?? null; },
    addEventListener(type, fn) { handlers[type] = fn; },
    click() { handlers.click(); },
    showModal() { this.open = true; },
    close() { this.open = false; handlers.close(); },
    get firstElementChild() { return this.children[0]; },
    get lastElementChild() { return this.children.at(-1); },
    appendChild(child) { child.parent = this; this.children.push(child); },
    replaceChildren(child) { this.children = []; this.appendChild(child); },
    remove() { this.parent.children = this.parent.children.filter(c => c !== this); },
  };
}

function viewer() {
  const ui = Object.fromEntries([...html.matchAll(/id="(ex[A-Z]\w*)"/g)].map(([, id]) => [id, element()]));
  Object.assign(ui.exSurface, { clientWidth: 360, clientHeight: 640 });
  const document = { getElementById: id => ui[id], createElement: element };
  const window = element();
  vm.runInNewContext(script, { document, window }, { filename: 'exterior.js' });
  return { ...ui, app: window.createExterior() };
}

const front = { id: 'lob', view: 'front' }, first = { id: 'l1' };
const marks = plate => plate.children.filter(c => c.className === 'ex-mark');
const fail = img => {
  Object.assign(img, { complete: true, naturalWidth: 0 });
  img.onerror();
};

for (const car of ['1741', '1742']) {
  test(car + ' crops all four views in both poses and keeps body markers on their targets', () => {
    const { app, exPlate, exNumber, exUp, exDown } = viewer();
    for (const [view, id, step, left, top] of [
      ['front', 'lob', 'l18', '0%', '0%'], ['rear', 'zad', 'z5', '-100%', '0%'],
      ['side', 'prav', 'r2', '0%', '0%'], ['left', 'lev', 'v5', '0%', '-100%'],
    ]) {
      app.update(car, view, 'learn', { id, view }, { id: step }, 0);
      assert.equal(exNumber.textContent, car);
      const end = view === 'front' || view === 'rear';
      const width = end ? 768 : 1536;
      const distances = [];
      for (const raised of [false, true]) {
        if (raised) exUp.click();
        const height = end ? (raised ? 1200 : 896) : (raised ? 640 : 496);
        const img = exPlate.firstElementChild;
        const sheet = end ? 'ends' : 'sides';
        assert.equal(img.src, 'img/exterior/' + car + '-' + sheet + (raised ? '-up' : '') + '.webp');
        assert.ok(fs.existsSync(path.join(dir, img.src)), img.src);
        assert.equal(+exPlate.style['--ratio'], width / height);
        assert.deepEqual([img.style.left, img.style.top], [left, top]);
        assert.deepEqual([img.style.width, img.style.height], end ? ['200%', '100%'] : ['100%', '200%']);
        assert.equal(marks(exPlate).length, 1);
        distances.push(height * (1 - parseFloat(marks(exPlate)[0].style.top) / 100));
      }
      assert.ok(Math.abs(distances[0] - distances[1]) < 1e-6, 'same distance from lower edge');
      exDown.click();
      assert.doesNotMatch(exPlate.firstElementChild.src, /-up/);
    }
  });

  test(car + ' resets the illustrated pose on the next step and follows simulator motion', () => {
    const { app, exPlate, exPose, exUp, exDown, exMode, exCaption } = viewer();
    const update = (tp, step = first, view = 'front') => app.update(car, view, 'learn', front, step, tp);
    update(0);
    assert.equal(exPose.hidden, false);
    assert.equal(exDown.getAttribute('aria-pressed'), 'true');
    const low = parseFloat(marks(exPlate)[0].style.height);
    exUp.click();
    assert.match(exCaption.textContent, /Справочный вид/);
    assert.ok(parseFloat(marks(exPlate)[0].style.height) > low);
    update(0, first, 'side');
    assert.match(exPlate.firstElementChild.src, /sides-up/);
    assert.equal(marks(exPlate).length, 0);
    update(0, { id: 'l4' });
    assert.equal(exDown.getAttribute('aria-pressed'), 'true');
    assert.equal(marks(exPlate).length, 2, 'left and right horns');
    update(0.5);
    assert.equal(app.showing, false);
    assert.equal(exMode.hidden, true);
    update(1);
    assert.equal(app.showing, true);
    assert.equal(exUp.getAttribute('aria-pressed'), 'true');
    exDown.click();
    update(1, { id: 'l2' });
    assert.equal(exUp.getAttribute('aria-pressed'), 'true');
  });

  test(car + ' zoom follows the selected detail, while exams hide controls and markers', () => {
    const ui = viewer();
    const { app, exDialog, exPlate, exDetail, exPart, exScale } = ui;
    const step = { id: 'l5' };
    app.update(car, 'front', 'learn', front, step, 0);
    ui.exOpen.click();
    assert.equal(exDialog.open, true);
    assert.equal(exDetail.firstElementChild.src, exPlate.firstElementChild.src);
    assert.equal(marks(exDetail).length, 1);
    assert.ok(parseInt(exScale.textContent) > 100);
    ui.exReset.click();
    assert.equal(exScale.textContent, '100%');
    ui.exMore.click();
    assert.equal(exScale.textContent, '150%');
    ui.exLess.click();
    exPart.click();
    assert.ok(parseInt(exScale.textContent) > 100);
    app.update(car, 'front', 'learn', front, step, 0);
    assert.equal(exDialog.open, true, 'redrawing the same frame preserves zoom');
    app.update(car, 'front', 'exam', front, step, 0);
    assert.equal(exDialog.open, false);
    assert.equal(ui.exPose.hidden, true);
    assert.equal(marks(exPlate).length, 0);
    ui.exOpen.click();
    assert.equal(marks(exDetail).length, 0);
    assert.equal(exPart.hidden, true);
    assert.equal(exScale.textContent, '100%');
  });
}

test('image errors fall back to the schematic and the inspection can be retried', () => {
  const { app, exPlate, exOpen, exReal, exDialog, exDetail } = viewer();
  app.update('1741', 'front', 'learn', front, first, 0);
  const img = exPlate.firstElementChild;
  fail(img);
  assert.equal(app.showing, false);
  exReal.click();
  assert.equal(app.showing, true);
  assert.notEqual(exPlate.firstElementChild, img);
  exOpen.click();
  const zoomed = exDetail.firstElementChild;
  fail(zoomed);
  assert.equal(exDialog.open, false);
  assert.equal(app.showing, false);
  exReal.click();
  exOpen.click();
  assert.notEqual(exDetail.firstElementChild, zoomed);
  assert.equal(exDetail.firstElementChild.src, img.src);
});

test('late failures in a previous view or a closed dialog leave the active view intact', () => {
  const { app, exPlate, exOpen, exClose, exDetail } = viewer();
  app.update('1742', 'front', 'learn', front, first, 0);
  const img = exPlate.firstElementChild;
  exOpen.click();
  exClose.click();
  app.update('1742', 'left', 'learn', front, first, 0);
  fail(img);
  fail(exDetail.firstElementChild);
  assert.equal(app.showing, true);
  assert.match(exPlate.firstElementChild.src, /1742-sides/);
});
