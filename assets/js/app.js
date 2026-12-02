/* app.js: renders the mathematics and drives every figure on the page.
   All numbers come from window.SFP_DATA (assets/js/data.js), exported from the
   experiment results of the code repository by tools/export_data.py. */
(function () {
  'use strict';
  var D = window.SFP_DATA, C = window.SFPCharts;
  var S = C.S, H = C.H, parts = C.parts;
  function $(id) { return document.getElementById(id); }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var VERM = 'var(--verm)', COB = 'var(--cobalt)', TEAL = 'var(--teal)', INK = 'var(--ink)', GRAY = 'var(--gray)';

  function safe(name, fn) { try { fn(); } catch (e) { if (window.console) console.error('[' + name + ']', e); } }
  function rng(seed) {
    var s = seed % 2147483647; if (s <= 0) s += 2147483646;
    return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; };
  }
  function gauss(rand) { var u = 1 - rand(), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function sq(x) { return x * x; }
  function seg(id, onChange) {
    var box = $(id), btns = Array.prototype.slice.call(box.querySelectorAll('button'));
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        onChange(b.getAttribute('data-v'));
      });
    });
    return { set: function (v) { btns.forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-v') === v)); }); } };
  }
  function readouts(box, items) {
    box.textContent = '';
    items.forEach(function (it) {
      var d = H('div', null, box), b = H('b', null, d);
      if (Array.isArray(it.v)) C.html(b, it.v); else b.textContent = it.v;
      H('span', null, d, it.t);
    });
  }
  function f2(v) { return parts(v, 2); }
  function sgn(v) { return (v < -0.005 ? '−' : '') + Math.abs(v).toFixed(2); }
  function pct(rho) { return Math.round(parseFloat(rho) * 100) + '%'; }
  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }

  /* ------------------------------------------------------------ mathematics */
  function renderMath() {
    if (!window.renderMathInElement) return;
    window.renderMathInElement(document.body, {
      delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
      macros: {
        '\\What': '\\widehat{W}', '\\Ahat': '\\widehat{A}', '\\Zhat': '\\widehat{Z}',
        '\\Fnorm': '\\left\\|#1\\right\\|_F', '\\opnorm': '\\left\\|#1\\right\\|_2',
        '\\R': '\\mathbb{R}', '\\E': '\\mathbb{E}', '\\rank': '\\operatorname{rank}', '\\tr': '\\operatorname{tr}'
      },
      trust: function (c) { return c.command === '\\htmlClass'; },
      strict: 'ignore',
      throwOnError: false
    });
  }
  var SYM = {
    'sym-eps': 'Relative error after layer l: the error over the clean signal, both measured as total energy over the batch.',
    'sym-dt': 'New residual of layer l: the error it would make on the exact input, times the gating θ, relative to the signal.',
    'sym-alpha': 'Amplification of layer l. Below 1, the relative error inherited from earlier layers shrinks.',
    'sym-theta': 'Activation gating: the share of the error that survives ReLU and pooling. The Lipschitz bound assumes 1.',
    'sym-gamma': 'Worst-case gain: the largest factor by which the compressed layer can stretch any input.',
    'sym-kappa': 'Subspace transmission: the share of that worst case the low-rank layer actually passes. The Lipschitz bound assumes 1.',
    'sym-g': 'Signal gain: how much layer l amplifies the clean activations.'
  };
  function symbols() {
    var tipEl = null;
    function off() { if (tipEl) { tipEl.remove(); tipEl = null; } }
    Object.keys(SYM).forEach(function (cls) {
      Array.prototype.forEach.call(document.getElementsByClassName(cls), function (el) {
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'note');
        el.setAttribute('aria-label', SYM[cls]);
        function on() {
          off();
          tipEl = H('div', 'symtip', document.body, SYM[cls]);
          var r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth;
          tipEl.style.left = Math.max(8, Math.min(r.left + window.scrollX - 20, window.scrollX + vw - tipEl.offsetWidth - 8)) + 'px';
          tipEl.style.top = (r.bottom + window.scrollY + 8) + 'px';
        }
        el.addEventListener('mouseenter', on);
        el.addEventListener('mouseleave', off);
        el.addEventListener('focus', on);
        el.addEventListener('blur', off);
      });
    });
  }

  /* ------------------------------------------------------------ hero chart */
  function hero() {
    var fig = $('hero-fig'), note = $('hero-note');
    var run = D.vgg.runs['0.5'].whitened, n = run.b1.length, lo = 0.04;
    var svg = S('svg', { role: 'img', tabindex: '0', 'aria-label': 'Relative error of VGG-16 by layer, on a log scale. The Lipschitz bound rises from 0.14 at layer 1 to 5.6 times ten to the eleventh at layer 13. The bound of Theorem 1 reaches 1.77 and the measured error 0.53.' }, fig);
    var tip = H('div', 'tip', fig);
    tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true');
    var G = null, hov = null, cur = null, shown = reduce;
    var LG = function (v) { return Math.log10(v); };
    function xs(l) { return G.x0 + (l - 1) / (n - 1) * (G.x1 - G.x0); }
    function ys(v) { return G.y1 - (LG(v) - LG(lo)) / (LG(G.hi) - LG(lo)) * (G.y1 - G.y0); }
    function interp(arr, l) {           // log-linear interpolation between layers
      var i = Math.max(1, Math.min(n - 1, Math.floor(l))), t = l - i;
      return Math.pow(10, LG(arr[i - 1]) * (1 - t) + LG(arr[i]) * t);
    }
    function crossX(v) {                // x where the Lipschitz bound reaches v
      for (var i = 0; i < n - 1; i++) {
        if (run.b1[i + 1] >= v) {
          var t = (LG(v) - LG(run.b1[i])) / (LG(run.b1[i + 1]) - LG(run.b1[i]));
          return xs(i + 1 + Math.max(0, Math.min(1, t)));
        }
      }
      return xs(n);
    }
    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var narrow = W < 600;
      G = { x0: 14, x1: W - (narrow ? 100 : 120), y0: 30, y1: Hh - 30, hi: 3e12 };
      // keep the mass clear of the finding written in the chart's upper-left corner
      if (getComputedStyle(note).position === 'absolute') {
        var fb = fig.getBoundingClientRect(), nb = note.getBoundingClientRect();
        var right = nb.right - fb.left + 24, bottom = nb.bottom - fb.top + 18;
        for (var k = 0; k < 12; k++) {
          var clash = false;
          for (var l = 1; l <= n; l++) {
            if (xs(l) > right + (G.x1 - G.x0) / (n - 1)) break;
            if (ys(run.b1[l - 1]) < bottom) { clash = true; break; }
          }
          if (!clash) break;
          G.hi *= 10;
        }
      }
      var clip = 'hero-clip', mclip = 'hero-mass';
      var defs = S('defs', null, svg);
      var reveal = S('rect', { x: 0, y: 0, width: shown ? W : 0, height: Hh }, S('clipPath', { id: clip }, defs));
      var top = [], bot = [];
      for (var i = 1; i <= n; i++) { top.push(xs(i).toFixed(1) + ',' + ys(run.b1[i - 1]).toFixed(1)); bot.unshift(xs(i).toFixed(1) + ',' + ys(run.b4[i - 1]).toFixed(1)); }
      var massPts = top.concat(bot).join(' ');
      S('polygon', { points: massPts }, S('clipPath', { id: mclip }, defs));
      var decades = [];
      for (var e = 0; Math.pow(10, e) <= G.hi; e += 3) decades.push(e);
      decades.forEach(function (e) {
        S('line', { x1: G.x0, x2: G.x1, y1: ys(Math.pow(10, e)), y2: ys(Math.pow(10, e)), class: 'grid' }, svg);
      });
      var g = S('g', { 'clip-path': 'url(#' + clip + ')' }, svg);
      S('polygon', { points: massPts, fill: VERM }, g);
      var inner = S('g', { 'clip-path': 'url(#' + mclip + ')' }, g);
      decades.forEach(function (e) {
        S('line', { x1: G.x0, x2: G.x1, y1: ys(Math.pow(10, e)), y2: ys(Math.pow(10, e)), stroke: 'var(--on-verm)', 'stroke-opacity': 0.18 }, inner);
      });
      function line(vals, color, w, dash) {
        var d = vals.map(function (v, i) { return (i ? 'L' : 'M') + xs(i + 1).toFixed(1) + ',' + ys(v).toFixed(1); }).join('');
        S('path', { d: d, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-dasharray': dash || null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
      }
      line(run.held, INK, 1.6, '4 4');
      line(run.eps, INK, 2.2);
      line(run.b4, COB, 3.2);
      run.eps.forEach(function (v, i) { C.marker(g, { color: INK, marker: 'circle' }, xs(i + 1), ys(v), 3); });
      // decade labels in the right margin; 10^0 at the left, clear of the end labels
      decades.forEach(function (e) {
        var y = ys(Math.pow(10, e)), atLeft = e === 0;
        var t = S('text', { x: atLeft ? G.x0 + 2 : G.x1 + 10, y: atLeft ? y - 6 : y + 4, class: 'tick' }, svg);
        C.svgText(t, ['10', String(e)]);
      });
      // end labels for the two lines at the foot of the mass
      var ends = [{ v: run.b4[n - 1], t: ' bound' }, { v: run.eps[n - 1], t: ' measured' }];
      var ya = ys(ends[0].v) + 4, yb = ys(ends[1].v) + 4;
      if (yb - ya < 16) { var mid = (ya + yb) / 2; ya = mid - 8; yb = mid + 8; }
      [ya, yb].forEach(function (y, j) {
        var t = S('text', { x: G.x1 + 10, y: y, class: 'lab' }, svg);
        S('tspan', { 'font-weight': 700 }, t).textContent = ends[j].v.toFixed(2);
        S('tspan', null, t).textContent = ends[j].t;
      });
      // the mass names itself: the summit value, written inside the mass where it fits
      var big = narrow ? 24 : 32, need = narrow ? 120 : 170, placed = false;
      for (var vv = 1e9; vv >= 1e2 && !narrow; vv /= 10) {
        var yb1 = ys(vv), yb2 = yb1 + 22;
        var wid = Math.min(G.x1 - crossX(Math.pow(10, LG(vv) + big / ((G.y1 - G.y0) / (LG(G.hi) - LG(lo))))), G.x1 - crossX(vv / 10));
        if (wid > need + 26 && yb2 < ys(run.b4[n - 1]) - 18) {
          var t1 = S('text', { x: G.x1 - 14, y: yb1, 'text-anchor': 'end', class: 'big', style: 'font-size:' + big + 'px;fill:var(--on-verm);stroke:none' }, g);
          C.svgText(t1, ['5.6 × 10', '11']);
          S('text', { x: G.x1 - 14, y: yb2, 'text-anchor': 'end', style: 'font-size:14px;fill:var(--on-verm);stroke:none' }, g).textContent = 'Lipschitz bound at layer 13';
          placed = true;
          break;
        }
      }
      if (!placed) {
        var t2 = S('text', { x: G.x0 + 2, y: G.y0 + 14, class: 'big', style: 'font-size:' + big + 'px' }, svg);
        C.svgText(t2, ['5.6 × 10', '11']);
        S('text', { x: G.x0 + 2, y: G.y0 + 34, class: 'tick' }, svg).textContent = 'Lipschitz bound at layer 13';
      }
      // layer numbers
      for (var l2 = 1; l2 <= n; l2++) {
        if (narrow && l2 % 2 === 0 && l2 !== n) continue;
        S('text', { x: xs(l2), y: G.y1 + 20, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = String(l2);
      }
      hov = S('g', { 'pointer-events': 'none' }, svg);
      var hit = S('rect', { x: G.x0 - 10, y: G.y0, width: G.x1 - G.x0 + 20, height: G.y1 - G.y0 + 24, fill: 'transparent' }, svg);
      hit.addEventListener('pointermove', move);
      hit.addEventListener('pointerdown', move);
      hit.addEventListener('pointerleave', function () { if (document.activeElement !== svg) hide(); });
      if (!shown) {
        shown = true;
        var t0 = null;
        var step = function (ts) {
          if (t0 === null) t0 = ts;
          var p = Math.min(1, (ts - t0) / 1300), ease = 1 - Math.pow(1 - p, 3);
          reveal.setAttribute('width', (W * ease).toFixed(1));
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
      if (cur != null) show(cur);
    }
    function move(ev) {
      var r = svg.getBoundingClientRect(), x = ev.clientX - r.left;
      show(Math.max(1, Math.min(n, Math.round((x - G.x0) / (G.x1 - G.x0) * (n - 1) + 1))));
    }
    function hide() { cur = null; tip.hidden = true; if (hov) while (hov.firstChild) hov.removeChild(hov.firstChild); }
    function show(l) {
      cur = l;
      while (hov.firstChild) hov.removeChild(hov.firstChild);
      var x = xs(l), i = l - 1;
      S('line', { x1: x, x2: x, y1: G.y0, y2: G.y1, class: 'cross' }, hov);
      [[run.b1[i], VERM], [run.b4[i], COB], [run.eps[i], INK]].forEach(function (p) {
        S('circle', { cx: x, cy: ys(p[0]), r: 5.5, fill: p[1], stroke: 'var(--bg)', 'stroke-width': 2 }, hov);
      });
      tip.textContent = '';
      var lay = D.vgg.layers[i];
      H('div', 'tip-h', tip, 'Layer ' + l + ', rank ' + run.rank[i] + ' of ' + lay.N);
      [[run.b1[i], VERM, 'Lipschitz bound, Eq. (1)', true], [run.b4[i], COB, 'bound of Theorem 1'], [run.eps[i], INK, 'measured error'], [run.held[i], INK, 'held-out images', false, '4 4']].forEach(function (r) {
        var row = H('div', 'tip-r', tip);
        C.key(row, { color: r[1], area: r[3], dash: r[4] });
        C.html(H('strong', null, row), parts(r[0], r[0] < 10 ? 2 : 1));
        H('span', null, row, r[2]);
      });
      tip.hidden = false;
      var tw = tip.offsetWidth, W = fig.clientWidth, left = x + 14;
      if (left + tw > W - 2) left = x - 14 - tw;
      tip.style.left = Math.max(2, left) + 'px';
      tip.style.top = Math.max(0, ys(run.b1[i]) - 120) + 'px';
    }
    svg.addEventListener('focus', function () { show(cur || n); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(Math.max(1, Math.min(n, (cur || n) + (e.key === 'ArrowRight' ? 1 : -1)))); }
      else if (e.key === 'Escape') hide();
    });
    var heroObserver = new ResizeObserver(function () { draw(); });
    heroObserver.observe(fig);
    heroObserver.observe(note);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    draw();
  }

  /* ------------------------------------------------------------ error-growth simulator */
  function simulator() {
    var st = { aw: 14.4, af: 0.91, d: 0.17, L: 13, log: true };
    var inAw = $('sim-aw'), inAf = $('sim-af'), inD = $('sim-d'), inL = $('sim-L');
    var series = [
      { name: 'worst-case factor (Lipschitz)', short: 'worst case', color: VERM, width: 2.5, marker: 'square', values: [] },
      { name: 'measured factor (Theorem 1)', short: 'measured', color: COB, width: 2.5, marker: 'circle', values: [] }
    ];
    var chart = null;
    function compute() {
      var x = [], w = [], f = [], ew = 0, ef = 0;
      for (var l = 1; l <= st.L; l++) {
        ew = st.d + (l > 1 ? st.aw * ew : 0);
        ef = st.d + (l > 1 ? st.af * ef : 0);
        x.push(l); w.push(ew); f.push(ef);
      }
      return { x: x, w: w, f: f };
    }
    function update() {
      var c = compute();
      series[0].values = c.w;
      series[1].values = c.f;
      var all = c.w.concat(c.f), mx = Math.max.apply(null, all), mn = Math.min.apply(null, all);
      var y;
      if (st.log) {
        var a = Math.pow(10, Math.floor(Math.log10(mn))), b = Math.pow(10, Math.ceil(Math.log10(mx * 1.02)));
        if (b / a < 100) b = a * 100;
        y = { log: true, min: a, max: b, ticks: C.logTicks(a, b, 7) };
      } else {
        var t = C.niceLinear(0, mx * 1.08, 5);
        y = { log: false, min: 0, max: Math.max(mx * 1.08, t[t.length - 1]), ticks: t };
      }
      var xt = [];
      if (st.L <= 14) for (var i = 1; i <= st.L; i++) xt.push(i);
      else { xt.push(1); for (var j = 5; j <= st.L; j += 5) xt.push(j); }
      var x = { values: c.x, min: 0.6, max: st.L + 0.4, ticks: xt };
      if (!chart) {
        chart = C.lineChart($('sim-fig'), {
          x: x, y: y, series: series, aria: 'Relative error against depth for a worst-case and a measured per-layer factor.',
          tipTitle: function (i) { return 'After layer ' + (i + 1); }
        });
        C.legend($('sim-leg'), series, chart.draw);
      } else chart.update({ x: x, y: y });
      $('sim-aw-v').value = st.aw >= 10 ? st.aw.toFixed(1) : st.aw.toFixed(2);
      $('sim-af-v').value = st.af.toFixed(2);
      $('sim-d-v').value = st.d.toFixed(2);
      $('sim-L-v').value = String(st.L);
      var lim = st.af < 1 ? f2(st.d / (1 - st.af)) : 'none';
      readouts($('sim-out'), [
        { v: parts(c.w[c.w.length - 1], 2), t: 'worst case after ' + st.L + ' layers' },
        { v: parts(c.f[c.f.length - 1], 2), t: 'measured factors after ' + st.L + ' layers' },
        { v: lim, t: st.af < 1 ? 'ceiling for any depth, residual ÷ (1 − factor)' : 'ceiling: the factor is not below 1, so the error keeps growing' }
      ]);
    }
    inAw.addEventListener('input', function () { st.aw = Math.pow(10, parseFloat(inAw.value)); update(); });
    inAf.addEventListener('input', function () { st.af = parseFloat(inAf.value); update(); });
    inD.addEventListener('input', function () { st.d = parseFloat(inD.value); update(); });
    inL.addEventListener('input', function () { st.L = parseInt(inL.value, 10); update(); });
    var scale = seg('sim-scale', function (v) { st.log = v === 'log'; update(); });
    $('sim-reset').addEventListener('click', function () {
      st = { aw: 14.4, af: 0.91, d: 0.17, L: 13, log: st.log };
      inAw.value = Math.log10(14.4); inAf.value = 0.91; inD.value = 0.17; inL.value = 13;
      scale.set(st.log ? 'log' : 'lin');
      update();
    });
    update();
  }

  /* ------------------------------------------------------------ 3D subspace */
  function cube() {
    var fig = $('cube-fig');
    var svg = S('svg', { role: 'img', tabindex: '0', 'aria-label': 'Three-dimensional view of an incoming error, the subspace a layer keeps and the projection of the error on it. Drag or use the arrow keys to turn it.' }, fig);
    var rand = rng(20261202);
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function unit(a) { var l = Math.sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; }
    function randUnit() { return unit([gauss(rand), gauss(rand), gauss(rand)]); }
    function basis() {
      var u = randUnit(), v = randUnit(), c = dot(u, v);
      return [u, unit([v[0] - c * u[0], v[1] - c * u[1], v[2] - c * u[2]])];
    }
    var st = { yaw: -0.62, pitch: 0.42, r: 2, z: unit([0.55, 0.72, 0.42]), b: [[1, 0, 0], [0, 0, 1]], n: 0, sum: 0, busy: false };
    function proj(v) {
      var p = [0, 0, 0];
      for (var k = 0; k < st.r; k++) {
        var q = st.b[k], c = dot(v, q);
        p = [p[0] + c * q[0], p[1] + c * q[1], p[2] + c * q[2]];
      }
      return p;
    }
    function frac() { var p = proj(st.z); return dot(p, p); }
    function view(v) {
      var cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      var x1 = cy * v[0] + sy * v[2], z1 = -sy * v[0] + cy * v[2];
      return [x1, cp * v[1] - sp * z1];
    }
    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var s = Math.min(W, Hh) * 0.36, cx = W / 2, cy = Hh / 2 + 6;
      function P(v) { var q = view(v); return [cx + s * q[0], cy - s * q[1]]; }
      function sc(v, k) { return [v[0] * k, v[1] * k, v[2] * k]; }
      ['e₁', 'e₂', 'e₃'].forEach(function (name, i) {
        var e = [0, 0, 0]; e[i] = 1.25;
        var a = P(sc(e, -1)), b = P(e);
        S('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: GRAY, 'stroke-width': 1 }, svg);
        S('text', { x: b[0] + 4, y: b[1] - 4, class: 'tick' }, svg).textContent = name;
      });
      if (st.r === 2) {
        var u = st.b[0], v = st.b[1], k = 1.18;
        var pts = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(function (c) {
          var p = P([k * (c[0] * u[0] + c[1] * v[0]), k * (c[0] * u[1] + c[1] * v[1]), k * (c[0] * u[2] + c[1] * v[2])]);
          return p[0].toFixed(1) + ',' + p[1].toFixed(1);
        });
        S('polygon', { points: pts.join(' '), fill: COB, 'fill-opacity': 0.13, stroke: COB, 'stroke-opacity': 0.5, 'stroke-width': 1.2 }, svg);
      } else {
        var a1 = P(sc(st.b[0], -1.45)), b1 = P(sc(st.b[0], 1.45));
        S('line', { x1: a1[0], y1: a1[1], x2: b1[0], y2: b1[1], stroke: COB, 'stroke-opacity': 0.4, 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
      }
      var O = P([0, 0, 0]), Z = P(sc(st.z, 1.4)), PZ = P(sc(proj(st.z), 1.4));
      S('line', { x1: Z[0], y1: Z[1], x2: PZ[0], y2: PZ[1], stroke: VERM, 'stroke-width': 2.2, 'stroke-dasharray': '5 4' }, svg);
      arrow(O, PZ, COB, 3.2);
      arrow(O, Z, INK, 2.6);
      S('text', { x: Z[0] + 8, y: Z[1] - 6, class: 'lab', style: 'font-weight:650' }, svg).textContent = 'z';
      S('text', { x: PZ[0] + 8, y: PZ[1] + 16, class: 'lab', style: 'font-weight:650' }, svg).textContent = 'zΠ';
      var f = frac();
      readouts($('cube-out'), [
        { v: Math.round(f * 100) + '%', t: 'of the error energy lies in the subspace' },
        { v: Math.sqrt(f).toFixed(2), t: 'of its size passes the layer, κ̄' },
        { v: st.n ? (st.sum / st.n).toFixed(3) : '–', t: st.n ? 'average energy over ' + st.n + ' random subspaces; r/N = ' + (st.r === 1 ? '1/3' : '2/3') : 'draw random subspaces to compare with r/N = ' + (st.r === 1 ? '1/3' : '2/3') }
      ]);
    }
    function arrow(a, b, color, w) {
      var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 2) return;
      var ux = dx / L, uy = dy / L, hl = Math.min(12, L * 0.4), hw = 5.5;
      var bx = b[0] - ux * hl, by = b[1] - uy * hl;
      S('line', { x1: a[0], y1: a[1], x2: bx, y2: by, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round' }, svg);
      S('path', { d: 'M' + b[0].toFixed(1) + ',' + b[1].toFixed(1) + 'L' + (bx - uy * hw).toFixed(1) + ',' + (by + ux * hw).toFixed(1) + 'L' + (bx + uy * hw).toFixed(1) + ',' + (by - ux * hw).toFixed(1) + 'Z', fill: color }, svg);
    }
    var drag = null;
    svg.addEventListener('pointerdown', function (e) { drag = [e.clientX, e.clientY]; svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      st.yaw += (e.clientX - drag[0]) * 0.011;
      st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch + (e.clientY - drag[1]) * 0.011));
      drag = [e.clientX, e.clientY];
      draw();
    });
    function end() { drag = null; }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('keydown', function (e) {
      var k = e.key, d = 0.12;
      if (k === 'ArrowLeft') st.yaw -= d; else if (k === 'ArrowRight') st.yaw += d;
      else if (k === 'ArrowUp') st.pitch = Math.max(-1.3, st.pitch - d); else if (k === 'ArrowDown') st.pitch = Math.min(1.3, st.pitch + d);
      else return;
      e.preventDefault();
      draw();
    });
    seg('cube-r', function (v) { st.r = parseInt(v, 10); st.n = 0; st.sum = 0; draw(); });
    $('cube-z').addEventListener('click', function () { st.z = randUnit(); st.n = 0; st.sum = 0; draw(); });
    $('cube-s').addEventListener('click', function () { st.b = basis(); draw(); });
    $('cube-run').addEventListener('click', function () {
      if (st.busy) return;
      st.n = 0; st.sum = 0;
      var total = 300;
      if (reduce) {
        for (var i = 0; i < total; i++) { st.b = basis(); st.n++; st.sum += frac(); }
        draw();
        return;
      }
      st.busy = true;
      var tick = function () {
        for (var j = 0; j < 5 && st.n < total; j++) { st.b = basis(); st.n++; st.sum += frac(); }
        draw();
        if (st.n < total) requestAnimationFrame(tick); else st.busy = false;
      };
      requestAnimationFrame(tick);
    });
    var cubeObserver = new ResizeObserver(draw);
    cubeObserver.observe(fig);
    draw();
  }

  /* ------------------------------------------------------------ random subspaces in high dimension */
  function montecarlo() {
    var fig = $('mc-fig');
    var w = D.vgg.runs['0.5'].whitened;
    var PRE = {
      toy: { N: 3, r: 1 },
      c2: { N: D.vgg.layers[1].N, r: w.rank[1], act: sq(w.kbar[1]), best: w.E[1], name: 'conv 2' },
      c9: { N: D.vgg.layers[8].N, r: w.rank[8], act: sq(w.kbar[8]), best: w.E[8], name: 'conv 9' }
    };
    var st = { N: 4608, r: 230, pre: 'c9', seed: 1, draws: [] };
    var inN = $('mc-N'), inR = $('mc-r');
    var svg = S('svg', { role: 'img', 'aria-label': 'Histogram of the share of a fixed error captured by random subspaces, with the share captured by the layer\'s own subspace and by the best possible subspace.' }, fig);
    var tip = H('div', 'tip', fig);
    tip.hidden = true;
    var legendItems = [
      { name: 'share caught by each random subspace', color: COB, area: true },
      { name: 'r/N', color: GRAY, dash: '5 4' },
      { name: 'the layer’s own subspace', color: COB, width: 3 },
      { name: 'the best subspace of that size', color: INK, width: 3 }
    ];
    function sample() {
      var rand = rng(st.seed * 104729 + st.N * 7 + st.r), out = [];
      for (var k = 0; k < 400; k++) {
        var a = 0, b = 0;
        for (var i = 0; i < st.N; i++) { var g = gauss(rand), g2 = g * g; b += g2; if (i < st.r) a += g2; }
        out.push(a / b);
      }
      st.draws = out;
    }
    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh || !st.draws.length) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var P = PRE[st.pre] && PRE[st.pre].act != null && PRE[st.pre].N === st.N && PRE[st.pre].r === st.r ? PRE[st.pre] : null;
      var mx = Math.max.apply(null, st.draws);
      var xmax = Math.min(1, Math.max(mx * 1.15, P ? P.best * 1.12 : 0, st.r / st.N * 2, 0.02));
      var G = { x0: 16, x1: W - 16, y0: P ? 64 : 40, y1: Hh - 30 };
      var xs = function (v) { return G.x0 + v / xmax * (G.x1 - G.x0); };
      var nb = 36, bins = new Array(nb).fill(0);
      st.draws.forEach(function (v) { bins[Math.min(nb - 1, Math.floor(v / xmax * nb))]++; });
      var top = Math.max.apply(null, bins), bw = (G.x1 - G.x0) / nb;
      var ticks = C.niceLinear(0, xmax, W < 520 ? 3 : 5);
      ticks.forEach(function (t) {
        S('line', { x1: xs(t), x2: xs(t), y1: G.y1, y2: G.y1 + 4, class: 'axis' }, svg);
        S('text', { x: xs(t), y: G.y1 + 18, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = t >= 0.1 || t === 0 ? t.toFixed(t >= 0.1 ? 1 : 0) : t.toFixed(t >= 0.01 ? 2 : 3);
      });
      S('line', { x1: G.x0, x2: G.x1, y1: G.y1, y2: G.y1, class: 'axis' }, svg);
      bins.forEach(function (c, i) {
        if (!c) return;
        var h = c / top * (G.y1 - G.y0);
        var rect = S('rect', { x: G.x0 + i * bw + 1, y: G.y1 - h, width: Math.max(1, bw - 2), height: h, rx: 2, fill: COB, 'fill-opacity': 0.42 }, svg);
        rect.addEventListener('pointerenter', function () {
          rect.setAttribute('fill-opacity', 0.7);
          tip.textContent = '';
          H('div', 'tip-h', tip, (i * xmax / nb).toFixed(3) + ' to ' + ((i + 1) * xmax / nb).toFixed(3));
          H('div', null, tip, c + ' of 400 random subspaces');
          tip.hidden = false;
          var left = G.x0 + i * bw + bw + 6;
          if (left + tip.offsetWidth > W) left = G.x0 + i * bw - tip.offsetWidth - 6;
          tip.style.left = Math.max(0, left) + 'px';
          tip.style.top = (G.y1 - h - 10 > G.y0 ? G.y1 - h - 50 : G.y0) + 'px';
        });
        rect.addEventListener('pointerleave', function () { rect.setAttribute('fill-opacity', 0.42); tip.hidden = true; });
      });
      var marks = [{ v: st.r / st.N, color: GRAY, dash: '5 4', text: 'r/N = ' + (st.r / st.N).toFixed(3) }];
      if (P) {
        marks.push({ v: P.act, color: COB, text: 'own subspace ' + P.act.toFixed(3) });
        marks.push({ v: P.best, color: INK, text: 'best ' + P.best.toFixed(2) });
      }
      var lastEnd = -1e9, row = 0;
      marks.forEach(function (m) {
        var x = xs(m.v);
        S('line', { x1: x, x2: x, y1: G.y0 - 6, y2: G.y1, stroke: m.color, 'stroke-width': m.dash ? 1.6 : 3, 'stroke-dasharray': m.dash || null }, svg);
        var anchorEnd = x > W * 0.62;
        var est = m.text.length * 6.8;
        var start = anchorEnd ? x - 6 - est : x + 6;
        row = start < lastEnd + 8 ? row + 1 : 0;
        S('text', { x: anchorEnd ? x - 6 : x + 6, y: 16 + row * 16, 'text-anchor': anchorEnd ? 'end' : 'start', class: 'lab' }, svg).textContent = m.text;
        lastEnd = start + est;
      });
      var mu = mean(st.draws), sd = Math.sqrt(mean(st.draws.map(function (v) { return sq(v - mu); })));
      var items = [
        { v: mu.toFixed(3), t: 'average share caught by 400 random subspaces' },
        { v: (st.r / st.N).toFixed(3), t: 'r/N, the general-position value' },
        { v: sd.toFixed(3), t: 'spread (standard deviation) of the random shares' }
      ];
      if (P) items.push({ v: (P.act / (st.r / st.N)).toFixed(1) + '×', t: 'more than random in VGG-16 ' + P.name + ' (the alignment μ)' });
      readouts($('mc-out'), items);
    }
    function syncInputs() {
      inN.value = Math.log10(st.N).toFixed(4);
      inR.max = String(st.N);
      inR.value = String(st.r);
      $('mc-N-v').value = String(st.N);
      $('mc-r-v').value = String(st.r);
    }
    var pre = seg('mc-preset', function (v) { st.pre = v; st.N = PRE[v].N; st.r = PRE[v].r; syncInputs(); sample(); draw(); });
    inN.addEventListener('input', function () {
      st.N = Math.max(3, Math.round(Math.pow(10, parseFloat(inN.value))));
      st.r = Math.min(st.r, st.N - 1);
      st.pre = null; pre.set('');
      syncInputs(); sample(); draw();
    });
    inR.addEventListener('input', function () {
      st.r = Math.max(1, Math.min(st.N, parseInt(inR.value, 10)));
      st.pre = null; pre.set('');
      syncInputs(); sample(); draw();
    });
    $('mc-draw').addEventListener('click', function () { st.seed++; sample(); draw(); });
    C.legend($('mc-leg'), legendItems.map(function (s) { s.toggle = false; return s; }), function () {});
    var mcObserver = new ResizeObserver(draw);
    mcObserver.observe(fig);
    syncInputs();
    sample();
    draw();
  }

  /* ------------------------------------------------------------ ReLU gating */
  function relu() {
    var fig = $('relu-fig'), inS = $('relu-s');
    var K = 16, st = { s: 0.4, seed: 5, u: [] };
    var svg = S('svg', { role: 'img', 'aria-label': 'Errors on sixteen units before and after ReLU. Units that are inactive in both networks lose their error entirely.' }, fig);
    var tip = H('div', 'tip', fig);
    tip.hidden = true;
    function unit(rand, on) {
      var z = (0.2 + Math.abs(gauss(rand)) * 0.75) * (on ? 1 : -1), e = gauss(rand) * 0.32, zh = z - e;
      var post = Math.max(z, 0) - Math.max(zh, 0);
      return { z: z, zh: zh, e: e, post: post, kind: z > 0 && zh > 0 ? 'on' : (z <= 0 && zh <= 0 ? 'off' : 'mixed') };
    }
    function sample() {
      var rand = rng(st.seed * 977 + 13), m = Math.round(st.s * K), idx = [];
      for (var i = 0; i < K; i++) idx.push(i);
      for (var j = K - 1; j > 0; j--) { var k = Math.floor(rand() * (j + 1)), t = idx[j]; idx[j] = idx[k]; idx[k] = t; }
      var on = {};
      idx.slice(0, m).forEach(function (i) { on[i] = true; });
      st.u = [];
      for (var q = 0; q < K; q++) st.u.push(unit(rand, !!on[q]));
      var big = rng(99991), num = 0, den = 0;
      for (var b = 0; b < 20000; b++) { var x = unit(big, big() < st.s); num += sq(x.post); den += sq(x.e); }
      st.theta = Math.sqrt(num / den);
    }
    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var narrow = W < 520, lw = narrow ? 0 : 96;
      var G = { x0: lw + 6, x1: W - 6 }, rowH = (Hh - (narrow ? 58 : 34)) / 2;
      var rows = [{ y: narrow ? 20 : 8, key: 'e', name: 'error before ReLU', color: GRAY }, { y: (narrow ? 38 : 22) + rowH, key: 'post', name: 'error after ReLU', color: COB }];
      var cw = (G.x1 - G.x0) / K, mx = Math.max.apply(null, st.u.map(function (u) { return Math.abs(u.e); })) || 1;
      st.u.forEach(function (u, i) {
        var x = G.x0 + i * cw;
        if (u.kind !== 'on') S('rect', { x: x + 1, y: rows[0].y, width: cw - 2, height: rows[1].y + rowH - rows[0].y, rx: 3, fill: 'var(--panel)', 'fill-opacity': u.kind === 'off' ? 1 : 0.55 }, svg);
      });
      rows.forEach(function (r) {
        var mid = r.y + rowH / 2;
        S('line', { x1: G.x0, x2: G.x1, y1: mid, y2: mid, class: 'axis' }, svg);
        if (narrow) S('text', { x: G.x0, y: r.y - 6, class: 'tick' }, svg).textContent = r.name;
        else r.name.split(' ').reduce(function (acc, wd) { var l = acc[acc.length - 1]; if ((l + ' ' + wd).trim().length > 12) acc.push(wd); else acc[acc.length - 1] = (l + ' ' + wd).trim(); return acc; }, ['']).forEach(function (ln, j, arr) {
          S('text', { x: 0, y: mid + 4 + (j - (arr.length - 1) / 2) * 15, class: 'tick' }, svg).textContent = ln;
        });
        st.u.forEach(function (u, i) {
          var v = u[r.key], h = Math.abs(v) / mx * (rowH / 2 - 3), x = G.x0 + i * cw + cw * 0.22;
          if (h < 0.5) return;
          S('rect', { x: x, y: v > 0 ? mid - h : mid, width: cw * 0.56, height: h, rx: 2, fill: r.color }, svg);
        });
      });
      st.u.forEach(function (u, i) {
        var x = G.x0 + i * cw;
        var hit = S('rect', { x: x, y: 0, width: cw, height: Hh, fill: 'transparent' }, svg);
        hit.addEventListener('pointerenter', function () {
          tip.textContent = '';
          H('div', 'tip-h', tip, 'Unit ' + (i + 1) + (u.kind === 'on' ? ': active in both networks' : u.kind === 'off' ? ': inactive in both networks' : ': active in one network only'));
          H('div', null, tip, 'clean ' + sgn(u.z) + ', compressed ' + sgn(u.zh));
          H('div', null, tip, 'error ' + sgn(u.e) + ' before ReLU, ' + sgn(u.post) + ' after');
          tip.hidden = false;
          var left = x + cw + 6;
          if (left + tip.offsetWidth > W) left = x - tip.offsetWidth - 6;
          tip.style.left = Math.max(0, left) + 'px';
          tip.style.top = '4px';
        });
        hit.addEventListener('pointerleave', function () { tip.hidden = true; });
      });
      var num = 0, den = 0;
      st.u.forEach(function (u) { num += sq(u.post); den += sq(u.e); });
      readouts($('relu-out'), [
        { v: Math.sqrt(num / den).toFixed(2), t: 'share of the error that survives, these 16 units' },
        { v: st.theta.toFixed(2), t: 'the same over 20 000 units' },
        { v: Math.sqrt(st.s).toFixed(2), t: 'rule of thumb √s for a share s = ' + Math.round(st.s * 100) + '% of active units' }
      ]);
    }
    inS.addEventListener('input', function () { st.s = parseFloat(inS.value); $('relu-s-v').value = Math.round(st.s * 100) + '%'; sample(); draw(); });
    $('relu-new').addEventListener('click', function () { st.seed++; sample(); draw(); });
    var reluObserver = new ResizeObserver(draw);
    reluObserver.observe(fig);
    sample();
    draw();
  }

  /* ------------------------------------------------------------ VGG-16 explorer */
  function vgg() {
    var st = { rho: '0.5', meth: 'whitened', sel: 8 };
    var lay = D.vgg.layers, n = lay.length, xv = lay.map(function (d) { return d.l; });
    var X = { values: xv, min: 0.5, max: n + 0.5, ticks: xv };
    function run() { return D.vgg.runs[st.rho][st.meth]; }
    function nul0(a) { return a.map(function (v, i) { return i === 0 ? null : v; }); }
    var SA = [
      { k: 'kappa', name: 'κ, realized transmission', short: 'κ', color: COB, marker: 'circle', width: 2.4 },
      { k: 'ckbar', name: 'cκ̄, its bound (Proposition 1)', short: 'cκ̄', color: COB, marker: 'square', open: true, dash: '6 4', width: 1.8 },
      { k: 'kbar', name: 'κ̄, share of the error in the kept subspace', short: 'κ̄', color: INK, marker: 'diamond', open: true, dash: '2 3', width: 1.6, hidden: true },
      { k: 'rn', name: '√(r/N), random-subspace value', short: '√(r/N)', color: GRAY, dash: '5 4', width: 1.6 },
      { k: 'theta', name: 'θ, activation gating', short: 'θ', color: TEAL, marker: 'triangle', width: 2.4 }
    ];
    var SB = [
      { k: 'b1', name: 'Lipschitz bound, Eq. (1)', short: 'Lipschitz', color: VERM, marker: 'square', width: 2.4 },
      { k: 'b4', name: 'bound of Theorem 1, Eq. (4)', short: 'Theorem 1', color: COB, marker: 'circle', width: 2.6 },
      { k: 'eps', name: 'measured on calibration images', short: 'measured', color: INK, marker: 'triangle', width: 2 },
      { k: 'held', name: 'measured on held-out images', short: 'held-out', color: INK, marker: 'triangle', open: true, dash: '4 4', width: 1.6, label: false }
    ];
    var SC = [
      { k: 'an', name: 'γ/g, worst case (Lipschitz)', short: 'γ/g', color: VERM, marker: 'square', width: 2.4 },
      { k: 'af', name: 'α = θκγ/g, measured', short: 'α', color: COB, marker: 'circle', width: 2.6 }
    ];
    function values() {
      var r = run();
      SA[0].values = nul0(r.kappa);
      SA[1].values = r.c.map(function (c, i) { return i === 0 || c == null ? null : c * r.kbar[i]; });
      SA[2].values = nul0(r.kbar);
      SA[3].values = nul0(r.rd.map(Math.sqrt));
      SA[4].values = r.theta;
      SB.forEach(function (s) { s.values = r[s.k]; });
      SC[0].values = nul0(r.an);
      SC[1].values = nul0(r.af);
    }
    values();
    function title(i) { return 'Layer ' + (i + 1) + ', rank ' + run().rank[i] + ' of ' + lay[i].N; }
    var charts = [];
    // hovering one chart selects the layer everywhere: the other charts show a crosshair
    function hover(i, src) {
      if (i === st.sel) return;
      st.sel = i;
      inspect();
      charts.forEach(function (c, j) { if (j !== src) c.mark(i); });
    }
    function linked(j) {
      return {
        onHover: function (i) { hover(i, j); },
        onLeave: function () { setTimeout(function () { if (charts[j]) charts[j].mark(st.sel); }, 0); }
      };
    }
    var cA = C.lineChart($('vgg-a-fig'), Object.assign({
      x: X, y: { log: false, min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1], dec: 2 }, series: SA,
      refs: [{ y: 1, label: 'Eq. (1) assumes 1', left: true }], tipTitle: title, labels: false,
      aria: 'Transmission coefficients of VGG-16 by layer.'
    }, linked(0)));
    var cB = C.lineChart($('vgg-b-fig'), Object.assign({
      x: X, y: { log: true, min: 0.03, max: 1e13, ticks: [0.1, 1, 1e3, 1e6, 1e9, 1e12] }, series: SB,
      tipTitle: title, aria: 'Bounds and measured relative error of VGG-16 by layer, log scale.'
    }, linked(1)));
    var cC = C.lineChart($('vgg-c-fig'), Object.assign({
      x: X, y: { log: true, min: 0.3, max: 100, ticks: [0.3, 1, 3, 10, 30, 100], fmt: function (v) { return [String(v), null]; } }, series: SC,
      refs: [{ y: 1 }], tipTitle: title,
      aria: 'Per-layer amplification of VGG-16: worst case against measured.'
    }, linked(2)));
    charts = [cA, cB, cC];
    C.legend($('vgg-a-leg'), SA, cA.draw);
    C.legend($('vgg-b-leg'), SB, cB.draw);
    C.legend($('vgg-c-leg'), SC, cC.draw);

    function stats() {
      var r = run(), L = n - 1;
      var mus = []; for (var i = 1; i < n; i++) mus.push(sq(r.kbar[i]) / r.rd[i]);
      var box = $('vgg-stats');
      box.textContent = '';
      [
        [f2(r.b4[L]), 'bound of Theorem 1 at layer 13', true],
        [f2(r.eps[L]), 'measured error (held-out: ' + mean(r.heldFinal).toFixed(2) + ')'],
        [[(r.b4[L] / r.eps[L]).toFixed(1) + '×', null], 'bound over measured error'],
        [parts(r.b1[L]), 'Lipschitz bound at layer 13'],
        [f2(mean(r.af.slice(1))), 'mean amplification α, against ' + mean(r.an.slice(1)).toFixed(1) + ' for Eq. (1)'],
        [[median(mus).toFixed(1), null], 'median alignment μ: kept subspace over random']
      ].forEach(function (d) {
        var el = H('div', 'stat' + (d[2] ? ' hl' : ''), box);
        C.html(H('b', null, el), d[0]);
        H('span', null, el, d[1]);
      });
    }
    function bar(row, v, color) {
      var tr = H('div', 'wf-track', row), b = H('div', 'wf-bar', tr), lg = Math.log10(v) / 2;
      var w = Math.max(0.6, Math.abs(lg) * 50);
      b.style.background = color;
      b.style.width = w + '%';
      b.style.left = (lg >= 0 ? 50 : 50 - w) + '%';
    }
    function inspect() {
      var box = $('vgg-insp'), r = run(), i = st.sel, l = i + 1;
      box.textContent = '';
      H('h3', null, box, 'Layer ' + l + ': ' + lay[i].cin + ' → ' + lay[i].cout + ' channels, rank ' + r.rank[i] + ' of ' + lay[i].N);
      if (i === 0) {
        H('p', null, box, 'The first layer receives the exact input, so there is no inherited error: the bound equals the measured error, ' + r.eps[0].toFixed(3) + '. Point at layers 2 to 13 in any chart to see how the error is passed on.');
        return;
      }
      H('p', 'chart-sub', box, 'How layer ' + l + ' scales the relative error it receives (log scale, 1 in the middle)');
      var wf = H('div', 'wf', box);
      [
        ['worst-case gain over signal gain, γ/g', r.an[i], VERM],
        ['× subspace transmission κ', r.kappa[i], COB],
        ['× activation gating θ', r.theta[i], TEAL],
        ['= amplification α', r.af[i], INK]
      ].forEach(function (d) {
        var row = H('div', 'wf-row', wf);
        H('div', 'wf-lab', row, d[0]);
        bar(row, d[1], d[2]);
        H('div', 'wf-val', row, d[1] >= 10 ? d[1].toFixed(1) : d[1].toFixed(d[1] >= 0.995 && d[1] < 1.005 ? 3 : 2));
      });
      var ax = H('div', 'wf-axis', wf);
      H('div', null, ax, '');
      var mid = H('div', null, ax);
      ['0.01', '0.1', '1', '10', '100'].forEach(function (t) { H('span', null, mid, t); });
      H('div', null, ax, '');
      var prev = r.b4[i - 1], sum = H('div', 'insp-sum', box);
      var p1 = H('p', null, sum);
      H('b', null, p1, 'Bound: ');
      p1.appendChild(document.createTextNode('new residual ' + r.dt[i].toFixed(3) + ' + ' + r.af[i].toFixed(3) + ' × previous bound ' + prev.toFixed(3) + ' = ' + r.b4[i].toFixed(2) + '. Measured error: ' + r.eps[i].toFixed(3) + '.'));
      var p2 = H('p', null, sum);
      H('b', null, p2, 'Lipschitz: ');
      p2.appendChild(document.createTextNode(r.dp[i].toFixed(2) + ' + ' + r.an[i].toFixed(1) + ' × ' + C.plain(r.b1[i - 1], 2) + ' = ' + C.plain(r.b1[i], 2) + '.'));
      var p3 = H('p', 'muted', sum);
      p3.textContent = 'The kept subspace holds ' + (sq(r.kbar[i]) * 100).toFixed(1) + '% of the incoming error energy; a random one would hold ' + (r.rd[i] * 100).toFixed(1) + '%, and the best possible one ' + (r.E[i] * 100).toFixed(0) + '%.';
    }
    function table() {
      var r = run(), box = $('vgg-table');
      box.textContent = '';
      var t = H('table', null, box), hr = H('tr', null, H('thead', null, t));
      ['layer', 'r', 'N', '√(r/N)', 'κ̄', 'κ', 'θ', 'γ', 'g', 'γ/g', 'α', 'new residual', 'Eq. (1)', 'Eq. (4)', 'measured', 'held-out'].forEach(function (h) { H('th', null, hr, h); });
      var tb = H('tbody', null, t);
      for (var i = 0; i < n; i++) {
        var tr = H('tr', null, tb);
        var cells = [String(i + 1), String(r.rank[i]), String(lay[i].N), Math.sqrt(r.rd[i]).toFixed(2),
          i ? r.kbar[i].toFixed(2) : '–', i ? r.kappa[i].toFixed(2) : '–', r.theta[i].toFixed(2),
          r.gamma[i].toFixed(2), r.g[i].toFixed(2), r.an[i].toFixed(1), i ? r.af[i].toFixed(3) : '–',
          r.dt[i].toFixed(3), null, r.b4[i].toFixed(2), r.eps[i].toFixed(3), r.held[i].toFixed(3)];
        cells.forEach(function (c, j) {
          var td = H('td', null, tr);
          if (j === 12) C.html(td, parts(r.b1[i], 2)); else td.textContent = c;
        });
      }
    }
    function all() {
      values();
      charts.forEach(function (c) { c.draw(); });
      stats(); inspect(); table();
      charts.forEach(function (c) { c.mark(st.sel); });
    }
    seg('vgg-rho', function (v) { st.rho = v; all(); });
    seg('vgg-meth', function (v) { st.meth = v; all(); });
    all();
  }

  /* ------------------------------------------------------------ alignment strip plot */
  function alignment() {
    var fig = $('align-fig'), kinds = D.llmAlign.kinds;
    var rows = [];
    ['0.5', '0.3', '0.15'].forEach(function (rho) {
      var r = D.vgg.runs[rho].whitened, pts = [];
      for (var i = 1; i < r.kbar.length; i++) pts.push({ mu: sq(r.kbar[i]) / r.rd[i], lab: 'VGG-16 layer ' + (i + 1) + ', ' + pct(rho) + ' of parameters' });
      rows.push({ name: 'VGG-16, ' + pct(rho), pts: pts, color: COB });
    });
    [['Qwen2.5-0.5B', 'Qwen2.5'], ['Llama-3.2-1B-Instruct', 'Llama-3.2']].forEach(function (m) {
      ['0.9', '0.8', '0.6'].forEach(function (rho) {
        rows.push({
          name: m[1] + ', ' + pct(rho), color: TEAL,
          pts: D.llmAlign[m[0]][rho].map(function (t) { return { mu: t[0], lab: m[0] + ', block ' + t[1] + ', ' + kinds[t[2]] + ' projection, ' + pct(rho) + ' of parameters' }; })
        });
      });
    });
    rows.forEach(function (r) { r.med = median(r.pts.map(function (p) { return p.mu; })); });
    var svg = S('svg', { role: 'img', 'aria-label': 'Alignment of the propagated error with the kept subspace. VGG-16 convolution layers have median alignment 3.0, 5.7 and 9.6; transformer linear layers stay between 1.0 and 1.2.' }, fig);
    var tip = H('div', 'tip', fig);
    tip.hidden = true;
    C.legend($('align-leg'), [
      { name: 'VGG-16 convolution layer', color: COB, marker: 'circle', toggle: false },
      { name: 'transformer linear map', color: TEAL, marker: 'circle', toggle: false },
      { name: 'median', color: INK, toggle: false }
    ], function () {});
    var G = null, placed = [];
    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var narrow = W < 520, lo = 0.25, hi = 40;
      G = { x0: narrow ? 104 : 124, x1: W - (narrow ? 34 : 46), y0: 26, y1: Hh - 30 };
      var xs = function (v) { return G.x0 + (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * (G.x1 - G.x0); };
      var gap = 14, rh = (G.y1 - G.y0 - gap * 2) / rows.length;
      [0.5, 1, 2, 5, 10, 20].forEach(function (t) {
        S('line', { x1: xs(t), x2: xs(t), y1: G.y0, y2: G.y1, class: 'grid' }, svg);
        S('text', { x: xs(t), y: G.y1 + 18, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = String(t);
      });
      S('line', { x1: xs(1), x2: xs(1), y1: G.y0 - 8, y2: G.y1, class: 'ref' }, svg);
      S('text', { x: xs(1) + 6, y: G.y0 - 10, class: 'reflab' }, svg).textContent = 'random subspace, μ = 1';
      var rand = rng(4242);
      placed = [];
      rows.forEach(function (r, j) {
        var yc = G.y0 + rh * (j + 0.5) + gap * Math.floor(j / 3);
        S('text', { x: G.x0 - 10, y: yc + 4, 'text-anchor': 'end', class: 'lab' }, svg).textContent = r.name;
        r.pts.forEach(function (p) {
          var y = yc + (rand() - 0.5) * Math.min(rh * 0.7, 18), x = xs(Math.max(lo, Math.min(hi, p.mu)));
          S('circle', { cx: x, cy: y, r: 3.2, fill: r.color, 'fill-opacity': 0.55 }, svg);
          placed.push({ x: x, y: y, p: p, row: j });
        });
        var xm = xs(r.med);
        S('line', { x1: xm, x2: xm, y1: yc - 10, y2: yc + 10, stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
        S('text', { x: G.x1 + 6, y: yc + 4, class: 'lab', style: 'font-weight:650' }, svg).textContent = r.med.toFixed(1);
      });
      var hit = S('rect', { x: G.x0, y: G.y0, width: G.x1 - G.x0, height: G.y1 - G.y0, fill: 'transparent' }, svg);
      var ring = null;
      hit.addEventListener('pointermove', function (ev) {
        var b = svg.getBoundingClientRect(), px = ev.clientX - b.left, py = ev.clientY - b.top, best = null, bd = 400;
        placed.forEach(function (q) { var d = sq(q.x - px) + sq(q.y - py); if (d < bd) { bd = d; best = q; } });
        if (ring) { ring.remove(); ring = null; }
        if (!best) { tip.hidden = true; return; }
        ring = S('circle', { cx: best.x, cy: best.y, r: 6, fill: 'none', stroke: INK, 'stroke-width': 2, 'pointer-events': 'none' }, svg);
        tip.textContent = '';
        var row = H('div', 'tip-h', tip);
        C.html(row, [best.p.mu.toFixed(2), null]);
        row.appendChild(document.createTextNode(' times the random share'));
        H('div', null, tip, best.p.lab);
        tip.hidden = false;
        var left = best.x + 12;
        if (left + tip.offsetWidth > W) left = best.x - 12 - tip.offsetWidth;
        tip.style.left = Math.max(0, left) + 'px';
        tip.style.top = Math.max(0, best.y - 60) + 'px';
      });
      hit.addEventListener('pointerleave', function () { tip.hidden = true; if (ring) { ring.remove(); ring = null; } });
    }
    var alignObserver = new ResizeObserver(draw);
    alignObserver.observe(fig);
    draw();
  }

  /* ------------------------------------------------------------ correlated inputs, rank 1 */
  function corr() {
    var fig = $('corr-fig'), bars = $('corr-bars'), inp = $('corr-c');
    var rand = rng(31), pts = [];
    for (var i = 0; i < 200; i++) pts.push([gauss(rand), gauss(rand)]);
    var svg = S('svg', { role: 'img', 'aria-label': 'Scatter of the two calibration inputs and the two output directions of the layer.' }, fig);
    function draw() {
      var c = parseFloat(inp.value);
      $('corr-c-v').value = c.toFixed(2);
      var W = fig.clientWidth, Hh = fig.clientHeight;
      var E1 = 2 + 2 * c, E2 = 8 - 8 * c, tot = E1 + E2, keep = E1 >= E2 ? 1 : 2;
      if (W && Hh) {
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        var s = Math.min(W, Hh) / 2 - 22, cx = W / 2, cy = Hh / 2, k = s / 3.2;
        S('line', { x1: cx - s, x2: cx + s, y1: cy, y2: cy, class: 'grid' }, svg);
        S('line', { x1: cx, x2: cx, y1: cy - s, y2: cy + s, class: 'grid' }, svg);
        S('text', { x: cx + s - 2, y: cy - 6, 'text-anchor': 'end', class: 'tick' }, svg).textContent = 'x₁';
        S('text', { x: cx + 6, y: cy - s + 12, class: 'tick' }, svg).textContent = 'x₂';
        var sc = Math.sqrt(Math.max(0, 1 - c * c));
        pts.forEach(function (p) {
          var x1 = p[0], x2 = c * p[0] + sc * p[1];
          if (Math.abs(x1) > 3.1 || Math.abs(x2) > 3.1) return;
          S('circle', { cx: cx + k * x1, cy: cy - k * x2, r: 2.3, fill: INK, 'fill-opacity': 0.35 }, svg);
        });
        var L = s * 0.98;
        [[1, 'output 1', 1], [-1, 'output 2', 2]].forEach(function (d) {
          var ux = Math.SQRT1_2, uy = d[0] * Math.SQRT1_2, kept = d[2] === keep;
          S('line', { x1: cx - L * ux, y1: cy + L * uy, x2: cx + L * ux, y2: cy - L * uy, stroke: kept ? COB : GRAY, 'stroke-width': kept ? 3 : 1.4, 'stroke-dasharray': kept ? null : '5 4' }, svg);
          S('text', { x: cx + L * ux - 4, y: cy - L * uy + (d[0] > 0 ? 16 : -8), 'text-anchor': 'end', class: 'lab' }, svg).textContent = d[1];
        });
      }
      bars.textContent = '';
      var mxE = Math.max(E1, E2);
      [
        ['energy of output 1 on the data, 2 + 2c', E1, mxE, GRAY, E1.toFixed(2)],
        ['energy of output 2 on the data, 8 − 8c', E2, mxE, GRAY, E2.toFixed(2)],
        ['relative error of plain SVD, which keeps output 2', Math.sqrt(E1 / tot), 1, VERM, Math.sqrt(E1 / tot).toFixed(2)],
        ['relative error of the covariance-weighted estimator, which keeps output ' + keep, Math.sqrt(Math.min(E1, E2) / tot), 1, COB, Math.sqrt(Math.min(E1, E2) / tot).toFixed(2)]
      ].forEach(function (d) {
        var row = H('div', 'bar-row', bars);
        H('div', 'lab', row, d[0]);
        var tr = H('div', 'bar-track', row), f = H('div', 'bar-fill', tr);
        f.style.width = Math.max(0.5, d[1] / d[2] * 100) + '%';
        f.style.background = d[3];
        H('div', 'v', row, d[4]);
      });
      var note = H('p', 'cap', bars);
      note.textContent = c > 0.6
        ? 'Above a correlation of 0.6, output 1 carries more energy and the two methods disagree; plain SVD then throws away most of the response.'
        : 'Below a correlation of 0.6 both methods keep output 2; move the slider past 0.6 to see them part.';
    }
    inp.addEventListener('input', draw);
    var corrObserver = new ResizeObserver(draw);
    corrObserver.observe(fig);
    draw();
  }

  /* ------------------------------------------------------------ calibration: ResNets and language models */
  function calib(kind) {
    var isRN = kind === 'rn', data = isRN ? D.resnet : D.llm;
    var st = { model: isRN ? 'ResNet-18' : 'Qwen2.5-0.5B', view: 'cal' };
    var rhos = isRN ? [0.4, 0.5, 0.6, 0.7] : [0.6, 0.8, 0.9];
    function get(m, scheme, method, rho) {
      return data[m].runs.filter(function (r) { return r.scheme === scheme && r.method === method && Math.abs(r.rho - rho) < 1e-9; })[0];
    }
    var series = [
      { name: '', color: COB, marker: 'circle', width: 2.4 },
      { name: '', color: TEAL, marker: 'triangle', width: 2.4 },
      { name: '', color: VERM, marker: 'square', width: 2.4 }
    ];
    var spec = {
      cal: [['one-shot', 'one-shot', 'whitened'], ['sequential', 'sequential', 'whitened'], ['compensating', 'compensated', 'whitened']],
      comp: [['covariance-weighted', 'one-shot', 'whitened'], ['diagonal', 'one-shot', 'diag'], ['plain SVD', 'one-shot', 'agnostic']]
    };
    function fill() {
      spec[st.view].forEach(function (sp, j) {
        series[j].name = sp[0];
        series[j].values = rhos.map(function (r) { return get(st.model, sp[1], sp[2], r).v; });
      });
    }
    fill();
    function yAxis() {
      if (isRN) return { log: false, min: 0, max: 80, ticks: [0, 20, 40, 60, 80], dec: 1, fmt: function (v) { return [String(v), null]; } };
      return st.view === 'cal' ? { log: true, min: 8, max: 2e4, ticks: [10, 100, 1e3, 1e4], dec: 1 } : { log: true, min: 8, max: 1e6, ticks: [10, 100, 1e3, 1e4, 1e5, 1e6], dec: 1 };
    }
    var chart = C.lineChart($(kind + '-fig'), {
      x: { values: rhos, min: rhos[0] - 0.04, max: rhos[rhos.length - 1] + 0.04, ticks: rhos, fmt: function (v) { return Math.round(v * 100) + '%'; } },
      y: yAxis(), series: series,
      refs: [{ y: data[st.model].dense, label: 'dense ' + data[st.model].dense.toFixed(1), left: true }],
      tipTitle: function (i) { return Math.round(rhos[i] * 100) + '% of the parameters kept'; },
      tipExtra: function (i) {
        if (st.view !== 'cal') return [];
        var c = get(st.model, 'compensated', 'whitened', rhos[i]);
        return ['compensating: mean γ̄ ' + c.gmean.toFixed(2) + ', largest ' + c.gmax.toFixed(1)];
      },
      aria: isRN ? 'Top-1 accuracy of ResNets against the share of parameters kept.' : 'Perplexity of language models against the share of parameters kept, log scale.'
    });
    C.legend($(kind + '-leg'), series.map(function (s) { s.toggle = false; return s; }), chart.draw);
    function note() {
      var m = st.model, el = $(kind + '-note');
      if (st.view === 'comp') {
        var worst = Infinity;
        rhos.forEach(function (r) {
          var cw = get(m, 'one-shot', 'whitened', r).v, best = isRN ? Math.max(get(m, 'one-shot', 'diag', r).v, get(m, 'one-shot', 'agnostic', r).v) : Math.min(get(m, 'one-shot', 'diag', r).v, get(m, 'one-shot', 'agnostic', r).v);
          worst = Math.min(worst, isRN ? cw - best : best / cw);
        });
        el.textContent = isRN
          ? 'The covariance-weighted estimator beats both baselines at every budget, by at least ' + worst.toFixed(1) + ' points of top-1 accuracy.'
          : 'The covariance-weighted estimator beats both baselines at every budget, with at least ' + worst.toFixed(1) + ' times lower perplexity.';
        return;
      }
      var wins = [], seqWins = [], gm = [], gx = 0;
      rhos.forEach(function (r) {
        var one = get(m, 'one-shot', 'whitened', r).v, seq = get(m, 'sequential', 'whitened', r).v, cmp = get(m, 'compensated', 'whitened', r);
        if (isRN ? cmp.v > one : cmp.v < one) wins.push(Math.round(r * 100) + '%');
        if (isRN ? seq > one : seq < one) seqWins.push(r);
        gm.push(cmp.gmean); gx = Math.max(gx, cmp.gmax);
      });
      var lowR = rhos[0], cmpLow = get(m, 'compensated', 'whitened', lowR);
      if (isRN) {
        el.textContent = 'Compensating beats one-shot at ' + (wins.length ? wins.join(', ') : 'no budget') + ' of the parameters, and loses above. Its mean γ̄ grows from ' + gm[gm.length - 1].toFixed(2) + ' at 70% to ' + gm[0].toFixed(2) + ' at 40%, with ' + cmpLow.gmax.toFixed(1) + ' on the most inflated layer. Sequential calibration stays below one-shot at ' + (seqWins.length ? 'all but ' + seqWins.length : 'every') + ' budget.';
      } else {
        var one6 = get(m, 'one-shot', 'whitened', lowR).v, seq6 = get(m, 'sequential', 'whitened', lowR).v;
        el.textContent = 'Sequential calibration beats one-shot at ' + (seqWins.length === rhos.length ? 'every' : seqWins.length) + ' budget, with ' + (one6 / seq6).toFixed(1) + ' times lower perplexity at 60%. Compensating ' + (wins.length ? 'wins at ' + wins.join(', ') : 'never wins') + '; its mean γ̄ is ' + Math.min.apply(null, gm).toFixed(1) + ' to ' + Math.max.apply(null, gm).toFixed(1) + ', and ' + Math.round(gx) + ' on the most inflated matrix.';
      }
    }
    function upd() {
      fill();
      chart.update({ y: yAxis(), refs: [{ y: data[st.model].dense, label: 'dense ' + data[st.model].dense.toFixed(1), left: true }] });
      C.legend($(kind + '-leg'), series, chart.draw);
      note();
    }
    seg(kind + '-model', function (v) { st.model = v; upd(); });
    seg(kind + '-view', function (v) { st.view = v; upd(); });
    note();
  }

  function damping() {
    var box = $('damp-table'), r18 = D.damping.resnet18, q = D.damping.qwen;
    var one18 = D.resnet['ResNet-18'].runs.filter(function (r) { return r.rho === 0.4 && r.scheme === 'one-shot' && r.method === 'whitened'; })[0];
    var oneQ = D.llm['Qwen2.5-0.5B'].runs.filter(function (r) { return r.rho === 0.9 && r.scheme === 'one-shot' && r.method === 'whitened'; })[0];
    var t = H('table', null, box), hr = H('tr', null, H('thead', null, t));
    var cap = H('caption', 'cap', null, 'Compensating calibration under three dampings: ResNet-18 at 40% of the parameters, Qwen2.5-0.5B at 90%.');
    t.insertBefore(cap, t.firstChild);
    ['τ / mean Cⱼⱼ', 'ResNet-18 top-1', 'γ̄', 'Qwen perplexity', 'γ̄ (largest)'].forEach(function (h) { H('th', null, hr, h); });
    var tb = H('tbody', null, t);
    r18.forEach(function (a, i) {
      var b = q[i], tr = H('tr', null, tb), e = a.tau.split('e');
      var td0 = H('td', null, tr);
      C.html(td0, ['10', e[1].replace('-', '−')]);
      H('td', null, tr, a.v.toFixed(2));
      H('td', null, tr, a.gmean.toFixed(2));
      H('td', null, tr, b.v.toFixed(1));
      H('td', null, tr, b.gmean.toFixed(2) + ' (' + b.gmax.toFixed(1) + ')');
    });
    var tr2 = H('tr', null, tb);
    H('td', null, tr2, 'one-shot, for reference');
    H('td', null, tr2, one18.v.toFixed(2));
    H('td', null, tr2, '≤ 1');
    H('td', null, tr2, oneQ.v.toFixed(1));
    H('td', null, tr2, '≤ 1');
  }

  /* ------------------------------------------------------------ citation and navigation */
  function copying() {
    var msg = $('copy-msg');
    function copy(text) {
      var done = function () { msg.textContent = 'Copied'; setTimeout(function () { msg.textContent = ''; }, 2000); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { msg.textContent = 'Select the text to copy it'; }
        ta.remove();
      }
    }
    $('copy-bib').addEventListener('click', function () { copy($('bibtex').textContent); });
    $('copy-txt').addEventListener('click', function () { copy($('cite-text').textContent); });
  }
  function spy() {
    var links = {}, ids = ['problem', 'filters', 'theory', 'vgg', 'estimator', 'calibration', 'cite'];
    var owner = { alignment: 'vgg', scope: 'calibration' };
    Array.prototype.forEach.call(document.querySelectorAll('.nav-links a'), function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var navObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var id = owner[en.target.id] || en.target.id;
        Object.keys(links).forEach(function (k) { if (k === id) links[k].setAttribute('aria-current', 'true'); else links[k].removeAttribute('aria-current'); });
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    ids.concat(Object.keys(owner)).forEach(function (id) { var el = $(id); if (el) navObserver.observe(el); });
  }

  safe('math', renderMath);
  safe('symbols', symbols);
  safe('hero', hero);
  safe('simulator', simulator);
  safe('cube', cube);
  safe('montecarlo', montecarlo);
  safe('relu', relu);
  safe('vgg', vgg);
  safe('alignment', alignment);
  safe('corr', corr);
  safe('resnet', function () { calib('rn'); });
  safe('llm', function () { calib('lm'); });
  safe('damping', damping);
  safe('copy', copying);
  safe('spy', spy);
})();
