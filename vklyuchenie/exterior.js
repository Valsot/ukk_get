// Внешний осмотр. Координаты даны внутри одного вида (x, y, ширина, высота).
// На листе шириной 1536 две проекции. Высота зависит от положения ТПБ.
(() => {
  'use strict';
  const views = {
    front: { title: 'Спереди', sheet: 'ends', x: 0, y: 0, w: 768, h: 1024 },
    rear:  { title: 'Сзади', sheet: 'ends', x: 768, y: 0, w: 768, h: 1024 },
    side:  { title: 'Правый борт', sheet: 'sides', x: 0, y: 0, w: 1536, h: 512 },
    left:  { title: 'Левый борт', sheet: 'sides', x: 0, y: 512, w: 1536, h: 512 }
  };
  // Обводим только видимые снаружи узлы. Для парных приборов — две рамки.
  const regions = {
    '1741': {
      front: {
        l12: [[235,377,370,296]], l13: [[288,469,165,233]], l14: [[163,330,499,619]],
        l15: [[267,680,51,43],[521,680,52,43]], l16: [[203,342,42,49],[589,342,44,49]],
        l17: [[245,746,96,67],[500,746,98,67]], l18: [[372,746,97,54]],
        l19: [[193,797,451,75]], l22: [[232,879,231,76]]
      },
      side: {
        r1: [[253,425,285,79],[963,425,273,79]], r2: [[1390,209,94,117]],
        r3: [[243,189,991,172]], r4: [[79,217,161,274],[1236,217,106,274]],
        r6: [[259,432,45,41],[483,432,45,41],[970,432,44,41],[1187,432,45,41]],
        r7: [[1213,354,43,40]], r10: [[1156,302,68,46]],
        bogies: [[257,423,280,85],[964,423,275,85]]
      },
      rear: {
        z1: [[167,396,395,287]], z2: [[161,303,412,113]], z3: [[213,605,128,74]],
        z4: [[398,571,104,97]], z5: [[320,693,91,55]],
        z6: [[151,710,54,56],[515,710,53,56]], z7: [[175,297,44,47],[509,297,46,47]],
        z8: [[226,675,81,48],[416,675,81,48]], z9: [[260,714,49,48],[416,714,49,48]],
        z10: [[128,804,466,80]], z12: [[476,872,56,54]], z13: [[172,880,230,61]]
      },
      left: {
        v1: [[159,163,1325,196]], v2: [[356,413,44,42],[567,413,45,42],[1036,413,45,42],[1264,413,45,42]],
        v4: [[340,338,45,40]], v5: [[53,187,129,114]]
      }
    },
    '1742': {
      front: {
        l11: [[217,335,373,80]], l12: [[219,398,368,301]], l13: [[276,548,166,178]],
        l14: [[158,309,491,635]], l15: [[211,679,53,49],[549,679,53,49]],
        l16: [[253,711,49,47],[511,711,49,47]], l17: [[218,742,68,67],[528,742,68,67]],
        l18: [[450,776,89,48]], l19: [[183,816,453,77]], l22: [[225,881,196,63]]
      },
      side: {
        r1: [[222,400,283,74],[931,400,288,74]], r2: [[1405,166,121,129]],
        r3: [[210,170,1009,170]], r4: [[64,193,147,273],[1212,192,119,278]],
        r6: [[231,406,44,42],[453,406,44,42],[942,406,44,42],[1161,406,44,42]],
        r7: [[1172,331,45,43]], r10: [[1138,281,70,44]],
        bogies: [[225,399,341,98],[929,399,292,98]]
      },
      rear: {
        z1: [[163,386,401,316]], z2: [[161,284,411,121]], z3: [[211,591,177,93]],
        z4: [[409,584,115,98]], z5: [[319,699,96,54]],
        z6: [[148,722,53,53],[527,722,55,53]], z7: [[172,281,50,45],[505,281,50,45]],
        z8: [[217,685,86,47],[424,685,85,47]], z9: [[257,723,48,48],[424,723,48,48]],
        z10: [[125,812,475,75]], z11: [[219,872,297,78]], z12: [[503,885,56,53]]
      },
      left: {
        v1: [[116,170,1350,184]], v2: [[267,408,46,43],[499,408,45,43],[1027,410,45,43],[1248,410,45,43]],
        v5: [[9,158,127,137]]
      }
    }
  };

  const el = (id) => document.getElementById(id);
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const pct = (n, d) => 100 * n / d + '%';

  // Проекции исходных деталей TPB00.glb: кадры 0 (up) и 72 (down) из
  // TPB00.anim.json. Единица = 3,02122566 м; начало — опора на крыше,
  // оси лобовой ортографической камеры: -Y, -Z. Кузовные координаты выше
  // от этой разметки не зависят. Канат ниже опоры в общую рамку не включён.
  const collectorBounds = {
    up: {
      l1: [[-0.31773,-0.97538,0.63545,0.97538]],
      l2: [[-0.20852,-0.92218,0.41706,0.92123]],
      l3: [[-0.19414,-0.93621,0.04053,0.12376],[0.15277,-0.93621,0.04136,0.12605],
           [-0.18595,-0.10135,0.03830,0.04272],[0.14761,-0.10131,0.04040,0.04482]],
      l4: [[-0.31773,-0.93201,0.11035,0.11787],[0.20738,-0.93201,0.11035,0.11787]],
      l5: [[-0.20026,-0.97538,0.40051,0.04529]],
      l6: [[-0.20687,-0.88186,0.41373,0.11561]],
      l7: [[-0.20393,-0.87332,0.00766,0.00762],[0.19626,-0.87333,0.00766,0.00762]]
    },
    down: {
      l1: [[-0.31773,-0.23450,0.63547,0.23450]],
      l2: [[-0.20852,-0.18382,0.41706,0.18287]],
      l3: [[-0.19414,-0.19550,0.04649,0.13568],[0.14761,-0.19551,0.04652,0.13568]],
      l4: [[-0.31773,-0.19126,0.11036,0.12324],[0.20738,-0.19128,0.11036,0.12326]],
      l5: [[-0.20026,-0.23450,0.40051,0.05081]],
      l6: [[-0.20687,-0.14349,0.41373,0.13606]],
      l7: [[-0.20393,-0.13361,0.00766,0.01473],[0.19626,-0.13372,0.00766,0.01473]]
    }
  };

  // l2: основание, трубы ТПБ00-4, насадки и рычаги рамы;
  // l3: все восемь шунтов ТПБ00-030 / 21Э03-07 (совпадающие проекции объединены);
  // l4: рога ТПБ00-136; l5: вставки ТПБ00-105 обеих лыж;
  // l6: каретка ТПБ00-014; l7: её пружины ТПБ00-90, не подъёмные пружины у опоры.
  function collectorBoxes(car, up, key) {
    const bounds = collectorBounds[up ? 'up' : 'down'][key];
    if (!bounds) return;
    const [x, roof, length] = car === '1741' ? [414, 339, 576.45] : [404, 325, 569.20];
    const offset = up ? 320 : -128;
    const pad = key === 'l1' || key === 'l7' ? 8 : 6;
    return bounds.map(([u, v, w, h]) =>
      [x + u * length - pad, roof + offset + v * length - pad, w * length + 2 * pad, h * length + 2 * pad]);
  }

  function frameFor(car, side, up, key) {
    const base = views[side], ends = base.sheet === 'ends';
    const offset = ends ? (up ? 320 : -128) : (up ? 176 : -16);
    const view = { ...base, h: base.h + offset, y: base.y ? base.y + offset : 0 };
    const url = 'img/exterior/' + car + '-' + base.sheet + (up ? '-up' : '') + '.webp';
    const boxes = (side === 'front' && collectorBoxes(car, up, key)) ||
      (regions[car][side][key] || []).map(([x, y, w, h]) => [x, y + offset, w, h]);
    return { url, view, boxes, title: 'Вагон ' + car + ' · ' + base.title + ' · ТПБ ' + (up ? 'поднят' : 'опущен') };
  }

  function fillPlate(plate, url, view, boxes, onError) {
    plate.style.setProperty('--ratio', view.w / view.h);
    let img = plate.firstElementChild;
    if (!img || img.getAttribute('src') !== url || (img.complete && !img.naturalWidth)) {
      img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.onerror = () => { if (plate.firstElementChild === img) onError(); };
      plate.replaceChildren(img);
      img.src = url;
    }
    Object.assign(img.style, {
      width: pct(1536, view.w), height: view.sheet === 'ends' ? '100%' : '200%',
      left: pct(-view.x, view.w), top: pct(-view.y, view.h)
    });
    while (plate.lastElementChild !== img) plate.lastElementChild.remove();
    for (const [x, y, w, h] of boxes) {
      const mark = document.createElement('span');
      mark.className = 'ex-mark';
      Object.assign(mark.style, {
        left: pct(x, view.w), top: pct(y, view.h), width: pct(w, view.w), height: pct(h, view.h)
      });
      plate.appendChild(mark);
    }
  }

  window.createExterior = function () {
    const scene = el('exScene'), mode = el('exMode'), real = el('exReal'), live = el('exLive');
    const dialog = el('exDialog'), opener = el('exOpen');
    const zoom = createZoom(dialog);
    const down = el('exDown'), up = el('exUp');
    let car, side, section, trainingMode, item, preference = null, current, position, example = null;
    const close = () => { if (dialog.open) dialog.close(); };

    function draw() {
      close();
      const view = views[side];
      const inspection = trainingMode !== 'free' && !!views[section.view];
      const forcedLive = !view || position === 'moving' ||
        (trainingMode !== 'free' && (section.id === 'sil' || section.liveExterior === true));
      const byDefault = inspection || (trainingMode === 'learn' && ['sum', 'kab'].includes(section.id));
      const show = !forcedLive && (preference ?? byDefault);
      el('exNumber').textContent = car;
      mode.hidden = forcedLive;
      scene.hidden = !show;
      for (const button of [real, live]) {
        const selected = button === real ? show : !show;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      if (!show) return;
      const raised = example ?? (position === 'up');
      el('exPose').hidden = trainingMode === 'exam';
      for (const button of [down, up]) {
        const selected = button === up ? raised : !raised;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      const guide = inspection && trainingMode === 'learn' && side === section.view && item;
      const key = guide && (section.id === 'tel' ? 'bogies' : item.id);
      current = frameFor(car, side, raised, key);
      const { title, url, boxes } = current;
      let caption = 'Вид по фотографиям. Нажми на вагон, чтобы увеличить.';
      if (raised !== (position === 'up')) caption = 'Справочный вид. Положение ТПБ в тренажёре не изменилось.';
      else if (key === 'bogies') caption = 'Тележки показаны снаружи. Для осмотра скрытых узлов поднимают фальшборт.';
      else if (key === 'l1') caption = 'При приёмке ТПБ должен быть опущен. Для сравнения можно сменить рисунок.';
      else if (boxes.length) caption = 'Выделена зона осмотра. Нажми на изображение, чтобы приблизить.';
      else if (!inspection && !byDefault) caption = 'Справочный вид. Двери и огни меняются на схеме.';
      el('exCaption').textContent = caption;
      opener.setAttribute('aria-label', 'Увеличить. ' + title);
      fillPlate(el('exPlate'), url, current.view, boxes, fallback);
    }
    function fallback() {
      preference = false;
      draw();
    }
    real.addEventListener('click', () => { preference = true; draw(); });
    live.addEventListener('click', fallback);
    // Справочная иллюстрация не меняет положение механизма или результаты проверки.
    down.addEventListener('click', () => { example = false; draw(); });
    up.addEventListener('click', () => { example = true; draw(); });
    opener.addEventListener('click', () => {
      if (scene.hidden || !current) return;
      if (typeof dialog.showModal !== 'function') { window.open(current.url, '_blank', 'noopener'); return; }
      zoom.open(current, fallback);
    });
    return {
      get showing() { return !scene.hidden; },
      reset() { preference = null; example = null; section = null; close(); },
      update(number, direction, modeName, sec, step, tp) {
        const pose = tp >= 1 ? 'up' : tp > 0 ? 'moving' : 'down';
        // renderCar вызывается на каждом кадре. Перестраиваем только при смене ракурса или шага.
        const newSection = car !== number || section !== sec || trainingMode !== modeName;
        if (!newSection && side === direction && item === step && pose === position) return;
        if (newSection) preference = null;
        if (newSection || pose !== position || item !== step) example = null;
        car = number; side = direction; section = sec; item = step; trainingMode = modeName; position = pose;
        draw();
      }
    };
  }

  // Координаты увеличенного вида — в пикселях панели. Зум привязан к точке под пальцами.
  function createZoom(dialog) {
    const surface = el('exSurface'), detail = el('exDetail'), fingers = new Map();
    const less = el('exLess'), more = el('exMore'), part = el('exPart');
    let view, boxes, fit, zoom, x, y;
    function paint() {
      const w = view.w * fit * zoom, h = view.h * fit * zoom;
      const limit = (pos, size, area) => size <= area ? (area - size) / 2 : clamp(pos, area - size, 0);
      x = limit(x, w, surface.clientWidth);
      y = limit(y, h, surface.clientHeight);
      Object.assign(detail.style, { width: w + 'px', height: h + 'px', transform: 'translate(' + x + 'px,' + y + 'px)' });
      el('exScale').textContent = Math.round(100 * zoom) + '%';
      less.disabled = zoom <= 1;
      more.disabled = zoom >= 6;
    }
    function fitView(focus) {
      const w = surface.clientWidth, h = surface.clientHeight;
      fit = Math.min(w / view.w, h / view.h);
      zoom = 1; x = 0; y = 0;
      if (focus && boxes.length) {
        const a = Math.min(...boxes.map(b => b[0])), b = Math.min(...boxes.map(b => b[1]));
        const c = Math.max(...boxes.map(b => b[0] + b[2])), d = Math.max(...boxes.map(b => b[1] + b[3]));
        zoom = clamp(0.78 * Math.min(w / (c - a), h / (d - b)) / fit, 1, 6);
        x = w / 2 - (a + c) / 2 * fit * zoom;
        y = h / 2 - (b + d) / 2 * fit * zoom;
      }
      paint();
    }
    function magnify(ratio, cx = surface.clientWidth / 2, cy = surface.clientHeight / 2) {
      const z = clamp(zoom * ratio, 1, 6);
      x = cx - (cx - x) * z / zoom;
      y = cy - (cy - y) * z / zoom;
      zoom = z;
      paint();
    }
    function point(e) {
      const r = surface.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function gesture() {
      const [p, q = p] = fingers.values();
      return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, span: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)) };
    }
    surface.addEventListener('pointerdown', e => {
      if (e.button !== 0 || fingers.size >= 2) return;
      surface.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, point(e));
    });
    surface.addEventListener('pointermove', e => {
      if (!fingers.has(e.pointerId)) return;
      const prev = gesture();
      fingers.set(e.pointerId, point(e));
      const next = gesture();
      x += next.x - prev.x; y += next.y - prev.y;
      magnify(next.span / prev.span, next.x, next.y);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      surface.addEventListener(type, e => fingers.delete(e.pointerId));
    }
    surface.addEventListener('wheel', e => {
      e.preventDefault();
      const p = point(e);
      magnify(e.deltaY < 0 ? 1.2 : 1 / 1.2, p.x, p.y);
    }, { passive: false });
    surface.addEventListener('dblclick', e => {
      const p = point(e);
      if (zoom > 1) fitView(false); else magnify(2.5, p.x, p.y);
    });
    dialog.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') magnify(1.5);
      else if (e.key === '-') magnify(1 / 1.5);
      else if (e.key === '0') fitView(false);
      else if (e.key === 'ArrowLeft') x += 65;
      else if (e.key === 'ArrowRight') x -= 65;
      else if (e.key === 'ArrowUp') y += 65;
      else if (e.key === 'ArrowDown') y -= 65;
      else return;
      e.preventDefault();
      paint();
    });
    less.addEventListener('click', () => magnify(1 / 1.5));
    more.addEventListener('click', () => magnify(1.5));
    el('exReset').addEventListener('click', () => fitView(false));
    part.addEventListener('click', () => fitView(true));
    el('exClose').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => fingers.clear());
    window.addEventListener('resize', () => { if (dialog.open) fitView(false); });
    return {
      open(data, onError) {
        view = data.view; boxes = data.boxes;
        el('exTitle').textContent = data.title;
        part.hidden = !boxes.length;
        fillPlate(detail, data.url, view, boxes, () => { if (dialog.open) onError(); });
        dialog.showModal();
        fitView(true);
      }
    };
  }
})();
