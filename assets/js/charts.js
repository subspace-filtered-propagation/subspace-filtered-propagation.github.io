/* charts.js: a small SVG chart kit for this site, with no dependencies.
   lineChart() draws a line chart on a linear or log axis, with markers, dashed
   series, reference lines and direct end labels, and a crosshair with a tooltip
   that follows the pointer, the keyboard (arrow keys once focused) and touch. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  function S(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function H(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  /* parts(v, dec) -> [text, exponent or null]. Values of 10^4 and more, or below
     0.01, are written m x 10^e, the exponent to be raised by the caller. */
  function parts(v, dec) {
    if (v == null || !isFinite(v)) return ['–', null];
    var a = Math.abs(v);
    if (a !== 0 && (a >= 1e4 || a < 0.01)) {
      var e = Math.floor(Math.log10(a)), ms = (v / Math.pow(10, e)).toFixed(1);
      if (Math.abs(parseFloat(ms)) >= 10) { e += 1; ms = (v / Math.pow(10, e)).toFixed(1); }
      if (ms === '1.0') return ['10', String(e)];
      return [ms + ' × 10', String(e)];
    }
    if (dec == null) dec = a >= 100 ? 0 : a >= 10 ? 1 : 2;
    return [v.toFixed(dec), null];
  }
  /* decade(v): tick labels on a log axis; powers of ten from 1000 up (and below
     0.01) are written 10^e, the others plainly: 0.1, 1, 3, 10, 100. */
  function decade(v) {
    var l = Math.log10(v), e = Math.round(l);
    if (Math.abs(l - e) < 1e-9 && (v >= 1000 || v < 0.01)) return ['10', String(e)];
    return [String(+v.toPrecision(3)), null];
  }
  function html(el, p) {
    el.textContent = p[0];
    if (p[1]) H('sup', null, el, p[1]);
    return el;
  }
  function svgText(t, p) {
    t.textContent = p[0];
    if (p[1]) S('tspan', { dy: '-0.45em', 'font-size': '0.75em' }, t).textContent = p[1];
    return t;
  }
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  function plain(v, dec) {
    var p = parts(v, dec);
    return p[1] ? p[0] + p[1].split('').map(function (c) { return SUP[c] || c; }).join('') : p[0];
  }

  function marker(g, s, x, y, size) {
    var r = size || s.size || 4.2;
    var a = s.open
      ? { fill: 'var(--bg)', stroke: s.color, 'stroke-width': 1.8 }
      : { fill: s.color, stroke: 'var(--bg)', 'stroke-width': 1.5 };
    var m = s.marker;
    if (m === 'square') return S('rect', Object.assign({ x: x - r * 0.9, y: y - r * 0.9, width: r * 1.8, height: r * 1.8 }, a), g);
    if (m === 'triangle') return S('path', Object.assign({ d: 'M' + x + ',' + (y - r * 1.1) + 'L' + (x + r) + ',' + (y + r * 0.8) + 'L' + (x - r) + ',' + (y + r * 0.8) + 'Z' }, a), g);
    if (m === 'diamond') return S('path', Object.assign({ d: 'M' + x + ',' + (y - r * 1.2) + 'L' + (x + r) + ',' + y + 'L' + x + ',' + (y + r * 1.2) + 'L' + (x - r) + ',' + y + 'Z' }, a), g);
    return S('circle', Object.assign({ cx: x, cy: y, r: r }, a), g);
  }

  function key(parent, s) {
    var k = S('svg', { class: 'key', viewBox: '0 0 26 12', 'aria-hidden': 'true' }, parent);
    if (s.area) S('rect', { x: 1, y: 1, width: 24, height: 10, rx: 1, fill: s.color }, k);
    else S('line', { x1: 1, x2: 25, y1: 6, y2: 6, stroke: s.color, 'stroke-width': s.width ? Math.max(2, s.width) : 2.2, 'stroke-dasharray': s.dash || null }, k);
    if (s.marker) marker(k, s, 13, 6, 3.4);
    return k;
  }

  /* legend(box, series, redraw): one button per series; clicking it shows or
     hides the series. Series with toggle:false are listed but not clickable. */
  function legend(box, series, redraw) {
    box.textContent = '';
    series.forEach(function (s) {
      if (s.legend === false) return;
      var b = H(s.toggle === false ? 'span' : 'button', 'lg', box);
      if (s.toggle !== false) {
        b.type = 'button';
        b.setAttribute('aria-pressed', String(!s.hidden));
        b.addEventListener('click', function () {
          s.hidden = !s.hidden;
          b.setAttribute('aria-pressed', String(!s.hidden));
          redraw();
        });
      }
      key(b, s);
      H('span', null, b, s.name);
    });
  }

  function niceLinear(min, max, n) {
    var span = max - min, step = Math.pow(10, Math.floor(Math.log10(span / n)));
    var err = span / n / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var t = [], v = Math.ceil(min / step) * step;
    for (; v <= max + step * 1e-9; v += step) t.push(+v.toFixed(10));
    return t;
  }
  function logTicks(min, max, maxCount) {
    var a = Math.ceil(Math.log10(min) - 1e-9), b = Math.floor(Math.log10(max) + 1e-9);
    var step = 1;
    while ((b - a) / step + 1 > (maxCount || 7)) step++;
    var t = [];
    for (var e = a; e <= b; e += step) t.push(Math.pow(10, e));
    return t;
  }

  /* lineChart(fig, o)
     o.x = {values, min, max, ticks, fmt(v)}           shared x positions
     o.y = {log, min, max, ticks, fmt(v) -> parts, dec}
     o.series = [{name, short, values, color, width, dash, marker, open, hidden, label, dec}]
     o.refs = [{y, label}]   horizontal reference lines
     o.tipTitle(i), o.tipExtra(i) -> [strings], o.onHover(i), o.aria          */
  function lineChart(fig, o) {
    var svg = S('svg', { role: 'img', tabindex: '0', 'aria-label': o.aria || '' }, fig);
    var tip = H('div', 'tip', fig);
    tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true');
    var cur = null, G = null, hov = null, tipOn = false;

    function ok(v) { return v != null && isFinite(v) && (!o.y.log || v > 0); }
    function xs(v) { return G.x0 + (v - o.x.min) / (o.x.max - o.x.min) * (G.x1 - G.x0); }
    function ys(v) {
      var lg = o.y.log, a = lg ? Math.log10(o.y.min) : o.y.min, b = lg ? Math.log10(o.y.max) : o.y.max;
      var t = lg ? Math.log10(v) : v;
      t = Math.min(Math.max(t, a), b);
      return G.y1 - (t - a) / (b - a) * (G.y1 - G.y0);
    }
    function yfmt(v) { return o.y.fmt ? o.y.fmt(v) : o.y.log ? decade(v) : parts(v, o.y.dec); }

    function draw() {
      var W = fig.clientWidth, Hh = fig.clientHeight;
      if (!W || !Hh) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var narrow = W < 520;
      var ticks = o.y.ticks || (o.y.log ? logTicks(o.y.min, o.y.max) : niceLinear(o.y.min, o.y.max, 5));
      var tl = 1;
      ticks.forEach(function (v) { var p = yfmt(v); tl = Math.max(tl, p[0].length + (p[1] ? p[1].length * 0.7 : 0)); });
      var vis = o.series.filter(function (s) { return !s.hidden; });
      var lab = o.labels === false || narrow ? [] : vis.filter(function (s) { return s.label !== false; });
      var ll = 0;
      lab.forEach(function (s) { ll = Math.max(ll, (s.short || s.name).length); });
      var m = o.m || {};
      G = {
        x0: m.l != null ? m.l : Math.round(12 + tl * 7.3),
        x1: W - (m.r != null ? m.r : ll ? Math.min(Math.round(W * 0.32), 18 + Math.round(ll * 7.1)) : 16),
        y0: m.t != null ? m.t : 12,
        y1: Hh - (m.b != null ? m.b : 30)
      };
      var root = S('g', null, svg);
      ticks.forEach(function (v) {
        var y = ys(v);
        S('line', { x1: G.x0, x2: G.x1, y1: y, y2: y, class: 'grid' }, root);
        svgText(S('text', { x: G.x0 - 7, y: y + 4, 'text-anchor': 'end', class: 'tick' }, root), yfmt(v));
      });
      var fx = o.x.fmt || String, xt = o.x.ticks || o.x.values;
      var every = narrow && xt.length > 7 ? 2 : 1;
      xt.forEach(function (v, i) {
        if (i % every && i !== xt.length - 1) return;
        var x = xs(v);
        S('line', { x1: x, x2: x, y1: G.y1, y2: G.y1 + 4, class: 'axis' }, root);
        S('text', { x: x, y: G.y1 + 18, 'text-anchor': 'middle', class: 'tick' }, root).textContent = fx(v);
      });
      S('line', { x1: G.x0, x2: G.x1, y1: G.y1, y2: G.y1, class: 'axis' }, root);
      (o.refs || []).forEach(function (r) {
        var y = ys(r.y);
        S('line', { x1: G.x0, x2: G.x1, y1: y, y2: y, class: 'ref' }, root);
        if (r.label) S('text', { x: r.left ? G.x0 + 6 : G.x1 - 4, y: y - 6, 'text-anchor': r.left ? 'start' : 'end', class: 'reflab' }, root).textContent = r.label;
      });
      vis.forEach(function (s) {
        var d = '', pen = false;
        o.x.values.forEach(function (xv, i) {
          var v = s.values[i];
          if (!ok(v)) { pen = false; return; }
          d += (pen ? 'L' : 'M') + xs(xv).toFixed(1) + ',' + ys(v).toFixed(1);
          pen = true;
        });
        S('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2, 'stroke-dasharray': s.dash || null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, root);
      });
      vis.forEach(function (s) {
        if (!s.marker) return;
        o.x.values.forEach(function (xv, i) { if (ok(s.values[i])) marker(root, s, xs(xv), ys(s.values[i])); });
      });
      // direct labels at the line ends, pushed apart so that they never overlap
      var ends = [];
      lab.forEach(function (s) {
        for (var i = o.x.values.length - 1; i >= 0; i--) {
          if (ok(s.values[i])) { ends.push({ s: s, x: xs(o.x.values[i]), y: ys(s.values[i]) }); break; }
        }
      });
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
      var over = ends.length ? ends[ends.length - 1].y - (G.y1 - 2) : 0;
      if (over > 0) ends.forEach(function (e) { e.y -= over; });
      ends.forEach(function (e) {
        S('text', { x: e.x + 10, y: e.y + 4, class: 'dlab' }, root).textContent = e.s.short || e.s.name;
      });
      hov = S('g', { 'pointer-events': 'none' }, svg);
      var hit = S('rect', { x: G.x0 - 8, y: G.y0, width: Math.max(0, G.x1 - G.x0 + 16), height: Math.max(0, G.y1 - G.y0), fill: 'transparent' }, svg);
      hit.addEventListener('pointermove', move);
      hit.addEventListener('pointerdown', move);
      hit.addEventListener('pointerleave', function () { if (document.activeElement !== svg) hide(); });
      if (cur != null) show(cur, tipOn);
    }

    function nearest(px) {
      var best = 0, bd = Infinity;
      o.x.values.forEach(function (xv, i) { var d = Math.abs(xs(xv) - px); if (d < bd) { bd = d; best = i; } });
      return best;
    }
    function move(ev) {
      var r = svg.getBoundingClientRect();
      show(nearest(ev.clientX - r.left), true);
    }
    function hide() {
      cur = null;
      tipOn = false;
      tip.hidden = true;
      if (hov) while (hov.firstChild) hov.removeChild(hov.firstChild);
      if (o.onLeave) o.onLeave();
    }
    function show(i, withTip) {
      if (!G) return;
      cur = i;
      tipOn = withTip;
      while (hov.firstChild) hov.removeChild(hov.firstChild);
      var x = xs(o.x.values[i]);
      S('line', { x1: x, x2: x, y1: G.y0, y2: G.y1, class: 'cross' }, hov);
      o.series.forEach(function (s) {
        if (s.hidden || !ok(s.values[i])) return;
        S('circle', { cx: x, cy: ys(s.values[i]), r: 5.5, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 }, hov);
      });
      if (withTip) fill(i, x); else tip.hidden = true;
      if (o.onHover) o.onHover(i);
    }
    function fill(i, x) {
      tip.textContent = '';
      H('div', 'tip-h', tip, o.tipTitle ? o.tipTitle(i) : String(o.x.values[i]));
      o.series.forEach(function (s) {
        if (s.hidden || s.tip === false) return;
        var row = H('div', 'tip-r', tip);
        key(row, { color: s.color, dash: s.dash, width: s.width, area: s.area });
        html(H('strong', null, row), ok(s.values[i]) ? parts(s.values[i], s.dec != null ? s.dec : o.y.dec) : ['–', null]);
        H('span', null, row, s.name);
      });
      (o.tipExtra ? o.tipExtra(i) : []).forEach(function (t) { H('div', 'tip-x', tip, t); });
      tip.hidden = false;
      var tw = tip.offsetWidth, W = fig.clientWidth;
      var left = x + 14;
      if (left + tw > W - 2) left = x - 14 - tw;
      if (left < 2) left = Math.max(2, W - tw - 2);
      tip.style.left = left + 'px';
      tip.style.top = (G.y0 + 2) + 'px';
    }

    svg.addEventListener('focus', function () { show(cur != null ? cur : o.x.values.length - 1, true); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', function (e) {
      var n = o.x.values.length;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        var i = cur == null ? n - 1 : cur + (e.key === 'ArrowRight' ? 1 : -1);
        show(Math.max(0, Math.min(n - 1, i)), true);
      } else if (e.key === 'Escape') hide();
    });

    var chartObserver = new ResizeObserver(function () { draw(); });
    chartObserver.observe(fig);
    draw();
    return {
      o: o,
      draw: draw,
      update: function (p) { for (var k in p) o[k] = p[k]; draw(); },
      mark: function (i) { if (G && i != null) show(i, false); },
      xs: function (v) { return xs(v); },
      ys: function (v) { return ys(v); },
      geom: function () { return G; }
    };
  }

  window.SFPCharts = {
    S: S, H: H, parts: parts, decade: decade, html: html, svgText: svgText, plain: plain,
    marker: marker, key: key, legend: legend, lineChart: lineChart,
    niceLinear: niceLinear, logTicks: logTicks
  };
})();
