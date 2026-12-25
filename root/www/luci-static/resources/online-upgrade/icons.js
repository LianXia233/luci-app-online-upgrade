/* LuCI Online Upgrade — animated dynamic SVG iconography and telemetry widgets.
 * Pure runtime SVG construction + motion: templates contain icon slots, never static SVG.
 * Every widget degrades cleanly under prefers-reduced-motion and non-browser (Node) DOMs.
 */
(function (window, document) {
	'use strict';
	var NS = 'http://www.w3.org/2000/svg';
	var SHAPES = {"server":"<rect x=\"2.5\" y=\"3.5\" width=\"19\" height=\"7\" rx=\"2.5\"/><rect x=\"2.5\" y=\"13.5\" width=\"19\" height=\"7\" rx=\"2.5\"/><path d=\"M7 7h.01M7 17h.01M11 7h5M11 17h5\" stroke-linecap=\"round\"/>","activity":"<polyline class=\"ou-p-wave\" points=\"22 12 18 12 15 21 9 3 6 12 2 12\"/>","download":"<path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><g class=\"ou-p-bob\"><polyline points=\"7 10 12 15 17 10\"/><line x1=\"12\" y1=\"15\" x2=\"12\" y2=\"3\"/></g>","pause":"<rect x=\"6\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/><rect x=\"14\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/>","play":"<polygon points=\"6 3 20 12 6 21 6 3\"/>","stop":"<rect x=\"5\" y=\"5\" width=\"14\" height=\"14\" rx=\"2\"/>","refresh":"<g class=\"ou-p-rotor\"><polyline points=\"23 4 23 10 17 10\"/><polyline points=\"1 20 1 14 7 14\"/><path d=\"M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15\"/></g>","grid":"<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/>","chevronRight":"<polyline points=\"9 18 15 12 9 6\"/>","chevronDown":"<polyline points=\"6 9 12 15 18 9\"/>","close":"<line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/>","trash":"<polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/><line x1=\"10\" y1=\"11\" x2=\"10\" y2=\"17\"/><line x1=\"14\" y1=\"11\" x2=\"14\" y2=\"17\"/>","info":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"12\" y1=\"16\" x2=\"12\" y2=\"12\"/><line x1=\"12\" y1=\"8\" x2=\"12.01\" y2=\"8\"/>","shield":"<path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/><polyline points=\"9 12 11 14 15 10\"/>","alert":"<path d=\"M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z\"/><line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"13\"/><line x1=\"12\" y1=\"17\" x2=\"12.01\" y2=\"17\"/>","package":"<path d=\"M11.97 2.74a2 2 0 0 1 1.06 0l7.5 3.32A2 2 0 0 1 21.5 7.76v8.48a2 2 0 0 1-1.03 1.74l-7 3.32a2 2 0 0 1-.96.24a2 2 0 0 1-.96-.24l-7-3.32A2 2 0 0 1 3.5 16.24V7.76a2 2 0 0 1 1.44-1.92l7.03-3.1z\"/><path d=\"m3.8 7.2 8.7 4.35 8.7-4.35M12.5 21.5v-9.95\"/>","chip":"<rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"2.5\"/><rect x=\"10\" y=\"10\" width=\"4\" height=\"4\" rx=\"1\"/><path d=\"M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3\"/>","archive":"<polyline points=\"21 8 21 21 3 21 3 8\"/><rect x=\"1\" y=\"3\" width=\"22\" height=\"5\" rx=\"1\"/><line x1=\"10\" y1=\"12\" x2=\"14\" y2=\"12\"/>","sliders":"<line x1=\"21\" x2=\"14\" y1=\"4\" y2=\"4\"/><line x1=\"10\" x2=\"3\" y1=\"4\" y2=\"4\"/><line x1=\"21\" x2=\"12\" y1=\"12\" y2=\"12\"/><line x1=\"8\" x2=\"3\" y1=\"12\" y2=\"12\"/><line x1=\"21\" x2=\"16\" y1=\"20\" y2=\"20\"/><line x1=\"12\" x2=\"3\" y1=\"20\" y2=\"20\"/><line x1=\"14\" x2=\"14\" y1=\"2\" y2=\"6\"/><line x1=\"8\" x2=\"8\" y1=\"10\" y2=\"14\"/><line x1=\"16\" x2=\"16\" y1=\"18\" y2=\"22\"/>","terminal":"<polyline points=\"4 17 10 11 4 5\"/><line x1=\"12\" y1=\"19\" x2=\"20\" y2=\"19\"/>","file":"<path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"/><polyline points=\"14 2 14 8 20 8\"/><line x1=\"16\" y1=\"13\" x2=\"8\" y2=\"13\"/><line x1=\"16\" y1=\"17\" x2=\"8\" y2=\"17\"/>","bolt":"<polygon class=\"ou-p-bolt\" points=\"13 2 3 14 12 14 11 22 21 10 12 10 13 2\"/>","check":"<polyline points=\"20 6 9 17 4 12\"/>","link":"<path d=\"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71\"/><path d=\"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71\"/>","clock":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><polyline class=\"ou-p-hand\" points=\"12 7 12 12 15 14\"/>","search":"<circle cx=\"11\" cy=\"11\" r=\"8\"/><line x1=\"21\" y1=\"21\" x2=\"16.65\" y2=\"16.65\"/>","eye":"<path d=\"M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","legacy1":"<rect x=\"5.5\" y=\"5.5\" width=\"13\" height=\"13\" rx=\"2.5\"/><path d=\"M10 10h4v4h-4zM9 2v3.5M15 2v3.5M9 18.5V22M15 18.5V22M2 9h3.5M2 15h3.5M18.5 9H22M18.5 15H22\"/>","legacy2":"<path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z\"/><path d=\"m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0\"/><path d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/>","legacy3":"<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z\"/>","legacy4":"<rect x=\"2\" y=\"3\" width=\"20\" height=\"7\" rx=\"2\"/><rect x=\"2\" y=\"14\" width=\"20\" height=\"7\" rx=\"2\"/><line x1=\"6\" y1=\"6.5\" x2=\"6.01\" y2=\"6.5\"/><line x1=\"6\" y1=\"17.5\" x2=\"6.01\" y2=\"17.5\"/><line x1=\"10\" y1=\"6.5\" x2=\"14\" y2=\"6.5\"/><line x1=\"10\" y1=\"17.5\" x2=\"14\" y2=\"17.5\"/>","legacy5":"<path d=\"M16.5 9.4l-9-5.19\"/><path d=\"M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z\"/><polyline points=\"3.27 6.96 12 12.01 20.73 6.96\"/><line x1=\"12\" y1=\"22.08\" x2=\"12\" y2=\"12\"/>","legacy6":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><polyline class=\"ou-p-hand\" points=\"12 6 12 12 16 14\"/>","legacy7":"<path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/><polyline points=\"15 3 21 3 21 9\"/><line x1=\"10\" y1=\"14\" x2=\"21\" y2=\"3\"/>","legacy8":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><polyline class=\"ou-p-hand\" points=\"12 6 12 12 14 14\"/>","legacy9":"<polyline class=\"ou-p-wave\" points=\"1 12 5 12 8 3 12 21 15 12 23 12\" transform=\"translate(1 0) scale(0.95 1)\"/>","legacy10":"<path d=\"M21 8v13H3V8\"/><path d=\"M1 3h22v5H1z\"/><g class=\"ou-p-bob\"><line x1=\"12\" y1=\"12\" x2=\"12\" y2=\"16\"/><line x1=\"10\" y1=\"14\" x2=\"14\" y2=\"14\"/></g>","legacy11":"<g class=\"ou-p-rotor\"><polyline points=\"1 4 1 10 7 10\"/><path d=\"M3.51 15a9 9 0 1 0 2.13-9.36L1 10\"/></g>","legacy12":"<path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><g class=\"ou-p-bob-up\"><polyline points=\"17 8 12 3 7 8\"/><line x1=\"12\" y1=\"3\" x2=\"12\" y2=\"15\"/></g>","legacy13":"<circle cx=\"18\" cy=\"18\" r=\"3\"/><circle cx=\"6\" cy=\"6\" r=\"3\"/><path d=\"M13 6h3a2 2 0 0 1 2 2v7\"/><line x1=\"6\" y1=\"9\" x2=\"6\" y2=\"21\"/>","legacy14":"<polygon points=\"12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2\"/>","legacy15":"<line x1=\"8\" y1=\"6\" x2=\"21\" y2=\"6\"/><line x1=\"8\" y1=\"12\" x2=\"21\" y2=\"12\"/><line x1=\"8\" y1=\"18\" x2=\"21\" y2=\"18\"/><line x1=\"3\" y1=\"6\" x2=\"3.01\" y2=\"6\"/><line x1=\"3\" y1=\"12\" x2=\"3.01\" y2=\"12\"/><line x1=\"3\" y1=\"18\" x2=\"3.01\" y2=\"18\"/>","legacy16":"<circle cx=\"12\" cy=\"12\" r=\"9.5\"/><path d=\"M2.5 12h19M12 2.5a14.5 14.5 0 0 1 3.8 9.5 14.5 14.5 0 0 1-3.8 9.5 14.5 14.5 0 0 1-3.8-9.5A14.5 14.5 0 0 1 12 2.5z\"/>"};
	var seq = 0;
	// GitHub 标识（Octocat）是 GitHub, Inc. 的商标，这里仅用于标示更新源；
	// 24x24 轮廓路径取自 Simple Icons（CC0 1.0）。
	var GITHUB_MARK = 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12';
	// 24x24 描边“标签”字形，用于源站角标（表示 Release 版本标签）。
	var TAG_GLYPH = 'M4 6a2 2 0 0 1 2-2h6a2 2 0 0 1 1.414.586l7 7a2 2 0 0 1 0 2.828l-5 5a2 2 0 0 1-2.828 0l-7-7A2 2 0 0 1 4 11zM8 8h.01';

	function el(tag, attrs, parent) {
		var node = document.createElementNS(NS, tag);
		attrs = attrs || {};
		Object.keys(attrs).forEach(function (k) {
			if (attrs[k] !== undefined && attrs[k] !== null) node.setAttribute(k, String(attrs[k]));
		});
		if (parent) parent.appendChild(node);
		return node;
	}

	function iconInner(name) { return SHAPES[name] || SHAPES.info; }

	function svg(name, cls) {
		return '<svg class="ou-svg ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + iconInner(name) + '</svg>';
	}

	function createIcon(name, cls) {
		var wrap = document.createElement('span');
		wrap.innerHTML = svg(name, cls);
		return wrap.firstElementChild;
	}

	function mountIcons(root) {
		(root || document).querySelectorAll('[data-ou-icon]').forEach(function (slot) {
			var name = slot.getAttribute('data-ou-icon');
			var node = createIcon(name, slot.getAttribute('data-icon-class') || '');
			if (slot.classList.contains('ou-btn-svg') || slot.classList.contains('ou-head-icon')) {
				node.setAttribute('class', 'ou-svg ' + slot.className);
			}
			// Remove legacy shape-only classes that assumed an SVG root.
			slot.classList.remove('ou-head-icon', 'ou-btn-svg');
			slot.innerHTML = '';
			slot.appendChild(node);
			slot.setAttribute('data-icon-mounted', '1');
		});
	}

	function toNums(states) {
		if (!states) return [];
		if (Array.isArray(states)) {
			return states.map(function (v) {
				if (typeof v === 'number') return v >= 2 ? 2 : (v === 1 ? 1 : 0);
				return v === 'D' ? 2 : v === 'R' ? 1 : 0;
			});
		}
		var s = String(states), out = [];
		for (var i = 0; i < s.length; i++) {
			var c = s.charAt(i);
			out.push(c === 'D' || c === '2' ? 2 : c === 'R' || c === '1' ? 1 : 0);
		}
		return out;
	}

	function renderRing(container, pct, opts) {
		if (!container) return;
		opts = opts || {};
		pct = Math.max(0, Math.min(100, Number(pct) || 0));
		var refs = container._ouRingRefs;
		if (!refs) {
			container.innerHTML = '';
			var svgNode = el('svg', { viewBox: '0 0 84 84', class: 'ou-ring-svg', role: 'img', 'aria-label': '下载进度' }, container);
			var orbit = el('circle', { cx: 42, cy: 42, r: 39, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-dasharray': '2.5 5.5', class: 'ou-ring-orbit' }, svgNode);
			el('circle', { cx: 42, cy: 42, r: 33, fill: 'none', stroke: '#e6edf7', 'stroke-width': 7 }, svgNode);
			var arc = el('circle', { cx: 42, cy: 42, r: 33, fill: 'none', stroke: 'currentColor', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-dasharray': '207.35', 'stroke-dashoffset': '207.35', transform: 'rotate(-90 42 42)', class: 'ou-ring-arc' }, svgNode);
			var txt = el('text', { x: 42, y: 41, 'text-anchor': 'middle', class: 'ou-ring-pct' }, svgNode);
			var sub = el('text', { x: 42, y: 56, 'text-anchor': 'middle', class: 'ou-ring-sub' }, svgNode);
			refs = container._ouRingRefs = { svg: svgNode, orbit: orbit, arc: arc, txt: txt, sub: sub };
		}
		refs.svg.setAttribute('class', 'ou-ring-svg tone-' + (opts.tone || 'blue') + (opts.active ? ' is-active' : ''));
		refs.arc.setAttribute('stroke-dashoffset', (207.35 * (1 - pct / 100)).toFixed(2));
		refs.txt.textContent = Math.round(pct) + '%';
		refs.sub.textContent = opts.label || '';
	}

	// Render byte-proportional group coverage with a bounded, reused rect pool.
	function renderSegments(container, statesInput, opts) {
		if (!container) return;
		opts = opts || {};
		var st = toNums(statesInput);
		var max = opts.max || 48;
		var H = opts.height || 20;
		var W = 600, gap = 1.4;
		if (container._ouSegMax !== max || container._ouSegH !== H) {
			container.innerHTML = '';
			var svgNode = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'ou-seg-svg', preserveAspectRatio: 'none', role: 'img' }, container);
			container._ouSegSvg = svgNode;
			container._ouSegMax = max;
			container._ouSegH = H;
			container._ouSegPool = [];
		}
		var svgRoot = container._ouSegSvg;
		var pool = container._ouSegPool;
		var total = st.length;
		var groups = total ? Math.min(total, max) : Math.min(24, max);
		while (pool.length < groups) {
			pool.push({
				bg: el('rect', { y: 2, height: H - 4, fill: '#e8eef7' }, svgRoot),
				done: el('rect', { y: 2, height: H - 4, fill: '#3b82f6' }, svgRoot),
				run: el('rect', { y: 2, height: H - 4, rx: 1, fill: '#06b6d4', class: 'ou-seg-active' }, svgRoot)
			});
		}
		var doneN = 0, runN = 0;
		for (var i = 0; i < total; i++) {
			if (st[i] === 2) doneN++; else if (st[i] === 1) runN++;
		}
		for (var k = 0; k < pool.length; k++) {
			var slot = pool[k];
			slot.done.setAttribute('rx', Math.min(2, H / 4).toFixed(2));
			slot.bg.setAttribute('rx', Math.min(2, H / 4).toFixed(2));
			slot.bg.setAttribute('height', H - 4);
			slot.done.setAttribute('height', H - 4);
			slot.run.setAttribute('height', H - 4);
			if (k >= groups) {
				slot.bg.setAttribute('display', 'none');
				slot.done.setAttribute('display', 'none');
				slot.run.setAttribute('display', 'none');
				continue;
			}
			slot.bg.removeAttribute('display');
			var bw = W / groups;
			var ww = Math.max(0.8, bw - gap);
			var x = k * bw + gap / 2;
			slot.bg.setAttribute('x', x.toFixed(2));
			slot.bg.setAttribute('width', ww.toFixed(2));
			if (!total) {
				// Idle standby wave: reuse the run rect as a travelling pulse column.
				slot.done.setAttribute('width', '0');
				slot.run.setAttribute('x', x.toFixed(2));
				slot.run.setAttribute('width', ww.toFixed(2));
				slot.run.setAttribute('class', 'ou-seg-wave');
				if (slot.run.style) slot.run.style.animationDelay = ((k % 24) * 0.11).toFixed(2) + 's';
				continue;
			}
			slot.run.setAttribute('class', 'ou-seg-active');
			if (slot.run.style) slot.run.style.animationDelay = '0s';
			var from = Math.floor(k * total / groups);
			var to = Math.max(from + 1, Math.floor((k + 1) * total / groups));
			to = Math.min(to, total);
			var dn = 0, rn = 0;
			for (var j = from; j < to; j++) { if (st[j] === 2) dn++; else if (st[j] === 1) rn++; }
			var frac = (to - from) || 1;
			var dw = ww * (dn / frac), rw = ww * (rn / frac);
			slot.done.setAttribute('x', x.toFixed(2));
			slot.done.setAttribute('width', dw > 0.05 ? dw.toFixed(2) : '0');
			slot.run.setAttribute('x', (x + dw).toFixed(2));
			slot.run.setAttribute('width', rw > 0.05 ? rw.toFixed(2) : '0');
		}
		svgRoot.setAttribute('aria-label', total ? ('完成 ' + doneN + ' / ' + total + ' 块，传输中 ' + runN + ' 块') : '待机分段引擎就绪');
	}

	function renderSparkline(container, values, opts) {
		if (!container) return;
		opts = opts || {};
		var W = 160, H = 40, vals = (values || []).map(function (v) { return Math.max(0, Number(v) || 0); }).slice(-36);
		if (!vals.length) vals = [0, 0];
		var max = Math.max.apply(null, vals);
		var scaleMax = max > 0 ? max * 1.15 : 1;
		var pts = [];
		for (var i = 0; i < vals.length; i++) {
			var x = vals.length === 1 ? W - 4 : 3 + (W - 8) * (i / (vals.length - 1));
			var y = (H - 5) - (H - 11) * (vals[i] / scaleMax);
			pts.push([x, y]);
		}
		var d = pts.map(function (p, idx) { return (idx ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
		var area = d + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (H - 3) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - 3) + ' Z';
		var refs = container._ouSparkRefs;
		if (!refs) {
			container.innerHTML = '';
			seq += 1;
			var id = 'ou-spark-grad-' + seq;
			var svgNode = el('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'ou-spark-svg', 'aria-hidden': 'true' }, container);
			var defs = el('defs', {}, svgNode);
			var grad = el('linearGradient', { id: id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
			el('stop', { offset: '0%', 'stop-color': '#0ea5e9', 'stop-opacity': '0.32' }, grad);
			el('stop', { offset: '100%', 'stop-color': '#0ea5e9', 'stop-opacity': '0.02' }, grad);
			el('line', { x1: 0, y1: H - 3, x2: W, y2: H - 3, stroke: '#dbe7f5', 'stroke-width': 1 }, svgNode);
			var ap = el('path', { fill: 'url(#' + id + ')' }, svgNode);
			var lp = el('path', { fill: 'none', stroke: '#0284c7', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }, svgNode);
			var halo = el('circle', { r: 7, fill: '#0ea5e9', class: 'ou-spark-halo' }, svgNode);
			var dot = el('circle', { r: 2.8, fill: '#0284c7', stroke: '#ffffff', 'stroke-width': 1 }, svgNode);
			refs = container._ouSparkRefs = { area: ap, line: lp, dot: dot, halo: halo };
		}
		refs.area.setAttribute('d', area);
		refs.line.setAttribute('d', d);
		var lx = pts[pts.length - 1][0].toFixed(1), ly = pts[pts.length - 1][1].toFixed(1);
		refs.dot.setAttribute('cx', lx);
		refs.dot.setAttribute('cy', ly);
		if (refs.halo) {
			refs.halo.setAttribute('cx', lx);
			refs.halo.setAttribute('cy', ly);
		}
	}

	function cubicAt(p0, p1, p2, p3, t) {
		var u = 1 - t;
		var a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
		return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
	}

	function startHeroLoop(container, refs) {
		if (container._ouHeroLoopStarted) return;
		if (typeof window.requestAnimationFrame !== 'function') return;
		container._ouHeroLoopStarted = true;
		var lastTs = null;
		function tick(ts) {
			if (container.isConnected === false) {
				container._ouHeroLoopStarted = false;
				return;
			}
			var dt = lastTs === null ? 0.016 : Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
			lastTs = ts;
			var reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			if (!document.hidden && !reduced) {
				var mode = refs.mode || 'idle';
				var baseSpeed = (mode === 'running' || mode === 'flashing') ? 0.62 : (mode === 'paused' ? 0 : (mode === 'idle' ? 0.15 : 0.08));
				for (var i = 0; i < refs.packets.length; i++) {
					var pk = refs.packets[i];
					if (pk.lane >= refs.lanesActive) {
						pk.node.setAttribute('display', 'none');
						pk.halo.setAttribute('display', 'none');
						continue;
					}
					pk.t = (pk.t + dt * baseSpeed * pk.mul) % 1;
					pk.node.removeAttribute('display');
					pk.halo.removeAttribute('display');
					var ln = refs.lanes[pk.lane];
					var pt = cubicAt(ln.p0, ln.p1, ln.p2, ln.p3, pk.t);
					// Smooth fade-in/out near endpoints so packets emerge from cloud & enter router cleanly
					var fade = Math.min(1, Math.min(pk.t / 0.12, (1 - pk.t) / 0.12));
					pk.node.setAttribute('cx', pt[0].toFixed(2));
					pk.node.setAttribute('cy', pt[1].toFixed(2));
					pk.node.setAttribute('opacity', (0.35 + 0.65 * Math.max(0, fade)).toFixed(2));
					pk.halo.setAttribute('cx', pt[0].toFixed(2));
					pk.halo.setAttribute('cy', pt[1].toFixed(2));
					pk.halo.setAttribute('opacity', (0.08 + 0.16 * Math.max(0, fade)).toFixed(2));
				}
			}
			window.requestAnimationFrame(tick);
		}
		window.requestAnimationFrame(tick);
	}

	function renderHero(container, info) {
		if (!container) return;
		info = info || {};
		var mode = info.mode || 'idle';
		// Topology draws 5 sculpted fan-out/fan-in lanes; map worker count onto them.
		var rawLanes = Math.max(1, Math.min(10, Number(info.lanes) || 6));
		var lanes = rawLanes >= 5 ? 5 : rawLanes;
		var pct = Math.max(0, Math.min(100, Number(info.pct) || 0));
		var refs = container._ouHeroRefs;
		if (!refs) {
			container.innerHTML = '';
			seq += 1;
			var idBase = 'ou-topo-' + seq;
			var gid = idBase + '-grad';
			var hubId = idBase + '-hub';
			var haloId = idBase + '-halo';
			var svgNode = el('svg', { viewBox: '0 0 440 124', class: 'ou-hero-svg', role: 'img', 'aria-label': 'GitHub Release 到路由器的多连接实时拓扑' }, container);
			var defs = el('defs', {}, svgNode);
			var grad = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
			el('stop', { offset: '0%', 'stop-color': '#2563eb' }, grad);
			el('stop', { offset: '52%', 'stop-color': '#0ea5e9' }, grad);
			el('stop', { offset: '100%', 'stop-color': '#06b6d4' }, grad);
			var hubGrad = el('linearGradient', { id: hubId, x1: 0, y1: 0, x2: 0.8, y2: 1 }, defs);
			el('stop', { offset: '0%', 'stop-color': '#3b82f6' }, hubGrad);
			el('stop', { offset: '100%', 'stop-color': '#1d4ed8' }, hubGrad);
			var haloGrad = el('radialGradient', { id: haloId, cx: '50%', cy: '50%', r: '50%' }, defs);
			el('stop', { offset: '0%', 'stop-color': '#3b82f6', 'stop-opacity': '0.22' }, haloGrad);
			el('stop', { offset: '100%', 'stop-color': '#3b82f6', 'stop-opacity': '0' }, haloGrad);

			// 5 fan-out then fan-in bezier lanes: tight at ports, parallel-spread mid-flight.
			var ys0 = [48, 54, 60, 66, 72];
			var ysMid = [22, 41, 60, 79, 98];
			var ys1 = [44, 52, 60, 68, 76];
			var laneEls = [];
			var laneLayer = el('g', { class: 'ou-lane-layer' }, svgNode);
			for (var i = 0; i < 5; i++) {
				var p0 = [88, ys0[i]], p1 = [176, ysMid[i]], p2 = [264, ysMid[i]], p3 = [352, ys1[i]];
				var d = 'M88 ' + ys0[i] + ' C176 ' + ysMid[i] + ' 264 ' + ysMid[i] + ' 352 ' + ys1[i];
				var gLane = el('g', { class: 'ou-lane is-enabled' }, laneLayer);
				el('path', { d: d, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 2.6, 'stroke-linecap': 'round', class: 'ou-lane-base' }, gLane);
				var flow = el('path', { d: d, fill: 'none', stroke: 'url(#' + gid + ')', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-dasharray': '6 10', class: 'ou-lane-flow' }, gLane);
				laneEls.push({ group: gLane, flow: flow, p0: p0, p1: p1, p2: p2, p3: p3 });
			}

			// Glowing packet capsules travelling along the curves (JS-driven, idle motion included).
			var packets = [];
			var pktLayer = el('g', { class: 'ou-packet-layer' }, svgNode);
			for (var p = 0; p < 10; p++) {
				var li = p % 5;
				var t0 = (p < 5 ? 0.1 : 0.6) + li * 0.023;
				var ln0 = laneEls[li];
				var pt0 = cubicAt(ln0.p0, ln0.p1, ln0.p2, ln0.p3, t0 % 1);
				var halo = el('circle', { cx: pt0[0].toFixed(2), cy: pt0[1].toFixed(2), r: 7.5, fill: '#0ea5e9', opacity: '0.18', class: 'ou-packet-halo' }, pktLayer);
				var core = el('circle', { cx: pt0[0].toFixed(2), cy: pt0[1].toFixed(2), r: 3.4, fill: li % 2 ? '#0284c7' : '#2563eb', stroke: '#ffffff', 'stroke-width': 1.5, class: 'ou-hero-packet' }, pktLayer);
				packets.push({ node: core, halo: halo, lane: li, t: t0 % 1, mul: 0.88 + (li % 3) * 0.1 });
			}

			// Source hub: GitHub Release — brand mark, pulsing release-tag badge, breathing halo + slow orbit.
			el('circle', { cx: 44, cy: 60, r: 44, fill: 'url(#' + haloId + ')', class: 'ou-source-halo' }, svgNode);
			el('circle', { cx: 44, cy: 60, r: 38, fill: 'none', stroke: '#93c5fd', 'stroke-width': 1.4, 'stroke-dasharray': '3 6', class: 'ou-hero-orbit' }, svgNode);
			el('circle', { cx: 44, cy: 60, r: 30, fill: '#ffffff', stroke: '#bfdbfe', 'stroke-width': 1.5 }, svgNode);
			el('circle', { cx: 44, cy: 60, r: 25, fill: 'url(#' + hubId + ')' }, svgNode);
			el('path', { d: GITHUB_MARK, fill: '#ffffff', transform: 'translate(29.84 45.84) scale(1.18)' }, svgNode);
			var badge = el('g', { class: 'ou-release-badge' }, svgNode);
			el('circle', { cx: 65, cy: 79, r: 9.5, fill: '#ffffff', stroke: '#93c5fd', 'stroke-width': 1.4 }, badge);
			var tag = el('g', { transform: 'translate(57.56 71.56) scale(0.62)', fill: 'none', stroke: '#2563eb', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, badge);
			el('path', { d: TAG_GLYPH }, tag);
			var sourceLbl = el('text', { x: 44, y: 118, 'text-anchor': 'middle', class: 'ou-hero-node-lbl' }, svgNode); sourceLbl.textContent = 'GitHub Release';

			// Router node with integrated progress ring, orbiting track & signal waves.
			el('circle', { cx: 386, cy: 60, r: 38, fill: 'none', stroke: '#93c5fd', 'stroke-width': 1.4, 'stroke-dasharray': '3 6', class: 'ou-hero-orbit' }, svgNode);
			el('circle', { cx: 386, cy: 60, r: 31, fill: '#ffffff', stroke: '#e2e8f0', 'stroke-width': 5.5 }, svgNode);
			var arc = el('circle', { cx: 386, cy: 60, r: 31, fill: 'none', stroke: 'url(#' + gid + ')', 'stroke-width': 5.5, 'stroke-linecap': 'round', 'stroke-dasharray': '194.78', 'stroke-dashoffset': '194.78', transform: 'rotate(-90 386 60)', class: 'ou-hero-arc' }, svgNode);
			el('circle', { cx: 386, cy: 60, r: 23.5, fill: '#f8fbff', stroke: '#e2e8f0', 'stroke-width': 1 }, svgNode);
			var wavesG = el('g', { class: 'ou-signal-waves', fill: 'none', stroke: '#0ea5e9', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, svgNode);
			el('path', { d: 'M381 41.5a7 7 0 0 1 10 0' }, wavesG);
			el('path', { d: 'M378 37.5a11.5 11.5 0 0 1 16 0' }, wavesG);
			var rg = el('g', { transform: 'translate(373 46)', fill: 'none', stroke: '#1d4ed8', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svgNode);
			el('path', { d: 'M6 11.5V5M20 11.5V5' }, rg);
			el('rect', { x: 1, y: 11.5, width: 24, height: 11, rx: 3, fill: '#eff6ff' }, rg);
			el('path', { d: 'M6.5 17h.01M10.5 17h.01', 'stroke-width': 2.2 }, rg);
			el('circle', { cx: 19, cy: 17, r: 1.7, fill: '#22c55e', stroke: 'none', class: 'ou-router-led' }, rg);
			var pctLbl = el('text', { x: 386, y: 118, 'text-anchor': 'middle', class: 'ou-hero-node-lbl ou-hero-pct-lbl' }, svgNode);

			var speedText = el('text', { x: 220, y: 12, 'text-anchor': 'middle', class: 'ou-hero-speed-text' }, svgNode);
			var statusText = el('text', { x: 220, y: 118, 'text-anchor': 'middle', class: 'ou-hero-state-text' }, svgNode);
			refs = container._ouHeroRefs = { svg: svgNode, lanes: laneEls, packets: packets, speed: speedText, state: statusText, arc: arc, pctLbl: pctLbl, mode: mode, lanesActive: lanes };
		}
		refs.mode = mode;
		refs.lanesActive = lanes;
		refs.svg.setAttribute('class', 'ou-hero-svg mode-' + mode);
		refs.lanes.forEach(function (ln, idx) {
			ln.group.style.display = idx < lanes ? '' : 'none';
			ln.group.setAttribute('class', idx < lanes ? 'ou-lane is-enabled' : 'ou-lane');
		});
		refs.arc.setAttribute('stroke-dashoffset', (194.78 * (1 - pct / 100)).toFixed(2));
		refs.speed.textContent = info.speedText || '';
		refs.state.textContent = info.label || '多路传输引擎';
		refs.pctLbl.textContent = Math.round(pct) + '%';
		container.setAttribute('aria-label', (info.label || '传输引擎') + '，进度 ' + Math.round(pct) + '%');
		startHeroLoop(container, refs);
	}

	function renderRebootGraphic(container) {
		if (!container) return;
		container.innerHTML = '';
		var svgNode = el('svg', { class: 'ou-reboot-svg', viewBox: '0 0 120 120', fill: 'none', 'aria-hidden': 'true' }, container);
		el('circle', { class: 'ou-ring-1', cx: 60, cy: 60, r: 52, fill: 'none', stroke: '#dbeafe', 'stroke-width': 5 }, svgNode);
		el('circle', { class: 'ou-ring-2', cx: 60, cy: 60, r: 40, fill: 'none', stroke: '#93c5fd', 'stroke-width': 2, 'stroke-dasharray': '4 6' }, svgNode);
		el('circle', { class: 'ou-ring-progress', cx: 60, cy: 60, r: 46, fill: 'none', stroke: '#2563eb', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': '160 290' }, svgNode);
		el('circle', { cx: 60, cy: 60, r: 28, fill: '#eff6ff' }, svgNode);
		var g = el('g', { transform: 'translate(48 48)', fill: 'none', stroke: '#2563eb', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, svgNode);
		el('path', { d: 'M12 3v9' }, g);
		el('path', { d: 'M18.4 6.6a9 9 0 1 1-12.8 0' }, g);
	}

	window.OUIcons = {
		svg: svg,
		createIcon: createIcon,
		mountIcons: mountIcons,
		toNums: toNums,
		renderRing: renderRing,
		renderSegments: renderSegments,
		renderSparkline: renderSparkline,
		renderHero: renderHero,
		renderRebootGraphic: renderRebootGraphic
	};
})(window, document);
