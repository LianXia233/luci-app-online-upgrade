'use strict';

/* Minimal fake-DOM smoke test for icons.js (no browser dependency in CI). */

const assert = require('node:assert/strict');
const path = require('node:path');

const stats = { created: 0, removed: 0 };

class ClassList {
	constructor(node) {
		this.node = node;
		this.set = new Set();
	}
	_sync() {
		this.node.attributes['class'] = Array.from(this.set).join(' ');
	}
	add(...names) { names.forEach((n) => this.set.add(n)); this._sync(); }
	remove(...names) { names.forEach((n) => this.set.delete(n)); this._sync(); }
	contains(name) { return this.set.has(name); }
}

class FakeNode {
	constructor(tag) {
		this.tagName = String(tag).toUpperCase();
		this.attributes = {};
		this.children = [];
		this.parentNode = null;
		this.style = {};
		this.textContent = '';
		this.classList = new ClassList(this);
		this._innerHTML = '';
	}
	set className(v) {
		this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean));
		this.classList._sync();
	}
	get className() { return this.attributes['class'] || ''; }
	set innerHTML(html) {
		this._innerHTML = String(html || '');
		this.children.forEach((c) => { c.parentNode = null; });
		this.children = [];
		// createIcon wraps a single <svg>...</svg> string via a <span>.
		if (this.tagName === 'SPAN' && /^\s*<svg\b/.test(this._innerHTML)) {
			const clsMatch = this._innerHTML.match(/class="([^"]*)"/);
			const child = new FakeNode('svg');
			if (clsMatch) child.className = clsMatch[1];
			this.appendChild(child);
		}
	}
	get innerHTML() { return this._innerHTML; }
	get firstElementChild() { return this.children[0] || null; }
	get childElementCount() { return this.children.length; }
	appendChild(child) {
		if (child.parentNode) child.parentNode.removeChild(child);
		child.parentNode = this;
		this.children.push(child);
		return child;
	}
	removeChild(child) {
		const i = this.children.indexOf(child);
		if (i >= 0) { this.children.splice(i, 1); stats.removed += 1; }
		child.parentNode = null;
		return child;
	}
	setAttribute(k, v) {
		const val = String(v);
		this.attributes[k] = val;
		if (k === 'class') {
			this.classList.set = new Set(val.split(/\s+/).filter(Boolean));
		}
	}
	removeAttribute(k) { delete this.attributes[k]; }
	getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; }
	walk(fn) {
		fn(this);
		this.children.forEach((c) => c.walk(fn));
	}
}

global.window = {};
global.document = {
	createElementNS: (_ns, tag) => { stats.created += 1; return new FakeNode(tag); },
	createElement: (tag) => { stats.created += 1; return new FakeNode(tag); },
	querySelectorAll: () => []
};

require(path.join(__dirname, '..', 'root/www/luci-static/resources/online-upgrade/icons.js'));
const OU = global.window.OUIcons;
assert.ok(OU, 'OUIcons must be exported on window');

function assertCleanAttrs(root, label) {
	root.walk((n) => {
		for (const [k, v] of Object.entries(n.attributes)) {
			assert.ok(!/NaN|Infinity|undefined/.test(String(v)), `${label}: bad ${k}="${v}"`);
		}
	});
}

// 1. Static string icon API & fallback
assert.ok(OU.svg('download').startsWith('<svg'), 'icon svg root');
assert.ok(OU.svg('nonexistent-icon').includes('<circle'), 'unknown icon falls back to info shape');

// 2. Slot mounting moves legacy svg classes to inner <svg>
const slotA = new FakeNode('span'); slotA.className = 'ou-head-icon ou-icon-slot';
slotA.setAttribute('data-ou-icon', 'chip');
const slotB = new FakeNode('span'); slotB.className = 'ou-btn-svg ou-icon-slot';
slotB.setAttribute('data-ou-icon', 'refresh');
const fakeRoot = { querySelectorAll: () => [slotA, slotB] };
OU.mountIcons(fakeRoot);
assert.equal(slotA.getAttribute('data-icon-mounted'), '1');
assert.equal(slotB.getAttribute('data-icon-mounted'), '1');
assert.ok(!slotA.classList.contains('ou-head-icon'), 'slot drops legacy shape class');
assert.ok(slotA.firstElementChild.classList.contains('ou-head-icon'), 'inner svg keeps sizing class');
assert.equal(slotB.firstElementChild.tagName, 'SVG');

// 3. Segments: node count bounded by 3*max and rect pool reused without churn
const seg = new FakeNode('div');
OU.renderSegments(seg, '', { max: 48, height: 20 });
const initialRectNodes = seg.firstElementChild.childElementCount;
assert.ok(initialRectNodes <= 3 * 48, `empty segments node count ${initialRectNodes}`);
const removedBeforeUpdates = stats.removed;
const huge = 'DRP'.repeat(50000);
OU.renderSegments(seg, huge, { max: 48, height: 20 });
assert.ok(seg.firstElementChild.childElementCount <= 3 * 48, '100k chunk states still bounded');
const highWaterNodes = seg.firstElementChild.childElementCount;
const createdAfterPoolWarm = stats.created;
for (let i = 0; i < 25; i++) {
	OU.renderSegments(seg, i % 2 ? 'DDDRRPP' : 'RRRRRRRR', { max: 48, height: 20 });
}
assert.equal(seg.firstElementChild.childElementCount, highWaterNodes, 'pool stays at high-water mark without shrink churn');
assert.equal(stats.removed, removedBeforeUpdates, 'segment updates never remove nodes');
assert.equal(stats.created, createdAfterPoolWarm, 'segment updates never create nodes once pool warmed');
assertCleanAttrs(seg, 'segments');

// 4. Sparkline, ring, hero update attributes without rebuilding DOM
const spark = new FakeNode('div');
OU.renderSparkline(spark, [0, 10, 5, 20], {});
const sparkPath = spark._ouSparkRefs.line;
OU.renderSparkline(spark, [], {});
assert.equal(spark._ouSparkRefs.line, sparkPath, 'sparkline reuses path node');
assertCleanAttrs(spark, 'sparkline');
assert.ok(spark._ouSparkRefs.line.getAttribute('d').length > 0);

const ring = new FakeNode('div');
OU.renderRing(ring, 250, {});
const ringSvg = ring._ouRingRefs.svg;
OU.renderRing(ring, -20, {});
assert.equal(ring._ouRingRefs.svg, ringSvg, 'ring svg reused');
assertCleanAttrs(ring, 'ring');

const hero = new FakeNode('div');
OU.renderHero(hero, { mode: 'running', pct: 42, lanes: 5, speedText: '8.1 MB/s', label: '多路传输' });
const heroSvg = hero._ouHeroRefs.svg;
OU.renderHero(hero, { mode: 'paused', pct: 42, lanes: 6, label: '已暂停' });
assert.equal(hero._ouHeroRefs.svg, heroSvg, 'hero svg reused');
assert.equal(heroSvg.getAttribute('class'), 'ou-hero-svg mode-paused');
assertCleanAttrs(hero, 'hero');

const reboot = new FakeNode('div');
OU.renderRebootGraphic(reboot);
assert.equal(reboot.firstElementChild.getAttribute('class'), 'ou-reboot-svg');
assertCleanAttrs(reboot, 'reboot');

console.log('icons_smoke: all assertions passed');
