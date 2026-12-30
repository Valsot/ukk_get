'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'vklyuchenie', 'index.html'), 'utf8');
const script = html.slice(html.indexOf('const PAL ='), html.indexOf('function uSign('));
// Exercise the actual SVG builders and joint updates without a browser.
const context = {
  sv(tag, attrs, parent) {
    const node = { tag, attrs, children: [], setAttribute(k, v) { attrs[k] = v; } };
    if (parent) parent.children.push(node);
    return node;
  },
};
vm.runInNewContext(script, context);

function position(head) {
  const [, x, y] = head.attrs.transform.match(/^translate\(([.\d]+) ([.\d]+)\)$/);
  return [+x, +y];
}

test('ТПБ keeps one rigid arm with the carriage level and pointing towards the cab', () => {
  const p = context.pantoSide(null, 293, 176, 114);
  let length, prevX = 0, prevY = Infinity;
  for (let i = 0; i <= 20; i++) {
    context.setPantoSide(p, i / 20);
    const { x1, y1, x2, y2 } = p.arm.attrs;
    const [x, y] = position(p.head);
    assert.ok(x > prevX && x < x1 && y < prevY, 'the head rises on an arc towards the pivot');
    assert.equal(x, x2);
    assert.equal(y + 5, y2);
    const current = Math.hypot(x1 - x2, y1 - y2);
    if (!i) length = current;
    assert.ok(Math.abs(current - length) < 1e-8);
    const angle = Math.atan2(y1 - y2, x1 - x2) * 180 / Math.PI;
    if (!i) assert.ok(angle > 4 && angle < 6);
    if (i === 20) assert.ok(angle > 51 && angle < 54);
    prevX = x;
    prevY = y;
  }
});

test('ТПБ reaches the wire only when raised and retracts reproducibly in both projections', () => {
  for (const [p, update] of [
    [context.pantoSide(null, 293, 176, 114), context.setPantoSide],
    [context.pantoEnd(null, 180, 68, 60, 12), context.setPantoEnd],
  ]) {
    update(p, 0);
    const folded = position(p.head);
    for (const tp of [0, 0.1, 0.5, 0.99, 1, 0.5, 0]) {
      update(p, tp);
      const gap = position(p.head)[1] - 1.2 - (p.wire + 0.8);
      if (tp === 1) assert.ok(Math.abs(gap) < 1e-8);
      else assert.ok(gap > 0);
    }
    assert.deepEqual(position(p.head), folded);
  }
});
