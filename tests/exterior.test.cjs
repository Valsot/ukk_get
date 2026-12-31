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
        const height = end ? (raised ? 1344 : 896) : (raised ? 688 : 496);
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

  test(car + ' keeps the second walk live in learning and exams without changing the first inspection', () => {
    const { app, exMode, exReal, exOpen, exDialog, exPlate } = viewer();
    const walk = { id: 'walk2', view: 'front', liveExterior: true };
    for (const mode of ['learn', 'exam']) {
      app.update(car, 'front', mode, front, first, 0);
      assert.equal(app.showing, true, 'the first inspection still shows the detailed image');
      assert.equal(exMode.hidden, false);
      exOpen.click();
      assert.equal(exDialog.open, true);

      app.update(car, 'front', mode, walk, { id: 'walk_front' }, 0);
      assert.equal(app.showing, false, 'the second walk exposes the working schematic');
      assert.equal(exMode.hidden, true);
      assert.equal(exDialog.open, false, 'an earlier enlarged static image is closed');
      exReal.click();
      exOpen.click();
      assert.equal(app.showing, false, 'the image button cannot hide the live lights');
      assert.equal(exDialog.open, false, 'the static image cannot be opened over the walk');

      app.update(car, 'left', mode, walk, { id: 'walk_left' }, 0);
      assert.equal(app.showing, false, 'changing sides preserves live observation');
      app.update(car, 'front', mode, front, first, 0);
      assert.equal(app.showing, true, 'returning to the first inspection restores its image');
      assert.match(exPlate.firstElementChild.src, new RegExp(car + '-ends\\.webp$'));
    }

    app.update(car, 'front', 'free', walk, first, 0);
    assert.equal(exMode.hidden, false, 'free practice retains the image selector');
    exReal.click();
    assert.equal(app.showing, true, 'free practice can choose the static reference');

    app.update(car, 'front', 'learn', { id: 'sil' }, first, 0);
    assert.equal(app.showing, false, 'the existing live power-circuit section is unchanged');
    assert.equal(exMode.hidden, true);
  });

  test(car + ' keeps the original TPB00 parts aligned in both illustrated poses', () => {
    const { app, exPlate } = viewer();
    const [mountX, mountY, length] = car === '1741' ? [414, 339, 576.45] : [404, 325, 569.20];
    const poses = [];
    const contains = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    const centre = r => [r.x + r.w / 2, r.y + r.h / 2];
    for (const raised of [false, true]) {
      const height = raised ? 1344 : 896;
      const parts = {};
      for (let i = 1; i <= 7; i++) {
        const key = 'l' + i;
        app.update(car, 'front', 'learn', front, { id: key }, raised ? 1 : 0);
        parts[key] = marks(exPlate).map(mark => ({
          x: parseFloat(mark.style.left) * 768 / 100,
          y: parseFloat(mark.style.top) * height / 100,
          w: parseFloat(mark.style.width) * 768 / 100,
          h: parseFloat(mark.style.height) * height / 100,
        }));
        assert.ok(parts[key].length, key + ' has a target');
        for (const r of parts[key]) {
          assert.ok(r.w > 0 && r.h > 0, key + ' has positive dimensions');
          assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 768 && r.y + r.h <= height,
            key + ' remains inside the cropped front view');
          const whole = parts.l1[0];
          assert.ok(contains(whole, r.x, r.y) && contains(whole, r.x + r.w, r.y + r.h),
            key + ' remains on the collector instead of the tram body');
        }
      }
      const insert = parts.l5[0], carriage = parts.l6[0];
      assert.equal(parts.l5.length, 1, 'both contact inserts overlap in the front projection');
      assert.ok(Math.abs(centre(insert)[0] - mountX) < 1, 'contact insert stays centred');
      for (const key of ['l4', 'l7']) {
        assert.equal(parts[key].length, 2, key + ' has a separate target on each side');
        const [left, right] = parts[key];
        assert.ok(left.x + left.w < mountX && right.x > mountX, key + ' does not cross the centreline');
      }
      assert.ok(centre(parts.l4[0])[0] < insert.x && centre(parts.l4[1])[0] > insert.x + insert.w,
        'curved horns sit outside the contact insert');
      for (const spring of parts.l7) {
        const [x, y] = centre(spring);
        assert.ok(contains(carriage, x, y), 'carriage spring stays at the carriage');
        assert.ok(y > centre(insert)[1], 'carriage spring is below the contact insert');
      }
      // Independent probes measured from source mesh nodes 1704 and 1900
      // (ТПБ00-90), frames 72 and 0. The earlier approximate markers missed
      // these springs, especially in the folded pose. No bbox table is copied.
      const springV = raised ? -0.8695 : -0.1263;
      for (const [i, u] of [-0.2001, 0.2001].entries()) {
        assert.ok(contains(parts.l7[i], mountX + u * length,
          mountY + (raised ? 320 : -128) + springV * length), 'marks the actual TPB00-90 spring');
      }
      assert.equal(parts.l3.length, raised ? 4 : 2,
        'shunts at the upper and lower joints merge only when their folded projections overlap');
      poses.push(parts);
    }
    assert.ok(poses[1].l2[0].h > 3 * poses[0].l2[0].h, 'the structural frame unfolds');
    assert.ok((1344 - centre(poses[1].l5[0])[1]) - (896 - centre(poses[0].l5[0])[1]) > 300,
      'contact insert rises relative to the unchanged body');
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
