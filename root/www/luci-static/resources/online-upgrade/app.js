/* luci-app-online-upgrade v2 —— 原生 JS 前端（不依赖 LuCI 框架）。
 * RPC：通过 uhttpd-mod-ubus 以 JSON-RPC 调用 luci.online-upgrade 对象。
 * 会话令牌：使用 LuCI 管理会话 Cookie（调度器会话本身就是一个
 * ubus 会话），并以服务端注入的全局变量作为兜底。 */
(function () {
	'use strict';

	/* ---------------- 会话 ---------------- */

	function readCookie(name) {
		var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
		return m ? decodeURIComponent(m[1]) : '';
	}

	function luciSession() {
		try { return (window.L && window.L.env && window.L.env.sessionid) || ''; }
		catch (e) { return ''; }
	}

	var SID = window.__OU_SESSION__ || luciSession() ||
		readCookie('sysauth_https') || readCookie('sysauth_http') || readCookie('sysauth') || '';

	/* ---------------- ubus JSON-RPC 调用 ---------------- */

	var rpcId = 0;

	// 浏览器原生网络错误（fetch 被中止/连接重置/服务重启断连）翻译成可读文案，
	// 避免界面直接暴露英文 “Failed to fetch”。
	function isNetworkFetchError(e) {
		if (!e) return false;
		if (e.name === 'TypeError') return true;
		var m = String(e.message || e);
		return m.indexOf('Failed to fetch') >= 0 || m.indexOf('Load failed') >= 0 ||
			m.indexOf('NetworkError') >= 0;
	}

	function ubus(method, params) {
		return fetch('/ubus/', {
			method: 'POST',
			credentials: 'same-origin',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				jsonrpc: '2.0', method: 'call',
				params: [SID, 'luci.online-upgrade', method, params || {}],
				id: ++rpcId
			})
		}).catch(function (e) {
			if (isNetworkFetchError(e)) {
				var ne = new Error('无法连接路由器后台（服务重启中或网络瞬断）');
				ne.transient = true;
				throw ne;
			}
			throw e;
		}).then(function (r) {
			if (r.status === 403 || r.status === 401)
				throw new Error('会话已过期,请刷新页面重新登录 LuCI');
			return r.json();
		}).then(function (res) {
			if (res.error) {
				if (res.error.code === -32002)
					throw new Error('权限不足（Access denied）：插件可能刚升级但 rpcd 未重载。'
						+ '请重新登录 LuCI 后刷新页面；若仍失败，在设备上执行 '
						+ '/etc/init.d/rpcd restart，并确认已安装最新版本插件。');
				throw new Error('RPC error ' + res.error.code
					+ (res.error.message ? '：' + res.error.message : ''));
			}
			var result = res.result;
			if (!Array.isArray(result)) throw new Error('invalid rpc reply');
			if (result[0] !== 0) throw new Error('ubus error ' + result[0] + (SID ? '' : '(未获取到会话)'));
			return result[1];
		});
	}

	/* ---------------- 工具函数 ---------------- */

	function $(id) { return document.getElementById(id); }

	function esc(s) {
		return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}

	function fmtSize(n) {
		n = Number(n) || 0;
		if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
		if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
		if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
		return n + ' B';
	}

	function fmtTime(ts) {
		ts = Number(ts) || 0;
		if (!ts) return '—';
		var d = new Date(ts * 1000);
		function p(x) { return (x < 10 ? '0' : '') + x; }
		return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
			' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
	}

	function hint(id, text, cls) {
		var el = $(id);
		if (!el) return;
		el.textContent = text || '';
		el.className = 'ou-hint hint' + (cls ? ' ' + cls : '');
	}

	function setText(id, text) {
		var el = $(id);
		if (el) el.textContent = text;
	}

	var pollTimer = null;
	var pollGeneration = 0;

	function stopPoll() {
		pollGeneration += 1;
		if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
	}

	function setBusy(btnId, busy, label) {
		var b = $(btnId);
		if (!b) return;
		b.disabled = !!busy;
		if (label !== undefined) {
			var txt = b.querySelector('.btn-label') || b.querySelector('span:not(.ou-icon-slot)');
			if (txt) txt.textContent = label;
			else if (!b.querySelector('.ou-icon-slot')) b.textContent = label;
		}
	}

	function slotHtml(name, cls) {
		var svg = (window.OUIcons && window.OUIcons.svg) ? window.OUIcons.svg(name, '') : '';
		return '<span class="ou-icon-slot' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + svg + '</span>';
	}

	/* ---------------- 通用弹窗 ---------------- */

	var dialogResolve = null;
	var dialogPrevFocus = null;
	var dialogOnClose = null;
	var OU_DIALOG_ICONS = {
		primary: (window.OUIcons ? OUIcons.svg('shield') : ''),
		danger: (window.OUIcons ? OUIcons.svg('alert') : ''),
		warning: (window.OUIcons ? OUIcons.svg('alert') : ''),
		success: (window.OUIcons ? OUIcons.svg('check') : '')
	};

	function ouDialog(opts) {
		opts = opts || {};
		return new Promise(function (resolve) {
			var root = $('ou-dialog');
			if (!root) {
				// 极端降级：模板缺失时仍然保证操作可继续。
				resolve(window.confirm(opts.message || ''));
				return;
			}
			if (dialogResolve) {
				var previous = dialogResolve;
				dialogResolve = null;
				if (dialogOnClose) {
					try { dialogOnClose(); } catch (e) { /* ignore */ }
				}
				previous(false);
			}
			dialogResolve = resolve;
			dialogOnClose = opts.onClose || null;
			dialogPrevFocus = document.activeElement;
			var tone = opts.tone || 'primary';
			if (!OU_DIALOG_ICONS[tone]) tone = 'primary';
			var alertOnly = !!opts.alertOnly;

			root.className = 'ou-dialog tone-' + tone + (opts.wide ? ' is-wide' : '');
			root.style.display = 'flex';
			root.setAttribute('aria-hidden', 'false');
			setText('ou-dialog-title', opts.title || '请确认');
			setText('ou-dialog-eyebrow', opts.eyebrow || (alertOnly ? '提示' : '确认操作'));
			$('ou-dialog-icon').innerHTML = OU_DIALOG_ICONS[tone];

			var body = $('ou-dialog-body');
			var html = opts.html ? opts.html :
				('<p class="ou-dialog-message">' + esc(opts.message || '') + '</p>');
			if (!opts.html && opts.detail) {
				html += '<div class="ou-dialog-detail">' + esc(opts.detail) + '</div>';
			}
			body.innerHTML = html;
			body.scrollTop = 0;

			var cancel = $('ou-dialog-cancel');
			var confirm = $('ou-dialog-confirm');
			cancel.classList.toggle('is-hidden', alertOnly);
			cancel.textContent = opts.cancelText || '取消';
			confirm.textContent = opts.confirmText || (alertOnly ? '知道了' : '确定');
			confirm.className = 'btn ou-btn ' + (tone === 'danger' ? 'ou-btn-danger' :
				tone === 'warning' ? 'ou-btn-warning' : 'ou-btn-primary');

			syncBodyLock();
			// 先强制提交初始 transform，再同步添加 is-open；
			// 不依赖 requestAnimationFrame（部分 WebView/无头环境不会触发）。
			void root.offsetWidth;
			root.classList.add('is-open');
			setTimeout(function () {
				if (!dialogResolve) return;
				(alertOnly ? confirm : cancel).focus();
			}, 60);
		});
	}

	function finishDialog(ok) {
		var root = $('ou-dialog');
		var resolve = dialogResolve;
		if (!root || !resolve) return;
		dialogResolve = null;
		var onClose = dialogOnClose;
		dialogOnClose = null;
		root.classList.remove('is-open');
		root.setAttribute('aria-hidden', 'true');
		syncBodyLock();
		if (dialogPrevFocus && dialogPrevFocus.focus) {
			try { dialogPrevFocus.focus(); } catch (e) { /* ignore */ }
		}
		dialogPrevFocus = null;
		setTimeout(function () {
			if (!dialogResolve) root.style.display = 'none';
		}, 240);
		resolve(ok === true);
		if (onClose) {
			try { onClose(); } catch (e) { /* ignore */ }
		}
	}

	function ouConfirm(opts) { return ouDialog(opts); }

	function ouAlert(opts) {
		opts = opts || {};
		var copy = {};
		for (var k in opts) {
			if (Object.prototype.hasOwnProperty.call(opts, k)) copy[k] = opts[k];
		}
		copy.alertOnly = true;
		return ouDialog(copy);
	}

	function bindDialog() {
		var root = $('ou-dialog');
		if (!root) return;
		$('ou-dialog-cancel').addEventListener('click', function () { finishDialog(false); });
		$('ou-dialog-confirm').addEventListener('click', function () { finishDialog(true); });
		$('ou-dialog-close').addEventListener('click', function () { finishDialog(false); });
		var backdrop = root.querySelector('[data-ou-dialog-dismiss]');
		if (backdrop) backdrop.addEventListener('click', function () { finishDialog(false); });
		document.addEventListener('keydown', function (e) {
			if (!dialogResolve) return;
			if (e.key === 'Escape') {
				e.preventDefault();
				finishDialog(false);
				return;
			}
			if (e.key !== 'Tab') return;
			var buttons = root.querySelectorAll('.ou-dialog-panel button:not([disabled])');
			var visible = [];
			for (var i = 0; i < buttons.length; i++) {
				if (buttons[i].offsetParent !== null) visible.push(buttons[i]);
			}
			if (!visible.length) return;
			var first = visible[0];
			var last = visible[visible.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		});
	}

	/* ---------------- 模块抽屉 / 底部面板 ---------------- */

	// 四个功能模块统一走同一套控制器：桌面端右侧抽屉，移动端底部面板。
	// 遮罩层与 ESC 均不关闭面板，只能点「关闭」按钮，避免误触丢失配置。
	var activeDrawer = null;
	var drawerLastFocus = null;
	var configBaseline = null;

	function syncBodyLock() {
		var need = !!dialogResolve || !!activeDrawer;
		document.body.classList.toggle('ou-modal-open', need);
	}

	function drawerRoot(name) {
		return $('drawer-' + name);
	}

	function configFormValues() {
		var card = $('card-config');
		if (!card) return null;
		var out = {};
		card.querySelectorAll('input, select, textarea').forEach(function (el) {
			if (!el.id || el.type === 'file') return;
			out[el.id] = el.value;
		});
		return out;
	}

	function configDirty() {
		if (!configBaseline) return false;
		var now = configFormValues();
		if (!now) return false;
		for (var k in configBaseline) {
			if (Object.prototype.hasOwnProperty.call(configBaseline, k) &&
				String(now[k]) !== String(configBaseline[k])) return true;
		}
		return false;
	}

	function setConfigBaseline() {
		configBaseline = configFormValues();
		updateDrawerDirty('config');
	}

	function isDrawerDirty(name) {
		return name === 'config' && configDirty();
	}

	function updateDrawerDirty(name) {
		var pill = $(name + '-dirty');
		if (!pill) return;
		pill.hidden = !isDrawerDirty(name);
	}

	function openDrawer(name) {
		var root = drawerRoot(name);
		if (!root || activeDrawer) return;
		drawerLastFocus = document.activeElement;
		activeDrawer = name;
		root.classList.add('is-open');
		root.setAttribute('aria-hidden', 'false');
		syncBodyLock();
		if (name === 'config') updateDrawerDirty('config');
		if (name === 'states') loadStates();
		if (name === 'backup') refreshBackups();
		if (name === 'plugin') loadPluginInfo();
		var focusTries = 0;
		function focusCloseWhenReady() {
			if (activeDrawer !== name || focusTries++ > 30) return;
			var panel = root.querySelector('.ou-drawer-panel') || root;
			if (document.activeElement && panel.contains(document.activeElement)) return;
			var btn = root.querySelector('[data-ou-drawer-close]');
			if (btn) {
				try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
				if (document.activeElement === btn) return;
			}
			requestAnimationFrame(focusCloseWhenReady);
		}
		focusCloseWhenReady();
	}

	function closeDrawerNow(name) {
		var root = drawerRoot(name);
		if (!root) return;
		root.classList.remove('is-open');
		root.setAttribute('aria-hidden', 'true');
		if (activeDrawer === name) activeDrawer = null;
		syncBodyLock();
		if (drawerLastFocus && drawerLastFocus.focus) {
			try { drawerLastFocus.focus(); } catch (e) { /* ignore */ }
		}
		drawerLastFocus = null;
	}

	function requestCloseDrawer(name) {
		if (activeDrawer !== name) return;
		if (!isDrawerDirty(name)) {
			closeDrawerNow(name);
			return;
		}
		ouConfirm({
			tone: 'warning',
			eyebrow: '未保存的修改',
			title: '放弃本次修改？',
			message: '「仓库与更新源配置」还有未保存的修改。\n关闭面板会丢弃这些修改，且无法撤销。',
			confirmText: '放弃并关闭',
			cancelText: '继续编辑'
		}).then(function (ok) {
			if (ok) {
				closeDrawerNow(name);
				return;
			}
			var root = drawerRoot(name);
			var btn = root && root.querySelector('[data-ou-drawer-close]');
			if (btn) btn.focus();
		});
	}

	function bindDrawers() {
		document.querySelectorAll('[data-ou-drawer-open]').forEach(function (btn) {
			btn.addEventListener('click', function () {
				openDrawer(btn.getAttribute('data-ou-drawer-open'));
			});
		});
		document.querySelectorAll('[data-ou-drawer-close]').forEach(function (btn) {
			btn.addEventListener('click', function () {
				requestCloseDrawer(btn.getAttribute('data-ou-drawer-close'));
			});
		});
		// 配置表单变化时点亮「未保存」标记；程序化填入的字段在对应操作里手动刷新。
		var configCard = $('card-config');
		if (configCard) {
			configCard.addEventListener('input', function () { updateDrawerDirty('config'); });
			configCard.addEventListener('change', function () { updateDrawerDirty('config'); });
		}
		// 抽屉内焦点循环；ESC 不关闭（与遮罩一致，只认明确的关闭按钮）。
		document.addEventListener('keydown', function (e) {
			if (!activeDrawer || dialogResolve) return;
			if (e.key === 'Escape') {
				e.preventDefault();
				return;
			}
			if (e.key !== 'Tab') return;
			var root = drawerRoot(activeDrawer);
			if (!root) return;
			var nodes = root.querySelectorAll('.ou-drawer-panel button:not([disabled]), ' +
				'.ou-drawer-panel input:not([disabled]), .ou-drawer-panel select:not([disabled]), ' +
				'.ou-drawer-panel textarea:not([disabled]), .ou-drawer-panel summary, ' +
				'.ou-drawer-panel a[href]');
			var visible = [];
			for (var i = 0; i < nodes.length; i++) {
				if (nodes[i].offsetParent !== null) visible.push(nodes[i]);
			}
			if (!visible.length) return;
			var first = visible[0];
			var last = visible[visible.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		});
	}

	/* ---------------- detached 运行状态的新旧判定 ---------------- */

	// rpcd 以 detached 方式启动 check/upgrade，点击后第一次轮询读到的往往还是
	// 上一次运行留下的终态（failed / check_done）。用「写入者 pid」判断新旧：
	// 新进程必然会写入不同的 pid，而浏览器与路由器的时钟可能不一致，不能用
	// 客户端时间戳比较。pid 缺失（旧版本写入的状态文件）时退化为时间戳比较。
	var pollBaseline = { pid: null, ts: 0 };
	var pollFilter = false;

	function snapshotStatus() {
		return ubus('get_status').then(function (st) {
			pollBaseline = {
				pid: (st && st.pid != null) ? st.pid : null,
				ts: Number((st && st.ts) || 0)
			};
		}).catch(function () {
			pollBaseline = { pid: null, ts: 0 };
		});
	}

	function isFreshRun(st) {
		if (!st) return false;
		if (st.pid != null && pollBaseline.pid != null)
			return st.pid !== pollBaseline.pid;
		return Number(st.ts || 0) > pollBaseline.ts;
	}

	/* ---------------- 状态卡片 ---------------- */

	var lastCheck = null;

	// 判定矩阵的每一档都给出用户可读文案，界面上既能看出命中哪条规则，
	// 也能看出是哪一步没通过（机型未匹配 / 架构未声明 / 架构冲突）。
	var ARCH_CHECK_TEXT = {
		ok: '架构一致',
		conflict: '架构冲突',
		undeclared: '资产未声明架构',
		unknown: '本机架构未知'
	};
	var MODEL_CHECK_TEXT = {
		exact: '机型匹配',
		partial: '机型部分匹配',
		rule: '命中配置规则',
		unmatched: '未匹配机型'
	};
	var RELATION_TEXT = {
		newer: '目标版本更高',
		same: '同版本',
		older: '目标版本更低',
		unknown: '版本无法比较'
	};
	// 版本判定的三种状态：可信可判定 / 弱依据可疑 / 确实无法比较。
	// 无法比较不等于阻断，只是把依据说清楚后按「升级到该发布版本」处理。
	var STATE_TEXT = {
		decidable: '版本可判定',
		suspect: '判定依据较弱',
		incomparable: '版本无法比较'
	};
	var STATE_DESC = {
		decidable: '本地与目标都取到了可信版本号，可直接比较版本方向',
		suspect: '本地版本来自构建时间、修订号或包版本等弱依据，方向仅供参考',
		incomparable: '取不到可比较的本地版本号，按「将升级到该发布版本」处理；机型、架构与哈希校验仍然生效'
	};
	var CONFIDENCE_TEXT = {
		strong: '可信',
		weak: '弱',
		none: '无'
	};
	var HASH_SOURCE_TEXT = {
		expected_sha256: '配置中的自定义校验值',
		config: '配置中的自定义校验值',
		release_asset: 'Release 校验清单',
		checksum_asset: 'Release 校验清单',
		asset_digest: 'GitHub 官方摘要（SHA256）',
		release_body: 'Release 说明正文',
		none: '未提供校验依据'
	};

	function compatLevel(ci) {
		if (!ci) return 'compatible';
		return ci.level || (ci.can_upgrade ? 'compatible' : 'incompatible');
	}

	// 同版本不构成「有更新」：既不能出现「有新版本」引导，也不能把普通升级摆成主操作，
	// 只保留显式点击的强制升级（同版本重装）。
	var FORCE_LABEL_SAME = '同版本重装';

	function sameVersionChecked() {
		return !!(lastCheck && lastCheck.version && lastCheck.version.relation === 'same');
	}

	function forceLabel() {
		return sameVersionChecked() ? FORCE_LABEL_SAME : '强制更新';
	}

	// .ou-container .ou-btn 带 display:inline-flex !important，inline 的 display:none 会被压过，
	// 所以按钮显隐统一走 is-hidden 类，同版本时才能真正把「立即升级」收起来。
	function showBtn(id, on) {
		var el = $(id);
		if (!el) return;
		if (on) el.classList.remove('is-hidden');
		else el.classList.add('is-hidden');
		el.style.display = on ? '' : 'none';
	}

	function tagChip(text, cls, title) {
		return '<span class="ou-tag-chip' + (cls ? ' ' + cls : '') + '"' +
			(title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
	}

	function factRow(label, valueHtml, opts) {
		opts = opts || {};
		return '<div class="ou-fact' + (opts.wide ? ' ou-fact-wide' : '') + '">' +
			'<span class="ou-fact-label">' + esc(label) + '</span>' +
			'<span class="ou-fact-value' + (opts.mono ? ' ou-mono' : '') + '">' + valueHtml + '</span>' +
			'</div>';
	}

	function setEvidenceState(text, cls) {
		var el = $('evidence-state');
		if (!el) return;
		el.className = 'ou-evidence-state' + (cls ? ' ' + cls : '');
		el.textContent = text;
	}

	function setEvidenceExpanded(open) {
		var panel = $('check-evidence');
		var btn = $('evidence-toggle');
		var detail = $('evidence-detail');
		if (panel) panel.classList.toggle('is-open', !!open);
		if (btn) {
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
			var label = btn.querySelector('.ou-ev-label') || btn.querySelector('span:not(.ou-icon-slot)');
			if (label) {
				var basisList = $('evidence-basis');
				var count = basisList ? basisList.children.length : 0;
				label.textContent = (open ? '收起详情' : '判定详情') + (!open && count ? ' (' + count + ')' : '');
			}
		}
		if (detail) detail.open = !!open && !detail.classList.contains('is-hidden');
	}

	function hideEvidenceDetail() {
		var d = $('evidence-detail');
		if (d) d.classList.add('is-hidden');
		var l = $('evidence-release-link');
		if (l) l.classList.add('is-hidden');
	}

	function renderEvidenceLoading() {
		setEvidenceState('检测中', 'busy');
		setText('evidence-verdict', '正在连接 GitHub 并读取 Release 清单，请稍候…');
		if ($('evidence-chips')) $('evidence-chips').innerHTML = '';
		if ($('evidence-facts')) $('evidence-facts').innerHTML = '';
		setEvidenceExpanded(false);
		hideEvidenceDetail();
	}

	function renderEvidenceError(msg) {
		setEvidenceState('检测异常', 'err');
		setText('evidence-verdict', msg || '检测失败');
		if ($('evidence-chips')) $('evidence-chips').innerHTML = '';
		if ($('evidence-facts')) {
			$('evidence-facts').innerHTML = factRow('错误信息', esc(msg || '检测失败'), { wide: true });
		}
		setEvidenceExpanded(false);
		hideEvidenceDetail();
	}

	// 把检测结果拆成「结论 / 短标签 / 关键事实 / 可展开依据」四层。
	// 长值（规则正则、板型、哈希）进入事实网格并允许任意换行，
	// 不再挤在标题旁形成参差的标签流。
	function renderEvidence(ci, res, lv, hasUpdate, sameVersion) {
		var dev = res.device || {};
		var ver = res.version || {};
		var latest = res.latest || {};
		var checks = (ci && ci.checks) || {};
		var stateText = hasUpdate ? '发现新版本' : '已是最新';
		var stateCls = 'ok';
		if (lv === 'incompatible') { stateText = '固件不匹配'; stateCls = 'err'; }
		else if (lv === 'warning') { stateText = '需人工核对'; stateCls = 'warn'; }
		else if (lv === 'unknown') { stateText = '适配未知'; stateCls = 'warn'; }
		else if (sameVersion) { stateText = '已是最新（同版本）'; stateCls = 'ok'; }
		else if (ver.relation === 'older') { stateText = '目标版本更低'; stateCls = 'warn'; }
		else if (hasUpdate && ver.state && ver.state !== 'decidable') { stateText = '发现新版本（依据较弱）'; stateCls = 'warn'; }
		setEvidenceState(stateText, stateCls);

		setText('evidence-verdict', res.reason || '检测完成');

		var chips = [];
		if (ci) {
			var ccls = lv === 'compatible' ? 'ou-chip-ok'
				: (lv === 'warning' || lv === 'unknown') ? 'ou-chip-warn' : 'ou-chip-err';
			chips.push(tagChip(ci.badge || '适配评估', ccls, ci.reason || ''));
		}
		if (ver.relation) {
			var rcls = ver.relation === 'newer' ? 'ou-chip-ok'
				: ver.relation === 'older' ? 'ou-chip-err'
				: ver.relation === 'same' ? '' : 'ou-chip-warn';
			chips.push(tagChip(RELATION_TEXT[ver.relation] || ver.relation, rcls));
		}
		if (ver.state) {
			chips.push(tagChip(STATE_TEXT[ver.state] || ver.state,
				ver.state === 'decidable' ? 'ou-chip-ok' : 'ou-chip-warn', STATE_DESC[ver.state] || ''));
		}
		var chipsEl = $('evidence-chips');
		if (chipsEl) chipsEl.innerHTML = chips.join('');

		var facts = [];
		var model = (ci && ci.detected_model) || dev.model || '未知';
		var board = dev.board_name || dev.board_id || '—';
		var arch = dev.arch || (ci && ci.detected_arch) || '未知';
		var pkgArch = (dev.pkg_arch && dev.pkg_arch !== arch) ? '（' + dev.pkg_arch + '）' : '';
		facts.push(factRow('本机身份',
			'<span class="ou-fact-strong">' + esc(model) + '</span> · board ' + esc(board) +
			' · ' + esc(arch) + esc(pkgArch), { wide: true }));

		facts.push(factRow('机型通道',
			'<span class="ou-fact-strong">' + esc(MODEL_CHECK_TEXT[checks.model] || '未比对') + '</span>' +
			(ci && ci.detected_model ? ' · 识别为 ' + esc(ci.detected_model) : '')));

		facts.push(factRow('架构通道',
			'<span class="ou-fact-strong">' + esc(ARCH_CHECK_TEXT[checks.arch] || '未比对') + '</span>' +
			' · 资产 ' + esc((ci && ci.asset_arch) || '未声明') +
			' → 本机 ' + esc((ci && ci.device_arch) || '未知')));

		var target = ver.target || latest.version || '未知';
		var local = ver.local || '无法取到';
		facts.push(factRow('版本通道',
			'目标 <span class="ou-fact-strong">v' + esc(target) + '</span>' +
			' · ' + esc(RELATION_TEXT[ver.relation] || '无法比较') +
			' · 本地 ' + esc(local)));

		var conf = CONFIDENCE_TEXT[ver.local_confidence] || ver.local_confidence || '未知';
		var basisScore = (typeof ver.local_basis_score === 'number') ? ver.local_basis_score : null;
		facts.push(factRow('本地版本依据',
			esc(ver.local_source_text || ver.local_source || '来源未知') +
			' · 可信度 <span class="ou-fact-strong">' + esc(conf) + '</span>' +
			(basisScore !== null ? ' · 强度 <span class="ou-fact-strong">' + basisScore + '/100</span>' : '') +
			(ver.state ? ' · ' + esc(STATE_TEXT[ver.state] || ver.state) : '')));

		if (latest.version_evidence) {
			facts.push(factRow('目标版本识别',
				esc(latest.version_source || '来源未知') + ' · ' + esc(latest.version_evidence) +
				(latest.version_fragment ? ' · 片段 <span class="ou-mono">' + esc(latest.version_fragment) + '</span>' : '')));
		}

		var hashVal;
		if (latest.sha256) {
			hashVal = esc((latest.sha256_source ? (HASH_SOURCE_TEXT[latest.sha256_source] || latest.sha256_source) : '来源未知')) +
				' · <span class="ou-mono">' + esc(latest.sha256.substring(0, 16)) + '…</span>';
		} else {
			hashVal = '<span class="ou-fact-muted">无上游校验依据，下载后仅记录本地 SHA256</span>';
		}
		facts.push(factRow('校验依据', hashVal));

		facts.push(factRow('发布信息',
			'标签 ' + esc(res.resolved_tag || latest.version || '—') +
			' · ' + esc(latest.updated_local || '—') +
			' · ' + esc(latest.size_human || '—')));

		if (ci && ci.matched_rule) {
			facts.push(factRow('命中配置规则', esc(ci.matched_rule), { wide: true, mono: true }));
		}
		var factsEl = $('evidence-facts');
		if (factsEl) factsEl.innerHTML = facts.join('');

		var basis = (ci && ci.basis) || [];
		if (ver.local_evidence) {
			basis = basis.concat(String(ver.local_evidence).split('；').filter(Boolean).map(function (e) {
				return '版本依据：' + e;
			}));
		}
		if (ver.local_advice) basis = basis.concat(['版本建议：' + ver.local_advice]);
		if (latest.tag_version && typeof latest.tag_version_agree === 'boolean') {
			basis = basis.concat(['标签 ' + latest.tag_version + ' 与目标版本 ' +
				(ver.target || latest.version || '未知') +
				(latest.tag_version_agree ? ' 一致' : ' 不一致（以资产名为准，建议核对）')]);
		}
		var detail = $('evidence-detail');
		var list = $('evidence-basis');
		if (list) {
			list.innerHTML = basis.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('');
		}
		if ($('evidence-basis-count')) {
			$('evidence-basis-count').textContent = basis.length + ' 条';
		}
		if (detail) detail.classList.toggle('is-hidden', basis.length === 0);

		var link = $('evidence-release-link');
		if (link) {
			if (res.release_url) {
				link.href = res.release_url;
				link.classList.remove('is-hidden');
			} else {
				link.classList.add('is-hidden');
			}
		}
		setEvidenceExpanded(false);
	}

	function renderCheckResult(res) {
		lastCheck = res;
		var badge = $('status-badge');
		var box = $('check-result-box');
		if (!res || res.ok !== true) {
			var errText = (res && res.error) ? res.error : '检测失败';
			hint('check-result', errText, 'err');
			if (box) box.className = 'ou-notice-box err';
			if (badge) {
				badge.className = 'ou-status-pill err';
				badge.innerHTML = '<span class="ou-dot err"></span> 检测异常';
			}
			renderEvidenceError(errText);
			showBtn('btn-force', true);
			showBtn('btn-upgrade', false);
			return;
		}

		var latest = res.latest || {};
		setText('latest-name', latest.name);
		setText('new-ver', latest.version || res.resolved_tag || '未解析版本');
		setText('latest-size', latest.size_human);
		setText('latest-time', latest.updated_local);

		var hashStatus = $('latest-hash-status');
		if (hashStatus) {
			if (latest.sha256) {
				var shortH = latest.sha256.substring(0, 8) + '...' +
					latest.sha256.substring(latest.sha256.length - 8);
					hashStatus.textContent = 'SHA256: ' + shortH;
					hashStatus.title = '完整 SHA256: ' + latest.sha256 + ' (来源: ' +
						(HASH_SOURCE_TEXT[latest.sha256_source] || latest.sha256_source || '未知') + ')';
			} else {
				// 上游既没有校验单也没有正文哈希时，下载后只能记录本地哈希，
				// 不能对外宣称「已校验」，否则等于给出虚假的安全承诺。
				hashStatus.textContent = '无校验依据，仅记录本地哈希';
				hashStatus.title = '上游未提供校验清单或期望哈希，下载后只记录本地 SHA256，无法比对校验';
			}
		}

		var ci = res.compatibility || null;
		var lv = compatLevel(ci);
		var compatBadgeEl = $('latest-compat-badge');
		if (compatBadgeEl) {
			if (ci) {
				var cls = lv === 'compatible' ? 'ok'
					: (lv === 'warning' || lv === 'unknown') ? 'warn' : 'err';
				compatBadgeEl.innerHTML = '<span class="ou-compat-chip ' + cls + '">' +
					esc(ci.badge || '适配评估') + '</span>';
				compatBadgeEl.title = ci.reason || '';
			} else {
				compatBadgeEl.textContent = '未经适配判定';
			}
		}

		var hasUpdate = res.has_update === true;
		var ver = res.version || null;
		var sameVersion = !!(ver && ver.relation === 'same');
		renderEvidence(ci, res, lv, hasUpdate, sameVersion);

		var msg;
		var lvl;

		if (lv === 'incompatible') {
			msg = '固件与本机不匹配，已阻止升级: ' + (ci.reason || '');
			lvl = 'err';
			if (badge) {
				badge.className = 'ou-status-pill err';
				badge.innerHTML = '<span class="ou-dot err"></span> 固件不匹配';
			}
		} else if (lv === 'warning') {
			msg = (sameVersion
				? '需人工核对后才可重装本机固件(同版本重装): '
				: '需人工核对后才可升级: ') + (ci.reason || '') +
				(sameVersion
					? '。确认无误后可用「强制升级」重装。'
					: '。确认无误后可用「强制更新」继续。');
			lvl = 'warn';
			if (badge) {
				badge.className = 'ou-status-pill update';
				badge.innerHTML = '<span class="ou-dot update"></span> 需人工核对';
			}
		} else if (lv === 'unknown') {
			msg = (sameVersion
				? '无法确认该固件是否适配本机，已是最新同版本: '
				: '无法确认是否适配本机，未自动判定为可升级: ') + (ci.reason || '') +
				(sameVersion
					? '。如确认该文件适用于本机，可用「强制升级」重装。'
					: '。如确认该文件适用于本机，可用「强制更新」并显式确认。');
			lvl = 'warn';
			if (badge) {
				badge.className = 'ou-status-pill update';
				badge.innerHTML = '<span class="ou-dot update"></span> 无法确认适配';
			}
		} else if (sameVersion) {
			// 同版本：不出现「有新版本 / 发现更新」引导，也不把普通升级按钮当成主操作，
			// 只保留显式点击的强制升级（同版本重装）。详细依据放在证据面板，
			// 这里只给下一步动作，避免同一句话重复两遍。
			msg = '无需升级：当前固件与 Release 同版本。如需同版本重装，请点击「同版本重装」。';
			if (ver.state === 'suspect') msg += ' 本地版本依据较弱，仅供参考。';
			lvl = 'ok';
			if (badge) {
				badge.className = 'ou-status-pill ok';
				badge.innerHTML = '<span class="ou-dot ok"></span> 已是最新（同版本）';
			}
		} else if (hasUpdate) {
			var v = ver || {};
			if (v.state === 'incomparable') {
				// 取不到本地版本号不等于「不能升级」：明确说明依据后放行，
				// 但把仍然生效的安全闸一起讲清楚，避免用户以为跳过了校验。
				msg = (res.reason || ('将升级到 ' + (v.target || '该发布版本'))) +
					'。这不会跳过任何安全检查：机型匹配、架构匹配与 SHA-256 校验照旧生效。';
				lvl = 'warn';
				if (badge) {
					badge.className = 'ou-status-pill update';
					badge.innerHTML = '<span class="ou-dot update"></span> 有新版本（版本无法比较）';
				}
			} else if (v.state === 'suspect') {
				msg = (res.reason || '发现新版本') +
					'。本地版本依据较弱，建议核对后再升级。';
				lvl = 'warn';
				if (badge) {
					badge.className = 'ou-status-pill update';
					badge.innerHTML = '<span class="ou-dot update"></span> 有新版本（依据较弱）';
				}
			} else {
				msg = '发现新版本 v' + (v.target || latest.version || '') + '，可点击「立即升级」开始更新。';
				lvl = 'ok';
				if (badge) {
					badge.className = 'ou-status-pill update';
					badge.innerHTML = '<span class="ou-dot update"></span> 有新版本';
				}
			}
		} else {
			// 目标版本低于当前时 has_update=false，但这不是「已是最新」：
			// 必须明确告诉用户「不执行降级」，并保留强制升级入口的解释。
			if (ver && ver.relation === 'older') {
				msg = res.reason || '目标版本低于当前版本，不执行降级；如确需降级请使用「强制升级」。';
				lvl = 'warn';
				if (badge) {
					badge.className = 'ou-status-pill update';
					badge.innerHTML = '<span class="ou-dot update"></span> 不执行降级';
				}
			} else {
				msg = res.reason || '已是最新版本';
				lvl = 'ok';
				if (badge) {
					badge.className = 'ou-status-pill ok';
					badge.innerHTML = '<span class="ou-dot ok"></span> 已是最新';
				}
			}
		}

		hint('check-result', msg, lvl);
		if (box) box.className = 'ou-notice-box' + (lvl === 'ok' ? ' ok' : (lvl === 'err' ? ' err' : ''));
		showBtn('btn-upgrade', lv === 'compatible' && hasUpdate && !sameVersion);
		if ($('btn-force')) {
			showBtn('btn-force', true);
			$('btn-force').title = sameVersion
				? '当前固件与 Release 同版本：这是同版本重装，不是升级，仅在你需要重刷固件时手动使用'
				: (ver && ver.relation === 'older'
					? '目标版本低于当前固件，强制模式将执行降级刷写'
					: (lv === 'compatible'
						? '即使已是最新版本也重新下载刷写'
						: '跳过适配判定与版本方向检查，强制下载并刷写'));
			setBusy('btn-force', false, forceLabel());
		}
	}

	function runCheck() {
		setBusy('btn-check', true, '检查中...');
		setBusy('btn-upgrade', true);
		setBusy('btn-force', true);
		hint('check-result', '正在连接云端检查固件更新...');
		renderEvidenceLoading();
		var box = $('check-result-box');
		if (box) box.className = 'ou-notice-box';
		var badge = $('status-badge');
		if (badge) {
			badge.className = 'ou-status-pill update';
			badge.innerHTML = '<span class="ou-dot update"></span> 检测中';
		}
		stopPoll();
		var skipped = 0;

		function finishCheck() {
			stopPoll();
			refreshLog();
			setBusy('btn-check', false, '检查更新');
			setBusy('btn-upgrade', false, '立即升级');
			setBusy('btn-force', false, forceLabel());
		}

		snapshotStatus().then(function () {
			pollFilter = true;
			return ubus('check');
		}).then(function (r) {
			// ubus 在 result[0]==0 时直接 resolve 业务 payload，撞锁的
			// {ok:false,error} 不会 reject；不判 ok 就会把「没启动」当成「已启动」，
			// 白等 20 秒后只给一句泛化提示。
			if (r && r.ok === false) {
				hint('check-result', r.error || '检测未能启动', 'err');
				renderEvidenceError(r.error || '检测未能启动');
				if (box) box.className = 'ou-notice-box err';
				finishCheck();
				return;
			}
			function checkTick() {
				if (skipped > 20) {
					hint('check-result', '未读取到本次检测的状态，可能有另一个操作正在进行，详见运行日志', 'err');
					finishCheck();
					return;
				}
				ubus('get_status').then(function (st) {
					if (pollFilter) {
						if (!isFreshRun(st)) { skipped++; return; }
						pollFilter = false;
					}
					if (st.stage === 'check_done' && st.result) {
						renderCheckResult(st.result);
						finishCheck();
						// 「检查更新」已在后端先刷新四套远程状态，这里直接重读缓存，
						// 让「远程状态与统一诊断」跟本次检测同步更新。
						loadStates();
					} else if (st.stage === 'check_failed' || st.stage === 'failed') {
						renderCheckResult({ ok: false, error: st.error || st.msg || '检测失败' });
						finishCheck();
						loadStates();
					}
				}).catch(function () { /* transient rpc errors during poll: ignore */ });
			}
			checkTick();
			pollTimer = setInterval(checkTick, 1000);
		}).catch(function (e) {
			hint('check-result', '检测请求失败: ' + e.message, 'err');
			renderEvidenceError('检测请求失败: ' + e.message);
			if (box) box.className = 'ou-notice-box err';
			finishCheck();
		});
	}

	/* ---------------- 升级流程 ---------------- */

	function showRebootOverlay() {
		stopPoll();
		var ov = $('reboot-overlay');
		if (!ov || ov.style.display === 'flex') return;
		ov.style.display = 'flex';
		var seconds = 120;
		var cd = $('reboot-countdown');
		cd.textContent = seconds;
		var timer = setInterval(function () {
			seconds--;
			if (cd) cd.textContent = Math.max(seconds, 0);
		}, 1000);

		// 只探测当前浏览器正在使用的同源管理地址（保留域名 / 端口映射 / 非默认网段等访问方式），
		// 绝不跳转默认 mDNS 主机名或硬编码网关 IP 等外部地址；
		// 且必须收到正常 HTTP 响应（非 502/503 等网关未就绪状态）才直接刷新当前页面。
		var ping = setInterval(function () {
			var c = new AbortController();
			var to = setTimeout(function () { try { c.abort(); } catch (e) {} }, 3000);
			fetch(location.origin + '/cgi-bin/luci/', {
				method: 'HEAD', cache: 'no-store', signal: c.signal
			}).then(function (r) {
				clearTimeout(to);
				if (!r || !r.ok) return; // 反向代理 502/503 或 uhttpd 尚未就绪：继续等待
				clearInterval(ping);
				clearInterval(timer);
				// 直接刷新浏览器当前页面（带防缓存戳，避开旧 LuCI HTML 缓存）
				hardRefreshPage();
			}).catch(function () { clearTimeout(to); });
		}, 3000);
	}

	var STAGE_TEXT = {
		checking: '正在检查固件更新...',
		check_done: '检测完成',
		check_failed: '检测失败',
		downloading: '正在下载固件...',
		paused: '下载已暂停，点击「继续」恢复',
		downloaded: '固件下载完成',
		saving: '记录固件版本...',
		backing_up: '正在创建配置备份...',
		backup_done: '备份完成',
		flashing: '正在刷写固件,配置将自动恢复!',
		restore_done: '配置恢复完成',
		aborted: '下载已取消',
		failed: '操作失败'
	};

	function updatePipeline(stage) {
		var sEnv = $('step-env'), sDl = $('step-dl'), sBackup = $('step-backup'), sFlash = $('step-flash');
		if (!sEnv || !sDl || !sBackup || !sFlash) return;
		[sEnv, sDl, sBackup, sFlash].forEach(function (el) { el.className = 'ou-step-node'; });
		if (stage === 'checking' || stage === 'check_done') {
			sEnv.className = 'ou-step-node active';
		} else if (stage === 'downloading') {
			sEnv.className = 'ou-step-node done';
			sDl.className = 'ou-step-node active';
		} else if (stage === 'downloaded' || stage === 'saving' || stage === 'backing_up' || stage === 'backup_done') {
			sEnv.className = 'ou-step-node done';
			sDl.className = 'ou-step-node done';
			sBackup.className = 'ou-step-node active';
		} else if (stage === 'flashing' || stage === 'restore_done') {
			sEnv.className = 'ou-step-node done';
			sDl.className = 'ou-step-node done';
			sBackup.className = 'ou-step-node done';
			sFlash.className = 'ou-step-node active';
		}
	}

	function setStatusBadge(text, cls) {
		var b = $('status-badge');
		if (!b) return;
		b.className = 'ou-status-pill ' + (cls || 'ok');
		b.innerHTML = '';
		var dot = document.createElement('span');
		dot.className = 'ou-dot ' + (cls || 'ok');
		b.appendChild(dot);
		b.appendChild(document.createTextNode(' ' + text));
	}

	function setProgressBadge(text, cls) {
		var b = $('progress-stage-badge');
		if (!b) return;
		b.className = 'ou-status-pill ' + (cls || 'update');
		b.innerHTML = '';
		var dot = document.createElement('span');
		dot.className = 'ou-dot ' + (cls || 'update');
		b.appendChild(dot);
		b.appendChild(document.createTextNode(' ' + text));
	}

	var lastStatusSnapshot = null;

	function renderProgress(st) {
		if (!$('card-progress') || !st) return;
		lastStatusSnapshot = st;
		$('card-progress').style.display = '';
		var pct = Math.max(0, Math.min(100, Number(st.pct) || 0));
		$('progress-bar').style.width = pct + '%';
		$('progress-pct').textContent = Math.round(pct) + '%';
		$('progress-text').textContent = st.error || st.msg || STAGE_TEXT[st.stage] || st.stage || '就绪';
		updatePipeline(st.stage);

		var map = {
			downloading: ['多路下载中', 'update', '下载中', 'update'],
			paused: ['下载已暂停', 'warn', '已暂停', 'warn'],
			downloaded: ['校验与收尾', 'update', '下载完成', 'ok'],
			saving: ['写入校验', 'update', '校验中', 'update'],
			backing_up: ['备份配置', 'update', '备份中', 'update'],
			backup_done: ['准备刷写', 'update', '待刷写', 'update'],
			flashing: ['正在刷写', 'update', '刷写中', 'update'],
			failed: ['任务失败', 'err', '失败', 'err'],
			aborted: ['任务已停止', 'warn', '已停止', 'warn']
		};
		var m = map[st.stage];
		if (st.stage === 'downloaded' && (pollMode === 'download' || (st.result && st.result.firmware))) {
			m = ['下载完成', 'ok', '下载完成', 'ok'];
		}
		if (m) {
			setStatusBadge(m[0], m[1]);
			setProgressBadge(m[2], m[3]);
		}
		$('card-progress').classList.toggle('is-error', st.stage === 'failed');
		$('card-progress').classList.toggle('is-paused', st.stage === 'paused');
		// Feed live status numbers into telemetry immediately (1s cadence),
		// even while TaskStore history is throttled to 5s writes.
		renderLiveTelemetry(lastTasks || []);
		updateHeroTelemetry();
	}

	function handlePollStop(st, mode) {
		// Caller stops polling first (which increments generation).
		if (st.stage === 'flashing') {
			showRebootOverlay();
			refreshTasks();
			return;
		}
		refreshTasks();
		if (st.stage === 'failed') {
			setBusy('btn-check', false, '检查更新');
			// Only explicit full-upgrade flow exposes force-flash on failure.
			if (mode === 'upgrade') showBtn('btn-force', true);
			if (st.error) hint('task-hint', st.error, 'err');
			hint('check-result', (mode === 'download' ? '固件下载失败：' : '操作失败：') + (st.error || st.msg || '未知错误'), 'err');
			return;
		}
		if (st.stage === 'aborted') {
			setBusy('btn-check', false, '检查更新');
			hint('task-hint', '任务已停止，已下载分块与断点文件已保留，可再次开始续传。', 'warn');
			hint('check-result', st.error || '下载已停止，断点已保留', 'warn');
			return;
		}
		if (st.stage === 'downloaded') {
			$('card-progress').style.display = '';
			$('card-progress').classList.add('is-download-only');
			setBusy('btn-check', false, '检查更新');
			hint('task-hint', st.msg || '固件已下载并通过校验，未执行刷写。', 'ok');
			hint('check-result', '固件已下载并通过校验（未执行刷写）', 'ok');
		}
	}

	function pollUpgrade(mode) {
		stopPoll();
		var gen = pollGeneration;
		var localMode = mode || 'auto';
		var skipped = 0;
		var ticks = 0;
		var tickRunning = false;
		pollMode = localMode;
		if ($('card-progress')) {
			$('card-progress').classList.toggle('is-download-only', localMode === 'download');
		}
		function isTerminal(st) {
			if (!st || !st.stage) return false;
			if (st.stage === 'flashing' || st.stage === 'failed' || st.stage === 'aborted') return true;
			// download_only() writes result.firmware; full run() uses bare stage "downloaded" mid-flight.
			if (st.stage === 'downloaded') {
				if (localMode === 'download') return true;
				if (localMode === 'auto' && st.result && st.result.firmware) return true;
			}
			return false;
		}
		function tick() {
			if (gen !== pollGeneration || tickRunning) return;
			tickRunning = true;
			ticks++;
			var wantLog = (ticks === 1 || ticks % 3 === 0);
			Promise.all([
				ubus('get_status'),
				wantLog ? ubus('get_log') : Promise.resolve(null)
			]).then(function (rs) {
				if (gen !== pollGeneration) return;
				var st = rs[0] || {};
				var lg = rs[1];
				if (pollFilter) {
					if (!isFreshRun(st)) {
						if (++skipped > 20) {
							stopPoll();
							hint('check-result', '未读取到本次任务状态，可能有其他操作正在执行，请查看运行日志。', 'err');
						}
						return;
					}
					pollFilter = false;
				}
				if (lg && lg.log) renderLog(lg.log);
				renderProgress(st);
				if (isTerminal(st)) {
					stopPoll();
					handlePollStop(st, localMode);
					return;
				}
				if (ticks % 2 === 0) refreshTasks();
			}).catch(function () { /* keep polling; device may reboot mid-poll */ })
				.finally(function () { tickRunning = false; });
		}
		tick();
		pollTimer = setInterval(tick, 1000);
	}

	function startUpgrade(isForce) {
		var ci = lastCheck && lastCheck.compatibility;
		var lv = compatLevel(ci);
		var same = sameVersionChecked();
		if (!isForce && lv !== 'compatible') {
			hint('check-result', '当前目标固件未通过适配判定，需用「强制更新」并显式确认后才能继续', 'warn');
			return;
		}
		if (!isForce && same) {
			// 同版本不提供普通升级入口，重装只能显式走强制升级
			hint('check-result', '当前固件与 Release 同版本，普通升级不适用；如需重装请使用「强制升级」', 'warn');
			return;
		}
		var title = isForce
			? (same ? '同版本重装固件' : '强制更新固件')
			: '开始在线固件升级';
		var message = isForce
			? (same
				? '当前固件与 Release 为同一版本，这是重装而不是升级。\n强制模式会跳过适配判定与版本方向检查。\n系统仍会备份配置、下载并校验固件后再刷写。\n请勿断电！'
				: '强制模式会跳过适配判定与版本方向检查（目标固件可能无法确认是否适配本机，或版本低于当前）。\n系统仍会备份配置、下载并校验固件后再刷写。\n请勿断电！')
			: '系统将自动：备份配置 → 多线程下载固件 → 校验 → 刷写（自动恢复配置） → 重启。\n请勿断电！';
		ouConfirm({
			tone: isForce ? 'danger' : 'primary',
			eyebrow: isForce ? '强制刷写' : '在线升级',
			title: title,
			message: message,
			confirmText: isForce ? (same ? '确认重装' : '继续强制升级') : '开始升级'
		}).then(function (ok) {
			if (ok) doStartUpgrade(isForce);
		});
	}

	function doStartUpgrade(isForce) {
		var same = sameVersionChecked();
		var forceBtn = $('btn-force');
		var hadForce = !!(forceBtn && forceBtn.style.display !== 'none' && !forceBtn.classList.contains('is-hidden'));
		setBusy('btn-upgrade', true, '启动中...');
		setBusy('btn-force', true, '启动中...');
		stopPoll();
		snapshotStatus().then(function () {
			pollFilter = true;
			return ubus('start_upgrade', { force: isForce === true });
		}).then(function (r) {
			if (r && r.ok === false) {
				showBtn('btn-upgrade', !same);
				showBtn('btn-force', hadForce);
				setBusy('btn-upgrade', false, '升级');
				setBusy('btn-force', false, forceLabel());
				$('card-progress').style.display = 'none';
				hint('check-result', r.error || '升级未能启动', 'err');
				return;
			}
			showBtn('btn-upgrade', false);
			showBtn('btn-force', false);
			setBusy('btn-upgrade', false, '升级');
			setBusy('btn-force', false, forceLabel());
			$('card-progress').style.display = '';
			pollUpgrade('upgrade');
		}).catch(function (e) {
			showBtn('btn-upgrade', !same);
			showBtn('btn-force', hadForce);
			setBusy('btn-upgrade', false, '升级');
			setBusy('btn-force', false, forceLabel());
			hint('check-result', '升级请求失败: ' + e.message, 'err');
		});
	}

	/* ---------------- 下载任务 ---------------- */

	var taskTimer = null;
	var taskActive = null;
	var taskDetailTimer = null;
	var taskDetailId = null;
	var lastTasks = [];
	var tasksLoaded = false;
	var tasksInFlight = false;
	var taskFailCount = 0;
	var taskCommandInFlight = null;
	var taskStartInFlight = false;
	var taskFilter = 'all';
	var taskExpanded = false;
	var taskListFingerprint = '';
	var taskPluginRunning = false;
	var speedHistory = {};
	var lastSpeedSampleTs = 0;
	var pollMode = 'auto';
	var lastControlTask = null;

	function stopTaskDetail() {
		if (taskDetailTimer) { clearInterval(taskDetailTimer); taskDetailTimer = null; }
		taskDetailId = null;
	}

	function fmtSpeed(bps) {
		var n = Number(bps || 0);
		if (n <= 0) return '0 KB/s';
		if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB/s';
		if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB/s';
		if (n >= 1024) return (n / 1024).toFixed(1) + ' KB/s';
		return Math.round(n) + ' B/s';
	}

	function fmtEta(t) {
		if (!t || t.state !== 'running') return '';
		var total = Number(t.total) || 0, done = Number(t.done) || 0, speed = Number(t.speed_bps) || 0;
		if (total <= done || speed < 2048) return '';
		var sec = Math.max(1, Math.round((total - done) / speed));
		if (sec < 60) return sec + ' 秒';
		if (sec < 3600) return Math.ceil(sec / 60) + ' 分钟';
		return (sec / 3600).toFixed(1) + ' 小时';
	}

	function taskStateLabel(s) {
		var m = { running: '下载中', paused: '已暂停', done: '已完成', failed: '失败', aborted: '已停止' };
		return m[s] || s || '未知';
	}

	function taskDisplayState(t) {
		if (t && t.kind === 'plugin' && t.state === 'running') {
			var reason = t.reason || '';
			if (reason.indexOf('正在安装') >= 0 || reason.indexOf('安装插件包') >= 0) return '安装中';
			if (reason.indexOf('校验') >= 0) return '校验中';
		}
		return taskStateLabel(t && t.state);
	}

	function taskSourceHost(t) {
		var u = (t && (t.url || t.source)) || '';
		if (!u) return '自动线路';
		try {
			var a = document.createElement('a');
			a.href = u;
			return a.host || '远端线路';
		} catch (e) { return '远端线路'; }
	}

	function taskShortTime(ts) {
		if (!ts) return '';
		var d = new Date(Number(ts) * 1000);
		if (isNaN(d.getTime())) return '';
		function p(n) { return n < 10 ? '0' + n : '' + n; }
		return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
	}

	function taskChunkSummary(t) {
		var s = t.chunk_states || '';
		var done = 0;
		for (var i = 0; i < s.length; i++) if (s.charAt(i) === 'D') done++;
		return { done: done || Number(t.chunks_done) || 0, total: Number(t.chunks_total) || s.length || 0 };
	}

	function mergeLiveStatusIntoTask(task, st) {
		if (!task || !st) return task;
		if (st.stage !== 'downloading' && st.stage !== 'paused') return task;
		if (st.done === undefined && st.pct === undefined) return task;
		var copy = {};
		Object.keys(task).forEach(function (k) { copy[k] = task[k]; });
		['done', 'total', 'speed_bps', 'workers', 'segments', 'chunk_size', 'chunks_total', 'chunks_done', 'chunks_running'].forEach(function (k) {
			if (st[k] !== undefined) copy[k] = st[k];
		});
		if (st.chunk_states) copy.chunk_states = st.chunk_states;
		if (st.stage === 'paused') { copy.state = 'paused'; copy.speed_bps = 0; }
		else if (copy.state !== 'paused') { copy.state = 'running'; }
		if (copy.total > 0) copy.progress = Math.min(100, (Number(copy.done) || 0) * 100 / Number(copy.total));
		return copy;
	}

	function findTaskByOwner(list, tid, kind) {
		if (tid) {
			for (var i = 0; i < list.length; i++) if (list[i].id === tid) return list[i];
		}
		for (var j = 0; j < list.length; j++) {
			var st = list[j].state;
			if ((st === 'running' || st === 'paused') && (!kind || list[j].kind === kind)) return list[j];
		}
		return null;
	}

	function mergeLiveSnapshots(list, fwSt, plSt) {
		var out = list.slice();
		if (fwSt && (fwSt.stage === 'downloading' || fwSt.stage === 'paused')) {
			var target = findTaskByOwner(out, fwSt.task_id, 'firmware');
			if (!target) target = findTaskByOwner(out, fwSt.task_id, null);
			if (target) {
				for (var i = 0; i < out.length; i++) {
					if (out[i].id === target.id) out[i] = mergeLiveStatusIntoTask(out[i], fwSt);
				}
			}
		}
		if (plSt && (plSt.state === 'downloading' || plSt.state === 'paused') && plSt.done !== undefined) {
			var pt = findTaskByOwner(out, plSt.task_id, 'plugin');
			if (pt) {
				var pst = {
					stage: plSt.state === 'paused' ? 'paused' : 'downloading',
					done: plSt.done, total: plSt.total || pt.total,
					speed_bps: plSt.speed_bps, chunk_states: plSt.chunk_states,
					segments: plSt.segments, workers: plSt.workers, chunks_done: plSt.chunks_done,
					chunks_total: plSt.chunks_total, chunks_running: plSt.chunks_running
				};
				for (var j = 0; j < out.length; j++) {
					if (out[j].id === pt.id) out[j] = mergeLiveStatusIntoTask(out[j], pst);
				}
			}
		}
		return out;
	}

	function recordSpeedSample(id, bps) {
		if (!id) return;
		var arr = speedHistory[id] || (speedHistory[id] = []);
		arr.push(Math.max(0, Number(bps) || 0));
		if (arr.length > 36) arr.splice(0, arr.length - 36);
	}

	function sortedTasks(list) {
		return (list || []).slice().sort(function (a, b) {
			var aa = (a.state === 'running' || a.state === 'paused') ? 1 : 0;
			var bb = (b.state === 'running' || b.state === 'paused') ? 1 : 0;
			if (aa !== bb) return bb - aa;
			return (Number(b.created) || 0) - (Number(a.created) || 0);
		});
	}

	function isTaskRunning(t) { return t && (t.state === 'running' || t.state === 'paused'); }

	function syncTaskButtons() {
		// Legacy signature kept for any external caller.
		if (arguments.length) {
			var activeArg = arguments[0];
			if (typeof activeArg === 'string') {
				for (var i = 0; i < lastTasks.length; i++) {
					if (lastTasks[i].state === activeArg && (activeArg === 'running' || activeArg === 'paused')) { lastControlTask = lastTasks[i]; break; }
				}
			}
		}
		var locked = !!taskCommandInFlight || !!taskStartInFlight;
		var t = lastControlTask;
		var state = t ? t.state : null;
		var anyActive = false;
		for (var j = 0; j < lastTasks.length; j++) if (isTaskRunning(lastTasks[j])) anyActive = true;
		setBusy('btn-start-download', locked || anyActive, '下载固件');
		setBusy('btn-pause-download', locked || state !== 'running', '暂停');
		setBusy('btn-resume-download', locked || state !== 'paused', '继续');
		setBusy('btn-cancel-download', locked || (state !== 'running' && state !== 'paused'), '停止');
	}

		function chunkStatesFor(t) {
		if (!t) return '';
		if (t.state === 'done') {
			var n = Math.max(1, Math.min(512, Number(t.chunks_total) || Number(t.segments) || 1));
			return new Array(n + 1).join('D');
		}
		return t.chunk_states || '';
	}
	function taskItemHtml(t) {
		var running = isTaskRunning(t);
		var total = Number(t.total) || 0, done = Number(t.done) || 0;
		var pct = total > 0 ? Math.min(100, Math.round(done * 100 / total * 10) / 10) : (t.state === 'done' ? 100 : 0);
		var isPlugin = t.kind === 'plugin';
		var chunks = taskChunkSummary(t);
		var host = taskSourceHost(t);
		var sizeTxt = total > 0 ? (fmtSize(done) + ' / ' + fmtSize(total)) : fmtSize(done);
		var sub = [];
		sub.push(sizeTxt);
		if (t.state === 'running' && t.speed_bps > 0) sub.push(fmtSpeed(t.speed_bps));
		var eta = fmtEta(t);
		if (eta) sub.push('剩 ' + eta);
		if (chunks.total > 0 && t.state !== 'done') sub.push(chunks.done + '/' + chunks.total + ' 块');
		else if (t.segments && t.state !== 'done') sub.push((t.segments || 0) + ' 连接');
		var reason = (t.reason || '').trim();
		// Generic completion/install reasons add little value when the status pill already says it.
		var showNote = reason && reason !== '已完成' && reason !== '已下载并校验' && reason !== '正在多路下载' && reason !== '正在下载' && reason !== taskDisplayState(t);
		var segHtml = t.chunk_states
			? '<div class="ou-titem-segs" data-row-seg="' + esc(t.id) + '"></div>'
			: '<div class="ou-titem-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
		return '<div class="ou-titem' + (running ? ' is-active' : '') + '" role="listitem" data-row-id="' + esc(t.id) + '">' +
			'<div class="ou-titem-main">' +
				'<div class="ou-titem-file">' +
					'<span class="ou-titem-kind-icon' + (isPlugin ? ' is-plugin' : '') + '">' + slotHtml(isPlugin ? 'package' : 'chip') + '</span>' +
					'<div class="ou-titem-file-copy">' +
						'<span class="ou-titem-name" title="' + esc(t.name || t.id) + '">' + esc(t.name || '未命名任务') + '</span>' +
						'<div class="ou-titem-meta-line"><span class="ou-titem-kind-tag' + (isPlugin ? ' plugin' : '') + '">' + (isPlugin ? '插件' : '固件') + '</span><span title="' + esc(t.url || '') + '">' + esc(host + (t.created ? ' · ' + taskShortTime(t.created) : '')) + '</span></div>' +
					'</div>' +
				'</div>' +
				'<div class="ou-titem-prog">' +
					'<div class="ou-titem-prog-top"><span class="ou-tstate st-' + esc(t.state) + '">' + esc(taskDisplayState(t)) + '</span><strong>' + pct.toFixed(pct % 1 ? 1 : 0) + '%</strong></div>' +
					segHtml +
					'<div class="ou-titem-prog-sub"><span>' + esc(sub.join(' · ')) + '</span></div>' +
				'</div>' +
				'<div class="ou-titem-actions">' +
					'<button type="button" class="ou-icon-act" data-act="detail" data-task-id="' + esc(t.id) + '" title="任务详情" aria-label="查看任务详情">' + slotHtml('search') + '</button>' +
					(!running ? '<button type="button" class="ou-icon-act is-danger" data-act="delete" data-task-id="' + esc(t.id) + '" title="删除记录" aria-label="删除任务记录">' + slotHtml('trash') + '</button>' : '') +
				'</div>' +
			'</div>' +
			(showNote ? '<p class="ou-titem-note' + (t.state === 'failed' ? ' is-err' : '') + '" title="' + esc(reason) + '">' + esc(reason) + '</p>' : '') +
		'</div>';
	}

	function renderTaskList() {
		var host = $('task-list');
		if (!host) return;
		var all = sortedTasks(lastTasks);
		var activeCount = all.filter(isTaskRunning).length;
		var histCount = all.length - activeCount;
		document.querySelectorAll('[data-task-filter]').forEach(function (b) {
			var k = b.getAttribute('data-task-filter');
			b.classList.toggle('is-active', k === taskFilter);
			b.textContent = k === 'all' ? ('全部 ' + all.length) : k === 'active' ? ('进行中 ' + activeCount) : ('历史 ' + histCount);
		});
		setText('task-count-badge', String(all.length));

		var visible = all.filter(function (t) {
			if (taskFilter === 'active') return isTaskRunning(t);
			if (taskFilter === 'history') return !isTaskRunning(t);
			return true;
		});
		var limit = taskExpanded ? visible.length : (taskFilter === 'history' ? 6 : Math.max(4, visible.filter(isTaskRunning).length + 3));
		var shown = visible.slice(0, limit);
		var moreBtn = $('btn-task-more');
		if (moreBtn) {
			var hiddenCount = visible.length - shown.length;
			moreBtn.style.display = hiddenCount > 0 || taskExpanded ? '' : 'none';
			moreBtn.classList.toggle('is-hidden', !(hiddenCount > 0 || taskExpanded));
			moreBtn.textContent = taskExpanded ? '收起列表' : ('展开其余 ' + hiddenCount + ' 条');
		}
		var html = shown.length ? shown.map(taskItemHtml).join('') : '<div class="ou-titem-empty">' +
			(taskFilter === 'active' ? '当前没有进行中的下载任务' : taskFilter === 'history' ? '暂无历史下载记录' : '暂无下载任务，点击上方「下载固件」开始') + '</div>';
		var fp = taskFilter + '|' + taskExpanded + '|' + shown.map(function (t) {
			return [t.id, t.state, t.done, Math.round(Number(t.speed_bps) || 0), t.reason, t.chunk_states, t.chunks_running].join(':');
		}).join('|');
		if (fp !== taskListFingerprint) {
			taskListFingerprint = fp;
			var prevFocus = document.activeElement;
			var focusAct = prevFocus && host.contains(prevFocus) ? prevFocus.getAttribute('data-act') : null;
			var focusId = prevFocus && host.contains(prevFocus) ? prevFocus.getAttribute('data-task-id') : null;
			host.innerHTML = html;
			if (window.OUIcons) {
				shown.forEach(function (t) {
					var box = host.querySelector('[data-row-seg="' + t.id + '"]');
					if (box) OUIcons.renderSegments(box, chunkStatesFor(t), { max: 36, height: 11 });
				});
			}
			if (focusAct && focusId) {
				var next = host.querySelector('[data-act="' + focusAct + '"][data-task-id="' + focusId + '"]');
				if (next) { try { next.focus(); } catch (e) {} }
			}
		}
		if (window.OUIcons) {
			shown.forEach(function (t) {
				var box = host.querySelector('[data-row-seg="' + t.id + '"]');
				if (box && box.childElementCount === 0) OUIcons.renderSegments(box, chunkStatesFor(t), { max: 36, height: 11 });
			});
		}
	}

	function liveDisplayTask(list) {
		var sorted = sortedTasks(list);
		var st = lastStatusSnapshot || {};
		var active = null, activePlugin = null;
		for (var i = 0; i < sorted.length; i++) {
			if (sorted[i].state === 'running' || sorted[i].state === 'paused') {
				if (sorted[i].kind !== 'plugin' && !active) active = sorted[i];
				if (sorted[i].kind === 'plugin' && !activePlugin) activePlugin = sorted[i];
			}
		}
		var stBusy = st.stage === 'downloading' || st.stage === 'paused';
		if (active && stBusy) return mergeLiveStatusIntoTask(active, st);
		if (active) return active;
		if (stBusy && (st.done !== undefined || st.pct !== undefined)) {
			return {
				id: st.task_id || '__live__', name: st.result && st.result.firmware || '固件多连接传输',
				state: st.stage === 'paused' ? 'paused' : 'running',
				done: Number(st.done) || 0, total: Number(st.total) || 0,
				speed_bps: st.stage === 'paused' ? 0 : (Number(st.speed_bps) || 0),
				chunk_states: st.chunk_states || '', chunks_done: st.chunks_done || 0,
				chunks_total: st.chunks_total || 0, chunks_running: st.chunks_running || 0,
				segments: st.segments || st.workers || 0, workers: st.workers || 0
			};
		}
		if (activePlugin) return activePlugin;
		return sorted.length ? sorted[0] : null;
	}

	function renderLiveTelemetry(list) {
		if (!$('task-live-panel')) return;
		var t = liveDisplayTask(list || []);
		if (!window.OUIcons) return;
		if (!t) {
			OUIcons.renderRing($('task-live-ring'), 0, { tone: 'muted', label: '就绪' });
			OUIcons.renderSegments($('task-live-segments'), '', { max: 32, height: 20 });
			OUIcons.renderSparkline($('task-speed-spark'), [], {});
			setText('task-live-name', '暂无下载任务');
			setText('task-live-state', '空闲');
			$('task-live-state').className = 'ou-tlive-state';
			$('task-live-speed').textContent = '0 KB/s';
			$('task-live-metrics').innerHTML = '<span>多连接引擎就绪</span><span>断点自动续传</span>';
			setText('task-summary-line', '断点自动保留 · 停止后可续传');
			return;
		}
		var total = Number(t.total) || 0, done = Number(t.done) || 0;
		var pct = total > 0 ? Math.min(100, done * 100 / total) : (t.state === 'done' ? 100 : (Number(t.progress) || 0));
		var tone = t.state === 'paused' ? 'amber' : t.state === 'done' ? 'green' : t.state === 'failed' ? 'red' : t.state === 'aborted' ? 'muted' : 'blue';
		var shortLabel = taskDisplayState(t).replace('下载中', '传输中');
		OUIcons.renderRing($('task-live-ring'), pct, { tone: tone, label: shortLabel, active: t.state === 'running' });
		OUIcons.renderSegments($('task-live-segments'), chunkStatesFor(t), { max: 48, height: 20 });
		var running = t.state === 'running';
		if (running && (Date.now() - lastSpeedSampleTs > 1000)) {
			lastSpeedSampleTs = Date.now();
			recordSpeedSample(t.id, t.speed_bps);
		}
		var hist = running || t.state === 'paused' ? (speedHistory[t.id] || []) : [];
		OUIcons.renderSparkline($('task-speed-spark'), hist, {});
		setText('task-live-name', t.name || '固件下载');
		setText('task-live-state', shortLabel);
		$('task-live-state').className = 'ou-tlive-state st-' + t.state;
		$('task-live-speed').textContent = running ? fmtSpeed(t.speed_bps) : (t.state === 'paused' ? '已暂停' : '0 KB/s');
		var chunks = taskChunkSummary(t);
		var metrics = [];
		if (total > 0) metrics.push(fmtSize(done) + ' / ' + fmtSize(total));
		if (chunks.total && t.state !== 'done') metrics.push(chunks.done + '/' + chunks.total + ' 块');
		if (running || t.state === 'paused') {
			if (t.segments || t.workers) metrics.push((t.chunks_running || 0) + '/' + (t.segments || t.workers || 0) + ' 连接');
			var eta = fmtEta(t);
			if (eta) metrics.push('剩 ' + eta);
		}
		if (!metrics.length) metrics.push('SHA-256 与分块校验');
		$('task-live-metrics').innerHTML = metrics.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('');
		setText('task-summary-line', t.state === 'paused'
			? '已暂停 · 连接已释放，点击「继续」恢复'
			: (running ? '传输中 · 暂停或停止均保留断点' : '断点自动保留 · 停止后可续传'));
	}

	function updateHeroTelemetry() {
		if (!window.OUIcons || !$('hero-telemetry')) return;
		var st = lastStatusSnapshot || {};
		var sorted = sortedTasks(lastTasks || []);
		var task = null;
		for (var i = 0; i < sorted.length; i++) if (isTaskRunning(sorted[i])) { task = sorted[i]; break; }
		var mode = 'idle', pct = 0, lanes = (task && (task.segments || task.workers)) || 6, speed = 0, label = '多连接引擎就绪';
		var pillText = '系统就绪', pillCls = '';

		if (st.stage === 'flashing') {
			mode = 'flashing'; pct = st.pct || 95; label = '正在刷写固件'; pillText = '固件刷写中'; pillCls = 'is-active';
		} else if (st.stage === 'paused' || (task && task.state === 'paused')) {
			mode = 'paused'; pct = st.pct || (task && task.total ? task.done * 100 / task.total : 0);
			lanes = (st.segments || (task && task.segments)) || lanes; speed = 0;
			label = '已暂停 · 连接已释放'; pillText = '传输已暂停'; pillCls = 'is-warn';
		} else if (st.stage === 'downloading' || task) {
			mode = 'running';
			pct = task && task.total ? task.done * 100 / task.total : (st.pct || 0);
			if (task && task.speed_bps !== undefined) speed = task.speed_bps;
			lanes = (task && task.segments) || st.segments || lanes;
			label = st.stage === 'saving' || st.stage === 'backing_up' ? '写入与备份配置' : '多连接并发传输';
			pillText = label; pillCls = 'is-active';
		} else if (st.stage === 'downloaded') {
			mode = 'done'; pct = 100; lanes = st.segments || lanes; label = '下载与校验完成';
			pillText = '下载已完成'; pillCls = '';
		} else if (st.stage === 'failed') {
			mode = 'error'; pct = st.pct || 0; label = '传输失败 · 断点保留';
			pillText = '任务异常'; pillCls = 'is-err';
		} else if (st.stage === 'aborted') {
			mode = 'error'; pct = st.pct || 0; label = '已停止 · 断点保留';
			pillText = '已停止'; pillCls = 'is-warn';
		}
		OUIcons.renderHero($('hero-telemetry'), {
			mode: mode, pct: pct, lanes: lanes,
			speedText: (mode === 'running' && speed > 0) ? fmtSpeed(speed) : '',
			label: label
		});
		var pill = $('hero-state-pill');
		if (pill) {
			pill.className = 'ou-hero-state-pill ' + pillCls;
			var pt = pill.querySelector('.ou-pill-text');
			if (pt) pt.textContent = pillText;
		}
	}

	function taskDetailHtml(t) {
		var total = Number(t.total) || 0, done = Number(t.done) || 0;
		var pct = total > 0 ? Math.min(100, Math.round(done * 100 / total * 10) / 10) : (t.state === 'done' ? 100 : 0);
		var chunks = taskChunkSummary(t);
		var eta = fmtEta(t);
		var reason = (t.reason || '').trim();
		return '<div class="ou-dl-detail">' +
			'<div class="ou-dl-headline"><div style="min-width:0"><div class="ou-dl-headline-title">' + esc(t.name || t.id) + '</div><div class="ou-dl-headline-sub">' + esc(t.kind === 'plugin' ? '插件更新包' : '固件资产') + ' · ' + esc(taskSourceHost(t)) + '</div></div><span class="ou-tstate st-' + esc(t.state) + '">' + esc(taskDisplayState(t)) + '</span></div>' +
			'<div class="ou-dl-kpis">' +
				'<div class="ou-dl-kpi"><span>已下载 / 总量</span><strong title="' + esc(fmtSize(done) + ' / ' + fmtSize(total)) + '">' + esc(fmtSize(done) + ' / ' + fmtSize(total)) + '</strong></div>' +
				'<div class="ou-dl-kpi"><span>实时速度</span><strong>' + esc(t.state === 'running' ? fmtSpeed(t.speed_bps) : '—') + '</strong></div>' +
				'<div class="ou-dl-kpi"><span>预计剩余</span><strong>' + esc(eta || (t.state === 'done' ? '已完成' : '—')) + '</strong></div>' +
				'<div class="ou-dl-kpi"><span>连接与分块</span><strong>' + (t.chunks_running || 0) + '/' + (t.segments || t.workers || 0) + ' · ' + chunks.done + '/' + chunks.total + '</strong></div>' +
			'</div>' +
			'<div class="ou-dl-chart-card"><div class="ou-dl-chart-head"><span>分块覆盖 · ' + pct.toFixed(1) + '%</span><span class="ou-dl-legend"><span><i style="background:#3b82f6"></i>完成</span><span><i style="background:#06b6d4"></i>传输中</span><span><i style="background:#e8eef7"></i>等待</span></span></div><div class="ou-dl-detail-segs" id="task-detail-segments"></div></div>' +
			'<div class="ou-dl-chart-card"><div class="ou-dl-chart-head"><span>吞吐趋势（最近采样）</span><span class="ou-dl-legend">块大小 ' + esc(t.chunk_size ? fmtSize(t.chunk_size) : '—') + '</span></div><div class="ou-dl-spark-box" id="task-detail-spark"></div></div>' +
			(reason ? '<div class="ou-dl-detail-reason">' + esc(reason) + '</div>' : '') +
			'<details class="ou-dl-meta"><summary>文件与连接元数据</summary><dl class="ou-dl-meta-grid">' +
				'<dt>状态进度</dt><dd>' + esc(taskDisplayState(t)) + ' · ' + pct.toFixed(1) + '%</dd>' +
				'<dt>分块大小</dt><dd>' + esc(t.chunk_size ? fmtSize(t.chunk_size) : '单流或未分段') + '</dd>' +
				'<dt>创建时间</dt><dd>' + esc(t.created ? fmtTime(t.created) : '—') + '</dd>' +
				'<dt>下载地址</dt><dd>' + esc(t.url || '自动路由') + '</dd>' +
				'<dt>任务 ID</dt><dd>' + esc(t.id) + '</dd>' +
			'</dl></details>' +
		'</div>';
	}

	function paintTaskDetail(t) {
		var body = $('ou-task-detail-body');
		if (!body) return;
		if (!t) { body.innerHTML = '<div class="ou-dialog-detail">该任务已被清理或删除。</div>'; return; }
		if (taskDetailLastFp === detailFp(t)) return;
		taskDetailLastFp = detailFp(t);
		body.innerHTML = taskDetailHtml(t);
		if (window.OUIcons) {
			OUIcons.renderSegments($('task-detail-segments'), chunkStatesFor(t), { max: 96, height: 28 });
			OUIcons.renderSparkline($('task-detail-spark'), speedHistory[t.id] || [t.speed_bps || 0], {});
		}
	}

	var taskDetailLastFp = '';
	function detailFp(t) {
		return [t.id, t.state, t.done, Math.round(Number(t.speed_bps) || 0), t.reason, t.chunk_states, t.chunks_running].join('|');
	}

	function showTaskDetail(id) {
		stopTaskDetail();
		taskDetailId = id;
		taskDetailLastFp = '';
		ouDialog({
			tone: 'primary',
			eyebrow: '下载任务',
			title: '传输详情',
			html: '<div class="ou-task-detail" id="ou-task-detail-body"><div class="ou-dialog-detail">正在读取任务...</div></div>',
			alertOnly: true,
			confirmText: '关闭',
			wide: true,
			onClose: stopTaskDetail
		});
		var refresh = function () {
			if (!taskDetailId || taskDetailId !== id) return;
			refreshTasks().then(function () {
				if (taskDetailId !== id) return;
				var task = null;
				for (var i = 0; i < lastTasks.length; i++) if (lastTasks[i].id === id) { task = lastTasks[i]; break; }
				paintTaskDetail(task);
			});
		};
		var cached = null;
		for (var i = 0; i < lastTasks.length; i++) if (lastTasks[i].id === id) { cached = lastTasks[i]; break; }
		if (cached) paintTaskDetail(cached);
		refresh();
		taskDetailTimer = setInterval(refresh, 2000);
	}

	function renderTasks(list) {
		lastTasks = list || [];
		tasksLoaded = true;
		var active = null, anyRunning = false, pluginRunning = false;
		var preferred = null;
		// Prefer a firmware active task for control, fall back to active plugin task (shared global control).
		lastTasks.forEach(function (t) {
			if (!isTaskRunning(t)) return;
			anyRunning = true;
			if (t.kind === 'plugin') {
				pluginRunning = true;
				if (!preferred) preferred = t;
			} else if (!preferred || (preferred && preferred.kind === 'plugin')) {
				preferred = t;
			}
		});
		lastControlTask = preferred;
		active = preferred ? preferred.state : null;
		taskActive = active;
		renderTaskList();
		renderLiveTelemetry(lastTasks);
		syncTaskButtons();
		updateHeroTelemetry();

		if (taskPluginRunning && !pluginRunning) {
			ubus('get_plugin_status').then(function (st) {
				if (typeof renderPluginStatus === 'function') renderPluginStatus(st);
			}).catch(function () {});
			loadStates();
			setTimeout(refreshTasks, 1200);
		}
		taskPluginRunning = pluginRunning;
	}

	var lastTaskStatus = null;
	function refreshTasks() {
		if (tasksInFlight) return Promise.resolve(lastTasks);
		tasksInFlight = true;
		var hasRunning = false;
		for (var i = 0; i < lastTasks.length; i++) {
			if (lastTasks[i] && lastTasks[i].state === 'running') { hasRunning = true; break; }
		}
		var needStatus = !pollTimer && (hasRunning || !tasksLoaded);
		return Promise.all([
			ubus('list_tasks'),
			needStatus ? ubus('get_status').catch(function () { return null; }) : Promise.resolve(null),
			ubus('get_plugin_status').catch(function () { return null; })
		]).then(function (rs) {
			// 恢复成功时自动清除此前的连续读取失败提示（不影响手动操作提示）
			if (taskFailCount >= 3) hint('task-hint', '', '');
			taskFailCount = 0;
			var r = rs[0];
			var list = r && r.tasks ? r.tasks : [];
			if (rs[1]) lastTaskStatus = rs[1];
			renderTasks(mergeLiveSnapshots(list, lastTaskStatus, rs[2]));
			return lastTasks;
		}).catch(function (e) {
			// 轮询偶发一次瞬断（切后台、Wi-Fi/隧道抖动、rpcd reload）是常态：
			// 连续失败满 3 次（约 6 秒）才提示，网络类错误用警告样式说明正在自动重试。
			taskFailCount++;
			if (taskFailCount >= 3) {
				if (e && e.transient) {
					hint('task-hint', '任务列表暂时连不上（服务重启或网络波动），正在自动重试…', 'warn');
				} else {
					hint('task-hint', '任务列表读取失败: ' + (e && e.message ? e.message : '未知错误'), 'err');
				}
			}
			return lastTasks;
		}).finally(function () {
			tasksInFlight = false;
		});
	}

	function taskCommand(method, label) {
		if (taskCommandInFlight) {
			hint('task-hint', '上一条控制指令仍在执行，请稍候', 'warn');
			return Promise.resolve(false);
		}
		taskCommandInFlight = method;
		syncTaskButtons();
		var btnId = method === 'pause_download' ? 'btn-pause-download' : method === 'resume_download' ? 'btn-resume-download' : 'btn-cancel-download';
		setBusy(btnId, true, label === '停止' || label === '取消' ? '停止' : label);
		return ubus(method).then(function (r) {
			if (r && r.ok === false) hint('task-hint', r.error || (label + '未生效'), 'err');
			else hint('task-hint', label === '停止' ? '已发送停止指令，断点已保留' : (label + '指令已生效'), label === '停止' ? 'warn' : 'ok');
			return true;
		}).catch(function (e) {
			hint('task-hint', label + '请求失败: ' + e.message, 'err');
			return false;
		}).finally(function () {
			taskCommandInFlight = null;
			setBusy('btn-pause-download', false, '暂停');
			setBusy('btn-resume-download', false, '继续');
			setBusy('btn-cancel-download', false, '停止');
			syncTaskButtons();
			setTimeout(refreshTasks, 120);
			setTimeout(refreshTasks, 600);
		});
	}

	function startDownload() {
		if (taskStartInFlight) return;
		taskStartInFlight = true;
		setBusy('btn-start-download', true, '启动中...');
		syncTaskButtons();
		snapshotStatus().then(function () {
			pollFilter = true;
			return ubus('start_download');
		}).then(function (r) {
			if (r && r.ok === false) {
				pollFilter = false;
				hint('task-hint', r.error || '下载未能启动', 'err');
				return refreshTasks();
			}
			hint('task-hint', '下载任务已启动（未启用刷写）', 'ok');
			$('card-progress').style.display = '';
			pollUpgrade('download');
			return refreshTasks();
		}).catch(function (e) {
			pollFilter = false;
			hint('task-hint', '启动下载失败: ' + e.message, 'err');
			return refreshTasks();
		}).finally(function () {
			taskStartInFlight = false;
			syncTaskButtons();
		});
	}

	function deleteTask(id, state) {
		if (state === 'running' || state === 'paused') {
			ouAlert({
				tone: 'warning',
				eyebrow: '任务管理',
				title: '任务仍在进行中',
				message: '请先点击「停止」结束任务，再删除历史记录。停止会保留断点，删除则清理记录。',
				confirmText: '知道了'
			});
			return;
		}
		ouConfirm({
			tone: 'danger',
			eyebrow: '任务管理',
			title: '删除这条任务记录？',
			message: '删除后不可恢复；若已无已完成固件记录，会一并清理对应临时固件文件。',
			confirmText: '删除'
		}).then(function (ok) {
			if (!ok) return;
			ubus('delete_task', { id: id }).then(function (r) {
				if (r && r.ok) {
					delete speedHistory[id];
					taskListFingerprint = '';
					hint('task-hint', '已删除任务记录', 'ok');
				} else {
					hint('task-hint', (r && r.error) ? r.error : '删除失败', 'err');
				}
				return refreshTasks();
			}).catch(function (e) {
				hint('task-hint', '删除失败: ' + e.message, 'err');
			});
		});
	}

	/* ---------------- 备份与恢复 ---------------- */

	function refreshBackups() {
		ubus('list_backups').then(function (r) {
			var tbody = $('backup-table').querySelector('tbody');
			tbody.innerHTML = '';
			if (!r.backups || !r.backups.length) {
				tbody.innerHTML = '<tr><td colspan="4" class="ou-empty">' +
					'<div class="ou-empty-box">' +
					slotHtml('archive', 'ou-empty-icon') +
					'<div class="ou-empty-title">暂无历史配置备份</div>' +
					'<div class="ou-empty-sub">升级前后系统将自动创建快照，您也可以点击上方「创建备份」快速保存</div>' +
					'</div></td></tr>';
				hint('backup-hint', '');
				return;
			}
			r.backups.forEach(function (b) {
				var tr = document.createElement('tr');
				tr.innerHTML = '<td><div class="ou-file-cell">' +
					slotHtml('file', 'ou-file-svg') +
					'<span class="ou-file-text">' + esc(b.name) + '</span></div></td>' +
					'<td><span class="ou-badge-size">' + fmtSize(b.size) + '</span></td>' +
					'<td><span class="ou-time-text">' + fmtTime(b.mtime) + '</span></td>' +
					'<td style="text-align:right"><button type="button" class="btn ou-btn ou-btn-danger ou-del-btn" data-path="' + esc(b.path) + '">' +
					slotHtml('trash') +
					'<span>删除</span></button></td>';
				tr.querySelector('.ou-del-btn').addEventListener('click', function () { deleteBackup(b.path); });
				tbody.appendChild(tr);
			});
			hint('backup-hint', '最新备份: ' + r.backups[0].path, 'ok');
		}).catch(function (e) {
			hint('backup-hint', ' ' + e.message, 'err');
		});
	}

	function runBackup() {
		setBusy('btn-backup', true, '备份中...');
		ubus('backup').then(function (r) {
			if (r && r.ok) hint('backup-hint', ' 备份成功: ' + r.path + ' (' + r.size_human + ', ' + r.files + ' 个文件)', 'ok');
			else hint('backup-hint', ' ' + (r && r.error ? r.error : '备份失败'), 'err');
			refreshBackups();
		}).catch(function (e) {
			hint('backup-hint', ' ' + e.message, 'err');
		}).finally(function () {
			setBusy('btn-backup', false, '创建备份');
		});
	}

	function deleteBackup(path) {
		ouConfirm({
			tone: 'danger',
			eyebrow: '配置备份',
			title: '删除备份文件',
			message: '删除后不可恢复。',
			detail: path,
			confirmText: '删除备份'
		}).then(function (ok) {
			if (!ok) return;
			ubus('delete_backup', { path: path }).then(function (r) {
				if (r && r.ok) hint('backup-hint', ' 已删除 ' + path, 'ok');
				else hint('backup-hint', ' ' + (r && r.error ? r.error : '删除失败'), 'err');
				refreshBackups();
			}).catch(function (e) {
				hint('backup-hint', ' ' + e.message, 'err');
			});
		});
	}

	function downloadBackup() {
		ubus('list_backups').then(function (r) {
			if (!r.backups || !r.backups.length) {
				hint('backup-hint', '暂无备份可下载', 'err');
				return;
			}
			var b = r.backups[0];
			var form = document.createElement('form');
			form.method = 'POST';
			form.action = '/cgi-bin/cgi-download';
			form.style.display = 'none';
			form.innerHTML =
				'<input type="hidden" name="sessionid" value="' + esc(SID) + '">' +
				'<input type="hidden" name="path" value="' + esc(b.path) + '">' +
				'<input type="hidden" name="filename" value="' + esc(b.name) + '">';
			document.body.appendChild(form);
			form.submit();
			setTimeout(function () { form.remove(); }, 5000);
		}).catch(function (e) {
			hint('backup-hint', ' ' + e.message, 'err');
		});
	}

	function autoRestore() {
		ubus('list_backups').then(function (r) {
			if (!r.backups || !r.backups.length) {
				hint('backup-hint', '未找到 /root/ 下的备份文件', 'err');
				return;
			}
			var b = r.backups[0];
			ouConfirm({
				tone: 'warning',
				eyebrow: '配置恢复',
				title: '从备份恢复配置',
				message: '将使用 tar 解压覆盖 / 下所有配置文件，建议恢复后重启路由器。',
				detail: b.path,
				confirmText: '开始恢复'
			}).then(function (ok) {
				if (!ok) return;
				setBusy('btn-auto-restore', true, '恢复中...');
				ubus('restore', { path: b.path }).then(function (res) {
					if (res && res.ok) hint('backup-hint', ' 配置已恢复,建议重启路由器', 'ok');
					else hint('backup-hint', ' ' + (res && res.error ? res.error : '恢复失败'), 'err');
				}).catch(function (e) {
					hint('backup-hint', ' ' + e.message, 'err');
				}).finally(function () {
					setBusy('btn-auto-restore', false, '自动恢复');
				});
			});
		}).catch(function (e) {
			hint('backup-hint', ' ' + e.message, 'err');
		});
	}

	function manualRestorePick() { $('manual-backup-file').click(); }

	function manualRestoreUpload(ev) {
		var file = ev.target.files[0];
		ev.target.value = '';
		if (!file) return;
		if (!/\.(tar\.gz|tgz|gz)$/i.test(file.name)) {
			hint('backup-hint', ' 请选择 .tar.gz 格式的备份文件', 'err');
			return;
		}
		ouConfirm({
			tone: 'warning',
			eyebrow: '手动恢复',
			title: '上传并恢复配置',
			message: '上传后会立即使用该备份覆盖当前配置，建议恢复后重启路由器。',
			detail: file.name + ' · ' + fmtSize(file.size),
			confirmText: '上传并恢复'
		}).then(function (ok) {
			if (!ok) return;
			var fd = new FormData();
			fd.append('sessionid', SID);
			fd.append('filename', '/tmp/restore-upload.tar.gz');
			fd.append('filemode', '0600');
			fd.append('filedata', file, file.name);
			setBusy('btn-manual-restore', true, '上传中...');
			hint('backup-hint', '正在上传备份文件...');
			fetch('/cgi-bin/cgi-upload', { method: 'POST', credentials: 'same-origin', body: fd })
				.then(function (r) { return r.json(); })
				.then(function (reply) {
					if (reply && reply.failure) throw new Error(reply.failure || '上传失败');
					hint('backup-hint', '上传完成,正在恢复...');
					return ubus('restore', { path: '/tmp/restore-upload.tar.gz' });
				})
				.then(function (res) {
					if (res && res.ok) hint('backup-hint', ' 配置已从上传的备份恢复,建议重启路由器', 'ok');
					else hint('backup-hint', ' ' + (res && res.error ? res.error : '恢复失败'), 'err');
				})
				.catch(function (e) {
					hint('backup-hint', ' ' + e.message, 'err');
				})
				.finally(function () {
					setBusy('btn-manual-restore', false, '手动恢复');
				});
		});
	}

	/* ---------------- 配置 ---------------- */

	function fillConfig(settings) {
		$('cfg-repo').value = settings.repo || '';
		$('cfg-tag').value = settings.tag || '';
		if ($('cfg-tag-rule')) $('cfg-tag-rule').value = settings.tag_rule || '';
		$('cfg-pattern').value = settings.firmware_pattern || '';
		$('cfg-minsize').value = (settings.min_size_mb == null || settings.min_size_mb === '')
			? '15' : settings.min_size_mb;
		$('cfg-proxy').value = settings.proxy || '';
		$('cfg-workers').value = settings.dl_workers || '6';
		$('cfg-chunk').value = settings.dl_chunk_mb || '4';
		$('cfg-stall').value = settings.dl_stall_sec || '30';
		$('cfg-retries').value = settings.dl_retries || '3';
		// 慢速保护的 0 是有效取值（表示关闭保护或不设宽限期），
		// 因此不能用 `||` 把它替换成默认值。
		[['cfg-minspeed', settings.dl_min_speed_kb, '32'],
		 ['cfg-slowwin', settings.dl_slow_window_sec, '15'],
		 ['cfg-slowgrace', settings.dl_slow_grace_sec, '10']].forEach(function (f) {
			if ($(f[0])) {
				$(f[0]).value = (f[1] == null || f[1] === '') ? f[2] : f[1];
			}
		});
		// 高级项：保留配置 / API 策略 / 缓存 TTL
		[['cfg-keep-config', settings.keep_config], ['cfg-api-via-proxy', settings.api_via_proxy]]
			.forEach(function (f) {
				if ($(f[0]) && f[1] !== undefined && f[1] !== '') $(f[0]).value = String(f[1]);
			});
		[['cfg-api-timeout', settings.api_timeout],
			['cfg-ttl-actions', settings.ttl_actions], ['cfg-ttl-releases', settings.ttl_releases],
			['cfg-ttl-artifacts', settings.ttl_artifacts], ['cfg-ttl-compat', settings.ttl_compat],
			['cfg-ttl-network', settings.ttl_network]].forEach(function (f) {
			if ($(f[0]) && f[1] !== undefined && f[1] !== '') $(f[0]).value = String(f[1]);
		});
		// Token 已存在 UCI 中（后端默认从这里读取），回填到输入框，
		// 否则页面看起来“没配置”，保存时空值还会把已有 Token 清掉。
		if ($('cfg-token')) $('cfg-token').value = settings.github_token || '';
		if ($('cfg-expected-sha256')) {
			$('cfg-expected-sha256').value = settings.expected_sha256 || '';
		}
		if (settings.repo) {
			$('cfg-url').value = (settings.tag === 'latest' || (settings.tag || '').indexOf('latest@') === 0)
				? ('https://github.com/' + settings.repo)
				: ('https://github.com/' + settings.repo + '/releases/tag/' + settings.tag);
		} else {
			$('cfg-url').value = '';
		}
		// v2.6：通用仓库地址与 Actions 筛选（get_config 返回 UCI 全量字段，缺失即留空）
		[['cfg-repo-url', settings.repo_url], ['cfg-build-branch', settings.build_branch],
		 ['cfg-workflow-filter', settings.workflow_filter]].forEach(function (f) {
			if ($(f[0])) $(f[0]).value = f[1] || '';
		});
		updateSummary();
	}

	function parseUrl() {
		var v = $('cfg-url').value.trim();
		if (!v) { hint('config-hint', '请先粘贴链接或填写仓库', 'err'); return; }
		var repo = '', tag = '';
		var m = v.match(/github\.com\/([^\/\s?#]+)\/([^\/\s?#]+?)(?:\.git)?(?:\/|$)/);
		if (m) {
			repo = m[1] + '/' + m[2];
			var t = v.match(/releases\/tag\/([^\/\s?#]+)/);
			if (t) {
				tag = t[1];
			} else if (v.match(/releases\/?($|[?#])/) || v.match(/releases\/latest/)) {
				tag = 'latest';
			}
		} else if (/^[^\/\s]+\/[^\/\s]+$/.test(v)) {
			repo = v;
			tag = 'latest';
		}
		if (!repo) { hint('config-hint', ' 无法识别,支持:Release 链接 / 仓库链接 / owner/repo', 'err'); return; }
		$('cfg-repo').value = repo;
		$('cfg-tag').value = tag || 'latest';
		hint('config-hint', ' 已识别:仓库 ' + repo + ',标签 ' + (tag || 'latest') + '(可点「获取固件列表」选择固件文件)', 'ok');
		updateSummary();
		updateDrawerDirty('config');
	}

	function getAssetSizeMB(a) {
		if (typeof a.size === 'number' && a.size > 0) {
			return a.size / (1024 * 1024);
		}
		if (typeof a.size_human === 'string') {
			var str = a.size_human.trim();
			var num = parseFloat(str);
			if (isNaN(num)) return 0;
			if (/GB$/i.test(str)) return num * 1024;
			if (/MB$/i.test(str)) return num;
			if (/KB$/i.test(str)) return num / 1024;
			if (/B$/i.test(str)) return num / (1024 * 1024);
		}
		return 0;
	}

	function fetchAssets() {
		var repo = $('cfg-repo').value.trim();
		if (!repo) { hint('config-hint', ' 请先在①填写或识别仓库', 'err'); return; }
		setBusy('btn-fetch-assets', true, '获取中...');
		ubus('probe_assets', { repo: repo, tag: $('cfg-tag').value.trim() || 'latest' })
			.then(function (r) {
				if (!r || !r.ok) throw new Error((r && r.error) || '获取失败');
				setText('asset-resolved', '最新 Release: ' + r.resolved_tag);
				var sel = $('cfg-asset');
				sel.innerHTML = '';

				var minSizeVal = $('cfg-minsize') ? parseInt($('cfg-minsize').value, 10) : 15;
				var minSizeMB = isNaN(minSizeVal) ? 15 : (minSizeVal < 0 ? 0 : minSizeVal);

				var rawAssets = r.assets || [];
				var filteredAssets = rawAssets.filter(function (a) {
					return getAssetSizeMB(a) >= minSizeMB;
				});
				var filteredCount = rawAssets.length - filteredAssets.length;

				if (filteredAssets.length === 0) {
					var o = document.createElement('option');
					o.value = '';
					o.disabled = true;
					o.selected = true;
					if (rawAssets.length > 0) {
						o.textContent = '未发现 ≥ ' + minSizeMB + 'MB 固件 (' + rawAssets.length + ' 个文件均被过滤)';
						hint('config-hint', ' 未发现 ≥ ' + minSizeMB + 'MB 的固件文件 (已过滤 ' + filteredCount + ' 个非固件附件)，可前往高级配置调整最小体积', 'warn');
					} else {
						o.textContent = '此 Release 无附件文件';
						hint('config-hint', ' 该 Release 下未包含任何产物附件', 'warn');
					}
					sel.appendChild(o);
					$('asset-box').style.display = '';
					return;
				}

				var recommendedSelected = false;
				filteredAssets.forEach(function (a) {
					var o = document.createElement('option');
					o.value = a.name;
					var prefix = '';
					if (a.compat) {
						if (a.compat.level === 'compatible') {
							prefix = ' [推荐] ';
						} else if (a.compat.level === 'warning') {
							prefix = ' [需核对] ';
						} else if (a.compat.level === 'incompatible') {
							prefix = ' [不匹配] ';
						}
					}
					o.textContent = prefix + a.name + ' (' + a.size_human + ')';
					o.setAttribute('data-level', a.compat ? a.compat.level : '');
					o.setAttribute('data-reason', a.compat ? a.compat.reason : '');
					if (!recommendedSelected && a.compat && a.compat.can_upgrade) {
						o.selected = true;
						recommendedSelected = true;
					}
					sel.appendChild(o);
				});
				$('asset-box').style.display = '';
				onAssetSelected();

				var msg = ' 已获取 ' + filteredAssets.length + ' 个固件文件';
				if (filteredCount > 0) {
					msg += ' (已自动过滤 ' + filteredCount + ' 个小于 ' + minSizeMB + 'MB 的非固件小文件)';
				}
				msg += '，已自动推荐适配固件，点「使用此文件」可固化规则';
				hint('config-hint', msg, 'ok');
			})
			.catch(function (e) {
				hint('config-hint', ' ' + e.message, 'err');
			})
			.finally(function () {
				setBusy('btn-fetch-assets', false, '获取固件列表');
			});
	}

	function onAssetSelected() {
		var sel = $('cfg-asset');
		if (!sel || !sel.options || !sel.options.length) return;
		var opt = sel.options[sel.selectedIndex];
		if (!opt) return;
		var level = opt.getAttribute('data-level');
		var reason = opt.getAttribute('data-reason');
		if (level === 'incompatible') {
			hint('config-hint', ' 警告：' + reason, 'err');
		} else if (level === 'compatible') {
			hint('config-hint', ' 兼容评估：' + reason + '，可点「使用此文件」生成匹配规则', 'ok');
		} else if (level === 'warning') {
			hint('config-hint', ' 需人工核对：' + reason, 'warn');
		}
	}

	function escapeRegex(s) {
		return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	}

	function generalizeAssetName(name) {
		var escaped = escapeRegex(name);
		return escaped.replace(/[0-9]{1,4}(\\\.[0-9]{1,4}){2,}/g, '[0-9][0-9.]*')
			.replace(/[0-9]{4}(?:-[0-9]{1,2}){2}/g, '[0-9][0-9.-]*');
	}

	function applyAsset() {
		var name = $('cfg-asset').value;
		if (!name) return;
		$('cfg-pattern').value = '^' + generalizeAssetName(name) + '$';
		hint('config-hint', ' 已生成版本无关匹配规则(编译日期自动通配;新版固件无需重新生成)', 'ok');
		updateSummary();
		updateDrawerDirty('config');
	}

	function updateSummary() {
		var repo = $('cfg-repo').value.trim();
		var tag = $('cfg-tag').value.trim() || 'latest';
		var rule = $('cfg-tag-rule') ? $('cfg-tag-rule').value.trim() : '';
		var pattern = $('cfg-pattern').value.trim();
		var el = $('config-summary');
		if (!el) return;
		if (!repo) { el.textContent = '尚未配置固件源'; return; }
		var effective = tag === 'latest' && rule ? ('latest@' + rule) : tag;
		var tagText = effective === 'latest' ? '自动追踪最新 Release'
			: effective.indexOf('latest@') === 0 ? '追踪最新 Release (标签匹配 ' + effective.slice(7) + ')'
			: '固定标签 ' + effective;
		el.textContent = '当前: ' + repo + '  ·  ' + tagText +
			(pattern ? '  ·  固件匹配 ' + pattern : '  ·  未设匹配规则');
	}

	function saveConfig() {
		setBusy('btn-save-config', true, '保存中...');
		var cfg = {
			repo: $('cfg-repo').value.trim(),
			tag: $('cfg-tag').value.trim(),
			tag_rule: $('cfg-tag-rule') ? $('cfg-tag-rule').value.trim() : '',
			pattern: $('cfg-pattern').value.trim(),
			proxy: $('cfg-proxy').value.trim(),
			github_token: $('cfg-token').value,
			expected_sha256: $('cfg-expected-sha256') ? $('cfg-expected-sha256').value.trim() : '',
			repo_url: $('cfg-repo-url') ? $('cfg-repo-url').value.trim() : '',
			build_branch: $('cfg-build-branch') ? $('cfg-build-branch').value.trim() : '',
			workflow_filter: $('cfg-workflow-filter') ? $('cfg-workflow-filter').value.trim() : '',
			keep_config: $('cfg-keep-config') ? $('cfg-keep-config').value : '',
			api_via_proxy: $('cfg-api-via-proxy') ? $('cfg-api-via-proxy').value : ''
		};
		[['api_timeout', 'cfg-api-timeout'],
			['ttl_actions', 'cfg-ttl-actions'], ['ttl_releases', 'cfg-ttl-releases'],
			['ttl_artifacts', 'cfg-ttl-artifacts'], ['ttl_compat', 'cfg-ttl-compat'],
			['ttl_network', 'cfg-ttl-network']].forEach(function (f) {
			if ($(f[1]) && $(f[1]).value.trim() !== '') cfg[f[0]] = Number($(f[1]).value);
		});
		[['dl_workers', 'cfg-workers'], ['dl_chunk_mb', 'cfg-chunk'],
		 ['dl_stall_sec', 'cfg-stall'], ['dl_retries', 'cfg-retries'],
		 ['min_size_mb', 'cfg-minsize'], ['dl_min_speed_kb', 'cfg-minspeed'],
		 ['dl_slow_window_sec', 'cfg-slowwin'], ['dl_slow_grace_sec', 'cfg-slowgrace']]
			.forEach(function (f) {
				if (!$(f[1])) return;
				var v = parseInt($(f[1]).value, 10);
				if (!isNaN(v)) cfg[f[0]] = v;
			});
		ubus('set_config', cfg).then(function (r) {
			if (r && r.ok) {
				hint('config-hint', ' 配置已保存', 'ok');
				updateSummary();
				setConfigBaseline();
			} else {
				hint('config-hint', ' ' + (r && r.error ? r.error : '保存失败'), 'err');
			}
		}).catch(function (e) {
			hint('config-hint', ' ' + e.message, 'err');
		}).finally(function () {
			setBusy('btn-save-config', false, '保存配置');
		});
	}

	function renderSysinfo(info) {
		setText('cur-ver', (info.id || 'OpenWrt') + ' ' + (info.release || '') +
			(info.revision ? ' (' + info.revision + ')' : ''));
		var devSub = $('cur-device-sub');
		if (devSub) {
			var devParts = [];
			if (info.model) devParts.push(info.model);
			if (info.arch || info.uname_arch) devParts.push(info.arch || info.uname_arch);
			if (info.target) devParts.push(info.target);
			devSub.textContent = devParts.length ? ('本机: ' + devParts.join(' · ')) : '本机系统固件环境';
		}
	}

	/* ---------------- 日志 ---------------- */

	var LOG_VIEW_MAX = 1200;
	var LOG_LIMIT_BYTES = 512 * 1024;
	var logMeta = { size: 0, file_size: 0, limit: LOG_LIMIT_BYTES, truncated: false };
	var logCategory = 'all';
	var logErrorsOnly = false;

	// 任务类型：优先按后端 [tag] 归类，旧日志没有标签时按正文关键字兜底。
	var LOG_CATS = [
		{ key: 'download', label: '下载', tags: ['download', 'dl'] },
		{ key: 'check', label: '检测', tags: ['check', 'verify', 'compat', 'ghapi', 'releases', 'artifacts', 'actions', 'network', 'probe'] },
		{ key: 'upgrade', label: '升级', tags: ['upgrade', 'flash', 'sysupgrade'] },
		{ key: 'backup', label: '备份', tags: ['backup', 'restore', 'snapshot'] },
		{ key: 'plugin', label: '插件', tags: ['plugin', 'selfupdate'] },
		{ key: 'system', label: '系统', tags: ['lock', 'task', 'cmd', 'cfg', 'config', 'status', 'system'] }
	];
	var LOG_CAT_INDEX = {};
	LOG_CATS.forEach(function (c) {
		c.tags.forEach(function (t) { LOG_CAT_INDEX[t] = c.key; });
	});

	function logCatLabel(key) {
		for (var i = 0; i < LOG_CATS.length; i++)
			if (LOG_CATS[i].key === key) return LOG_CATS[i].label;
		return '系统';
	}

	function logCatOf(tag, body) {
		var key = LOG_CAT_INDEX[String(tag || '').toLowerCase()];
		if (key) return key;
		var b = String(body || '');
		if (/备份|恢复|快照|snapshot/i.test(b)) return 'backup';
		if (/下载|分段|分块|Range|断点|限速|stall/i.test(b)) return 'download';
		if (/插件|自我更新/.test(b)) return 'plugin';
		if (/刷写|升级|重启|固件包/.test(b)) return 'upgrade';
		if (/检测|校验|比对|兼容|Release|Actions|Artifact|SHA256|仓库|网络/i.test(b)) return 'check';
		return 'system';
	}

	// 日志级别：只根据文本判定，不依赖后端格式，旧日志也能正确着色。
	function logLevelOf(text) {
		if (/失败|错误|异常|ERROR|FAIL|FATAL|超时/i.test(text)) return 'error';
		if (/警告|WARN|注意|风险/i.test(text)) return 'warn';
		if (/成功|完成|已就绪|OK\b|✓/i.test(text)) return 'ok';
		return 'info';
	}

	function updateLogBadge() {
		var badge = $('log-limit-badge');
		if (!badge) return;
		var limit = logMeta.limit || LOG_LIMIT_BYTES;
		var used = Number(logMeta.file_size) || 0;
		badge.textContent = fmtSize(Math.min(used, limit)) + ' / ' + fmtSize(limit) +
			(logMeta.truncated ? ' · 已裁剪' : '');
		badge.title = '日志文件 ' + fmtSize(used) + '，内存上限 ' + fmtSize(limit) +
			'；超过上限时自动裁剪并保留最近 ' + fmtSize(Math.round(limit / 2)) + '。';
	}

	// 结构化渲染运行日志：
	//   - 类型徽标（下载 / 检测 / 升级 / 备份 / 插件 / 系统）+ 原始 tag + 正文分列
	//   - 错误 / 警告 / 成功用级别色与左侧色条区分
	//   - 纯 JSON 行默认折叠；连续重复行合并为 ×N
	//   - 顶部工具栏按类型筛选，并给出各类型与错误计数
	function renderLog(text) {
		var lv = $('log-view');
		if (!lv) return;
		var raw = String(text == null ? '' : text);
		var all = raw.split('\n');
		var total = all.length;
		var truncated = false;
		if (total > LOG_VIEW_MAX) {
			all = all.slice(total - LOG_VIEW_MAX);
			truncated = true;
		}
		logMeta.size = raw.length;
		logMeta.truncated = truncated ||
			(logMeta.file_size > (logMeta.limit || LOG_LIMIT_BYTES));
		updateLogBadge();

		var entries = [];
		var counts = { download: 0, check: 0, upgrade: 0, backup: 0, plugin: 0, system: 0 };
		var errors = 0, warns = 0, okCount = 0, jsonFolded = 0;
		var prevLine = null, prevEntry = null;

		for (var i = 0; i < all.length; i++) {
			var line = all[i];
			if (!line.trim()) continue;
			if (line === prevLine && prevEntry) { prevEntry.repeat++; continue; }
			prevLine = line;

			var t = line.trim();
			// 只有真能解析成对象/数组的长行才当 JSON 折叠；
			// 否则 `[check] ...` 这类行会被误判（它们也以 [ 开头）。
			var folded = null;
			if ((t.charAt(0) === '{' || t.charAt(0) === '[') && t.length > 40) {
				try {
					var parsed = JSON.parse(t);
					if (parsed && typeof parsed === 'object') folded = parsed;
				} catch (e2) { folded = null; }
			}
			if (folded) {
				var summary = '';
				if (!Array.isArray(folded)) {
					var bits = [];
					if (folded.model) bits.push('model=' + folded.model);
					if (folded.state) bits.push('state=' + folded.state);
					if (folded.ok !== undefined) bits.push('ok=' + folded.ok);
					if (folded.generated_at_local) bits.push(folded.generated_at_local);
					summary = bits.join(' · ');
				}
				jsonFolded++;
				counts.check++;
				entries.push({ kind: 'json', cat: 'check', summary: summary || '结构化输出',
					size: t.length, body: t });
				prevEntry = null;
				continue;
			}

			var m = /^\[([A-Za-z0-9_.\-]+)\]\s?(.*)$/.exec(line);
			var tag = m ? m[1] : '';
			var body = m ? m[2] : line;
			var cat = logCatOf(tag, body);
			var lvl = logLevelOf(body);
			counts[cat] = (counts[cat] || 0) + 1;
			if (lvl === 'error') errors++;
			else if (lvl === 'warn') warns++;
			else if (lvl === 'ok') okCount++;
			var entry = { kind: 'line', cat: cat, tag: tag, body: body, lvl: lvl, repeat: 1 };
			entries.push(entry);
			prevEntry = entry;
		}

		function catBadge(cat) {
			return '<span class="ou-log-cat" data-cat="' + cat + '">' + logCatLabel(cat) + '</span>';
		}

		var rows = entries.map(function (e) {
			if (e.kind === 'json') {
				return '<details class="ou-log-json" data-cat="' + e.cat + '" data-level="info">' +
					'<summary>' + catBadge(e.cat) +
					'<span class="ou-log-tag json">JSON</span>' +
					'<span class="ou-log-json-title">' + esc(e.summary) + ' · ' +
					esc(fmtSize(e.size)) + '</span></summary>' +
					'<pre class="ou-log-json-body">' + esc(e.body) + '</pre></details>';
			}
			return '<div class="ou-log-line" data-cat="' + e.cat + '" data-level="' + e.lvl + '">' +
				catBadge(e.cat) +
				'<span class="ou-log-lvl" data-level="' + e.lvl + '" aria-hidden="true"></span>' +
				'<span class="ou-log-tag' + (e.tag ? '' : ' plain') + '">' +
				esc(e.tag || '·') + '</span>' +
				'<span class="ou-log-text">' + esc(e.body) +
				(e.repeat > 1 ? '<span class="ou-log-repeat">×' + e.repeat + '</span>' : '') +
				'</span></div>';
		});

		var limit = logMeta.limit || LOG_LIMIT_BYTES;
		var fileSize = logMeta.file_size || raw.length;
		var chips = '<button type="button" class="ou-log-chip' +
			(logCategory === 'all' ? ' active' : '') + '" data-log-cat="all">全部 <b>' +
			entries.length + '</b></button>' +
			LOG_CATS.map(function (c) {
				return '<button type="button" class="ou-log-chip' +
					(logCategory === c.key ? ' active' : '') + '" data-log-cat="' + c.key + '">' +
					c.label + ' <b>' + (counts[c.key] || 0) + '</b></button>';
			}).join('') +
			'<button type="button" class="ou-log-chip ou-log-chip-err' +
			(logErrorsOnly ? ' active' : '') + '" data-log-errors="1">仅错误 <b>' +
			errors + '</b></button>';

		var head = '<div class="ou-log-toolbar">' +
			'<div class="ou-log-summary"><strong>共 ' + total + ' 行</strong>' +
			(truncated ? ' · 仅渲染最近 ' + LOG_VIEW_MAX + ' 行' : '') +
			' · 文件 ' + fmtSize(fileSize) + ' / ' + fmtSize(limit) +
			(errors ? ' · <span class="ou-log-err">错误 ' + errors + '</span>' : '') +
			(warns ? ' · <span class="ou-log-warn">警告 ' + warns + '</span>' : '') +
			(okCount ? ' · <span class="ou-log-ok">成功 ' + okCount + '</span>' : '') +
			(jsonFolded ? ' · 折叠 JSON ' + jsonFolded + ' 段' : '') + '</div>' +
			'<div class="ou-log-filters">' + chips + '</div></div>';

		lv.innerHTML = head + '<div class="ou-log-lines">' +
			(rows.length ? rows.join('') : '<div class="ou-log-empty">暂无日志</div>') + '</div>';
		applyLogFilter();
		lv.scrollTop = lv.scrollHeight;
		var rowNodes = lv.querySelectorAll('.ou-log-line:not([hidden]), .ou-log-json:not([hidden])');
		var tbEl = lv.querySelector('.ou-log-toolbar');
		var tbH = tbEl ? tbEl.getBoundingClientRect().height : 0;
		// Align a complete row's top right under the sticky toolbar (never mid-row).
		var maxScroll = lv.scrollHeight - lv.clientHeight;
		var bestScroll = -1;
		for (var m2 = rowNodes.length - 1; m2 >= 0; m2--) {
			var rowTop = rowNodes[m2].getBoundingClientRect().top - lv.getBoundingClientRect().top + lv.scrollTop;
			var sc = rowTop - tbH - 6;
			if (sc <= maxScroll + 1 && sc >= 0) { bestScroll = Math.min(maxScroll, Math.max(0, sc)); break; }
		}
		if (bestScroll >= 0) lv.scrollTop = bestScroll;
	}

	function applyLogFilter() {
		var lv = $('log-view');
		if (!lv) return;
		var rows = lv.querySelectorAll('.ou-log-line, .ou-log-json');
		for (var i = 0; i < rows.length; i++) {
			var cat = rows[i].getAttribute('data-cat');
			var lvl = rows[i].getAttribute('data-level');
			rows[i].hidden = !((logCategory === 'all' || cat === logCategory) &&
				(!logErrorsOnly || lvl === 'error'));
		}
		lv.querySelectorAll('[data-log-cat]').forEach(function (b) {
			b.classList.toggle('active', b.getAttribute('data-log-cat') === logCategory);
		});
		var errBtn = lv.querySelector('[data-log-errors]');
		if (errBtn) errBtn.classList.toggle('active', logErrorsOnly);
	}

	function bindLogFilters() {
		var lv = $('log-view');
		if (!lv) return;
		lv.addEventListener('click', function (e) {
			var el = e.target;
			while (el && el !== lv && !el.hasAttribute('data-log-cat') &&
				!el.hasAttribute('data-log-errors')) el = el.parentElement;
			if (!el || el === lv) return;
			if (el.hasAttribute('data-log-errors')) logErrorsOnly = !logErrorsOnly;
			else logCategory = el.getAttribute('data-log-cat');
			applyLogFilter();
		});
	}

	function refreshLog() {
		setBusy('btn-refresh-log', true);
		ubus('get_log').then(function (r) {
			logMeta.file_size = Number(r && r.file_size) || 0;
			logMeta.limit = Number(r && r.limit) || LOG_LIMIT_BYTES;
			logMeta.size = Number(r && r.size) || 0;
			renderLog((r && r.log) ? r.log : '');
		}).catch(function (e) {
			renderLog('日志读取失败: ' + e.message);
		}).finally(function () {
			setBusy('btn-refresh-log', false);
		});
	}

	function clearLog() {
		ouConfirm({
			tone: 'warning',
			eyebrow: '运行日志',
			title: '清空当前日志',
			message: '日志文件内容会被立即清空，且无法恢复。',
			confirmText: '清空日志'
		}).then(function (ok) {
			if (!ok) return;
			setBusy('btn-clear-log', true, '清空中...');
			ubus('clear_log').then(function (r) {
				if (r && r.ok) {
					logCategory = 'all';
					logErrorsOnly = false;
					logMeta.file_size = 0;
					logMeta.size = 0;
					renderLog('');
				}
			}).catch(function (e) {
				ouAlert({
					tone: 'danger',
					eyebrow: '运行日志',
					title: '清空日志失败',
					message: e.message
				});
			}).finally(function () {
				setBusy('btn-clear-log', false, '清空日志');
			});
		});
	}

	/* ---------------- 插件自身版本与更新 ---------------- */

	var pluginStatusTimer = null;
	var pluginBackendWaitTimer = null;
	var pluginAutoReloadTimer = null;
	var pluginBaseline = { pid: null, ts: 0 };
	var pluginFresh = false;
	var pluginTicks = 0;
	var lastPluginCheck = null;
	var pluginAutoReloadArmed = false;   // only true for an update initiated in this page session
	var pluginUpdateInFlight = false;

	function pluginBadge(text, cls) {
		var b = $('plugin-badge');
		if (!b) return;
		b.className = 'ou-status-pill ' + cls;
		b.innerHTML = '<span class="ou-dot ' + cls + '"></span> ' + esc(text);
	}

	function pluginHint(text, cls) {
		var el = $('plugin-hint');
		if (!el) return;
		el.textContent = text || '';
		el.className = 'ou-plugin-hint' + (cls ? ' ' + cls : '');
	}

	function setPluginProgress(pct, show) {
		var wrap = $('plugin-progress');
		if (wrap) wrap.style.display = show ? '' : 'none';
		var bar = $('plugin-progress-bar');
		if (bar) bar.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
		var txt = $('plugin-progress-pct');
		if (txt) txt.textContent = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
	}

	function pluginVersionText(v) {
		if (!v) return '未知';
		v = String(v);
		return v.charAt(0) === 'v' ? v : 'v' + v;
	}

	// 当前页面模板写入的 LuCI 资源缓存戳（data-asset-stamp / style.css?v=）。
	function assetVersion() {
		var box = document.querySelector('.ou-container[data-asset-stamp]');
		var v = box ? box.getAttribute('data-asset-stamp') : '';
		if (v) return v;
		var link = document.querySelector('link[href*="style.css?v="]') ||
			document.querySelector('script[src*="app.js?v="]');
		var url = link ? (link.href || link.src || '') : '';
		var m = url.match(/[?&]v=([^&]+)/);
		return m ? decodeURIComponent(m[1]) : '';
	}

	function clearPluginReloadTimers() {
		if (pluginBackendWaitTimer) { clearInterval(pluginBackendWaitTimer); pluginBackendWaitTimer = null; }
		if (pluginAutoReloadTimer) { clearTimeout(pluginAutoReloadTimer); pluginAutoReloadTimer = null; }
	}

	// 带防缓存查询参数的硬刷新：绕过浏览器/代理对 LuCI HTML 与模板的缓存，
	// 同时让 uhttpd 重新按新资源戳输出 style.css / icons.js / app.js。
	function hardRefreshPage() {
		var ts = String(Date.now());
		try {
			var url = new URL(window.location.href);
			url.searchParams.set('_ou_v', ts);
			url.searchParams.set('_ou_t', ts);
			window.location.replace(url.toString());
		} catch (e) {
			var href = window.location.href.split('#')[0];
			href += (href.indexOf('?') >= 0 ? '&' : '?') + '_ou_t=' + ts;
			window.location.replace(href);
		}
	}

	function updateCacheStampRow(backendStamp) {
		var el = $('plugin-cache-stamp');
		if (!el) return;
		var pv = assetVersion();
		var bv = backendStamp || '';
		el.textContent = bv || pv || '—';
		el.title = '后端安装资源戳: ' + (bv || '未知') + '\n当前页面加载的资源戳: ' + (pv || '未知') +
			(pv && bv && pv !== bv ? '\n（不一致：磁盘文件已更新，页面仍是旧资源）' : '（一致）');
	}

	function setCacheBanner(on, backendStamp) {
		var b = $('ou-cache-banner');
		if (!b) return;
		showBtn('ou-cache-banner', !!on);
		if (on) {
			var txt = $('ou-cache-banner-text');
			if (txt) txt.textContent = '检测到插件文件已更新（当前页面缓存戳与新版不一致），加载新版界面后即可使用最新功能。';
		}
	}

	function checkAssetFreshness(info) {
		if (!info) return;
		var cv = info.cache_version || '';
		updateCacheStampRow(cv);
		var pv = assetVersion();
		if (pv && cv && pv !== cv && !pluginUpdateInFlight) {
			setCacheBanner(true, cv);
		} else if (!cv || !pv || pv === cv) {
			setCacheBanner(false);
		}
	}

	function renderAutoReloadCountdown(backendStamp, secs) {
		clearTimeout(pluginAutoReloadTimer);
		pluginAutoReloadTimer = null;
		if (secs <= 0) {
			hardRefreshPage();
			return;
		}
		pluginHint('插件已更新，后台服务已就绪。当前页面仍是旧资源（缓存戳不一致），' + secs + ' 秒后自动加载新版界面。', 'ok');
		var hintEl = $('plugin-hint');
		if (hintEl) {
			var a = document.createElement('a');
			a.id = 'plugin-autoreload-cancel';
			a.href = '#';
			a.textContent = ' 取消自动刷新';
			a.style.marginLeft = '8px';
			a.style.fontWeight = '600';
			a.style.textDecoration = 'underline';
			a.addEventListener('click', function (ev) {
				ev.preventDefault();
				clearPluginReloadTimers();
				pluginHint('已取消自动刷新；需要切换新版界面时请手动点击「立即加载新版」。', 'warn');
			});
			hintEl.appendChild(a);
		}
		pluginAutoReloadTimer = setTimeout(function () {
			renderAutoReloadCountdown(backendStamp, secs - 1);
		}, 1000);
	}

	function refreshPluginAfterUpdate(result, ts) {
		var r = result || {};
		clearPluginReloadTimers();
		setPluginProgress(100, true);
		setText('plugin-latest', r.to ? 'v' + r.to : '—');
		setText('plugin-checked', fmtTime(ts));
		showBtn('btn-plugin-update', false);
		showBtn('btn-plugin-reload', false);
		lastPluginCheck = null;

		if (!pluginAutoReloadArmed) {
			// 非本次会话发起的旧 done 状态：绝不自动重载，仅提示状态与缓存戳。
			pluginBadge('已更新', 'ok');
			setText('plugin-current', pluginVersionText(r.installed_version || r.to || ''));
			pluginHint(r.message || '插件已更新完成。', 'ok');
			ubus('plugin_info').then(function (info) {
				if (info) {
					setText('plugin-current', pluginVersionText(info.local && info.local.display || ''));
					checkAssetFreshness(info);
					if (assetVersion() && info.cache_version && assetVersion() !== info.cache_version) {
						showBtn('btn-plugin-reload', true);
						pluginHint('插件已更新到 ' + pluginVersionText(info.local && info.local.display) +
							'，但当前页面仍是更新前加载的资源；点击「立即加载新版」即可切换。', 'warn');
					}
				}
			}).catch(function () {});
			refreshTasks();
			return;
		}

		// 本次会话主动发起的自更新：postinst 会 reload rpcd 与 uhttpd 并清理 LuCI 缓存，
		// 先等待后台 RPC 恢复可达，再按“页面缓存戳 vs 磁盘资源戳”决定是否倒计时刷新。
		pluginAutoReloadArmed = false;
		pluginBadge('已安装 · 恢复服务中', 'update');
		pluginHint('安装完成，正在等待后台服务重载并刷新 LuCI 缓存（通常 2~5 秒）...', '');
		var waited = 0;
		function probeReady() {
			waited += 1;
			ubus('plugin_info').then(function (info) {
				if (!info || !info.cache_version) {
					if (waited < 40) return;
				}
				clearInterval(pluginBackendWaitTimer);
				pluginBackendWaitTimer = null;
				pluginUpdateInFlight = false;
				if (!info) {
					pluginBadge('已更新', 'ok');
					pluginHint('插件包已写入，可点击「立即加载新版」加载最新界面。', 'warn');
					showBtn('btn-plugin-reload', true);
					refreshTasks();
					return;
				}
				pluginBadge('已更新', 'ok');
				setText('plugin-current', pluginVersionText(info.local && info.local.display || r.installed_version || r.to));
				setText('plugin-env', (info.manager || '') + ' · ' + (info.pkg_arch || info.arch || ''));
				setCacheBanner(false);
				updateCacheStampRow(info.cache_version);
				var pv = assetVersion(), cv = info.cache_version || '';
				if (pv && cv && pv !== cv) {
					showBtn('btn-plugin-reload', true);
					renderAutoReloadCountdown(cv, 6);
				} else {
					pluginHint('插件已更新到 ' + pluginVersionText(info.local && info.local.display || r.to) +
						'，且当前页面资源缓存戳与磁盘一致，无需刷新。', 'ok');
					showBtn('btn-plugin-reload', false);
				}
				refreshTasks();
			}).catch(function () {
				// rpcd / uhttpd reload 期间短暂连接失败属于预期，继续有限重试
				if (waited >= 40) {
					clearInterval(pluginBackendWaitTimer);
					pluginBackendWaitTimer = null;
					pluginUpdateInFlight = false;
					pluginBadge('已安装 · 待刷新', 'warn');
					pluginHint('安装包已写入，后台服务仍在恢复。稍后点击「立即加载新版」即可加载新界面。', 'warn');
					showBtn('btn-plugin-reload', true);
				}
			});
		}
		pluginBackendWaitTimer = setInterval(probeReady, 1500);
		probeReady();
		refreshTasks();
	}

	function stopPluginPoll() {
		if (pluginStatusTimer) {
			clearInterval(pluginStatusTimer);
			pluginStatusTimer = null;
		}
	}

	function snapshotPluginStatus() {
		return ubus('get_plugin_status').then(function (st) {
			pluginBaseline = {
				pid: (st && st.pid != null) ? st.pid : null,
				ts: Number((st && st.ts) || 0)
			};
		}).catch(function () {
			pluginBaseline = { pid: null, ts: 0 };
		});
	}

	function pluginIsFresh(st) {
		if (!st) return false;
		if (st.pid != null && pluginBaseline.pid != null)
			return st.pid !== pluginBaseline.pid;
		return Number(st.ts || 0) > pluginBaseline.ts;
	}

	function renderPluginInfo(info) {
		if (!info || info.ok === false) {
			pluginBadge('读取失败', 'err');
			pluginHint('插件信息读取失败，请刷新页面重试', 'err');
			return;
		}
		var local = info.local || {};
		var cur = $('plugin-current');
		if (cur) {
			cur.textContent = pluginVersionText(local.display || '未知');
			cur.title = (local.source_text || local.source || '') +
				(local.pkg_release ? '（发布号 r' + local.pkg_release + '）' : '');
		}
		setText('plugin-env', (info.manager || '未检测到包管理器') + ' · ' +
			(info.pkg_arch || info.arch || '未知架构'));
		var asset = $('plugin-asset');
		if (asset && !lastPluginCheck) {
			asset.innerHTML = '更新源：<span class="ou-fact-strong">' + esc(info.repo || '') + '</span><br>' +
				'<span class="ou-plugin-asset-sub">固定读取稳定 Release，按 ' + esc(info.manager || '包管理器') +
				' 与本机 ' + esc(info.pkg_arch || '架构') + ' 选择安装包。</span>';
		}
		checkAssetFreshness(info);
		if (!info.supported) {
			pluginBadge('环境不支持', 'err');
			pluginHint(info.reason || '当前环境无法自动更新插件', 'err');
			return;
		}
	}

	function loadPluginInfo() {
		return ubus('plugin_info').then(renderPluginInfo).catch(function (e) {
			pluginBadge('读取失败', 'err');
			pluginHint('插件信息读取失败: ' + e.message, 'err');
		});
	}

	function renderPluginCheckResult(res) {
		lastPluginCheck = res;
		if (!res) return;
		var latest = res.latest || {};
		if (res.local && res.local.display) {
			setText('plugin-current', pluginVersionText(res.local.display));
		}
		setText('plugin-latest', latest.version ? 'v' + latest.version : '—');
		setText('plugin-checked', fmtTime(res.checked_ts));

		var assetEl = $('plugin-asset');
		if (assetEl) {
			if (res.update_available && res.asset) {
				var a = res.asset;
				assetEl.innerHTML =
					'<span class="ou-fact-strong">' + esc(a.name || '安装包') + '</span><br>' +
					'<span class="ou-plugin-asset-sub">' + esc(a.size_human || '') +
					' · ' + esc(a.arch || '') + ' · SHA256 ' + esc((a.sha256 || '').substring(0, 16)) +
					'…</span>';
			} else if (res.latest) {
				assetEl.innerHTML = '<span class="ou-fact-strong">' + esc(latest.tag || '') + '</span><br>' +
					'<span class="ou-plugin-asset-sub">' + esc(latest.published_at || '—') +
					' · 无可用更新安装包</span>';
			}
		}

		if (res.ok !== true) {
			pluginBadge('检查失败', 'err');
			pluginHint(res.reason || '插件检查失败', 'err');
			showBtn('btn-plugin-update', false);
			return;
		}

		if (res.update_available) {
			pluginBadge('发现新版本', 'update');
			pluginHint(res.reason || ('可更新到 v' + latest.version), 'warn');
			showBtn('btn-plugin-update', true);
			setBusy('btn-plugin-update', false, '更新插件');
		} else {
			pluginBadge('已是最新', 'ok');
			pluginHint(res.reason || '当前已是最新稳定版', 'ok');
			showBtn('btn-plugin-update', false);
		}
		setBusy('btn-plugin-check', false, '检查插件更新');
	}

	function renderPluginStatus(st) {
		if (!st || st.state === 'idle') { showBtn('btn-plugin-update', false); showBtn('btn-plugin-reload', false); return false; }
		var state = st.state;
		var active = state === 'checking' || state === 'updating' ||
			state === 'downloading' || state === 'paused' || state === 'verifying' || state === 'installing';

		pluginUpdateInFlight = (state === 'updating' || state === 'downloading' || state === 'verifying' || state === 'installing');
		if (active) {
			setPluginProgress(st.pct || 0, true);
			var label = state === 'checking' ? '检查中' :
				state === 'downloading' ? '下载中' :
					state === 'paused' ? '已暂停' :
				state === 'verifying' ? '校验中' :
				state === 'installing' ? '安装中' : '更新中';
			pluginBadge(label, state === 'paused' ? 'warn' : 'update');
			var note = state === 'paused' ? (st.msg || '下载已暂停；可在下载任务区点击「继续」或「停止」') : (st.msg || label);
			// 软件包管理器可能卡在数据库锁或等待仓库索引。进程没退出时
			// 后端无法判定失败，这里按时间给出可操作的排查提示。
			var age = Math.floor(Date.now() / 1000) - (st.ts || 0);
			if (state === 'installing' && age > 300) {
				note += '（已持续 ' + Math.floor(age / 60) + ' 分钟，可能卡在软件包锁；' +
					'可查看 /tmp/online-upgrade.log，或 SSH 执行 ps | grep apk 排查）';
			}
			pluginHint(note, '');
			setBusy('btn-plugin-check', true, '检查插件更新');
			setBusy('btn-plugin-update', true, '更新插件');
			showBtn('btn-plugin-update', false);
			showBtn('btn-plugin-reload', false);
			return true;
		}

		setBusy('btn-plugin-check', false, '检查插件更新');
		setBusy('btn-plugin-update', false, '更新插件');

		if (state === 'checked') {
			setPluginProgress(100, false);
			renderPluginCheckResult(st.result);
			return false;
		}
		if (state === 'check_failed') {
			setPluginProgress(100, false);
			pluginBadge('检查失败', 'err');
			pluginHint(st.error || st.msg || '插件检查失败', 'err');
			showBtn('btn-plugin-update', false);
			return false;
		}
		if (state === 'done') {
			refreshPluginAfterUpdate(st.result, st.ts);
			return false;
		}
		if (state === 'failed') {
			setPluginProgress(st.pct || 0, true);
			pluginBadge(st.interrupted ? '更新已中断' : '更新失败', 'err');
			pluginHint(st.error || st.msg || '插件更新失败', 'err');
			if (st.interrupted) {
				// Re-running update rechecks Release and resumes the same validator-matching sidecar.
				showBtn('btn-plugin-update', true);
				setBusy('btn-plugin-update', false, '继续下载');
				pluginBadge('已停止 · 断点保留', 'warn');
				pluginHint(st.error || st.msg || '更新已停止，断点已保存，可直接继续下载。', 'warn');
			} else if (lastPluginCheck && lastPluginCheck.update_available) {
				showBtn('btn-plugin-update', true);
			} else {
				showBtn('btn-plugin-update', false);
			}
			refreshTasks();
			return false;
		}
		return false;
	}

	function startPluginPoll() {
		stopPluginPoll();
		pluginTicks = 0;
		pluginStatusTimer = setInterval(function () {
			pluginTicks++;
			if (pluginTicks > 90) {
				stopPluginPoll();
				pluginBadge('状态未知', 'err');
				pluginHint('未读取到本次插件任务的状态，请查看运行日志后重试', 'err');
				setBusy('btn-plugin-check', false, '检查插件更新');
				return;
			}
			ubus('get_plugin_status').then(function (st) {
				if (pluginFresh) {
					if (!pluginIsFresh(st)) return;
					pluginFresh = false;
				}
				if (!renderPluginStatus(st)) stopPluginPoll();
			}).catch(function () { /* 路由重启或瞬时 RPC 错误：继续轮询 */ });
		}, 1000);
	}

	function runPluginCheck() {
		clearPluginReloadTimers();
		pluginAutoReloadArmed = false;
		setCacheBanner(false);
		setBusy('btn-plugin-check', true, '检查中...');
		setBusy('btn-plugin-update', true, '更新插件');
		showBtn('btn-plugin-update', false);
		showBtn('btn-plugin-reload', false);
		setPluginProgress(0, false);
		pluginBadge('检查中', 'update');
		pluginHint('正在获取插件 Release 信息...', '');
		stopPluginPoll();
		snapshotPluginStatus().then(function () {
			pluginFresh = true;
			return ubus('start_plugin_check');
		}).then(function (r) {
			if (r && r.ok === false) {
				pluginFresh = false;
				pluginBadge('检查失败', 'err');
				pluginHint(r.error || '插件检查未能启动', 'err');
				setBusy('btn-plugin-check', false, '检查插件更新');
				return;
			}
			startPluginPoll();
		}).catch(function (e) {
			pluginFresh = false;
			pluginBadge('检查失败', 'err');
			pluginHint('插件检查请求失败: ' + e.message, 'err');
			setBusy('btn-plugin-check', false, '检查插件更新');
		});
	}

	function runPluginUpdate() {
		var r = lastPluginCheck;
		if (!r || !r.update_available || !r.asset) return;
		var from = r.local ? r.local.display : '未知';
		var to = r.latest ? r.latest.version : '未知';
		ouConfirm({
			tone: 'primary',
			eyebrow: '插件更新',
			title: '更新插件到 v' + to,
			message: '当前版本：' + from + '\n更新只替换插件本身，不会重启路由器；完成后自动检查 LuCI 资源缓存戳并加载新版界面（可随时取消）。',
			detail: r.asset.name + '\nSHA256: ' + (r.asset.sha256 || '').substring(0, 16) + '...',
			confirmText: '开始更新'
		}).then(function (ok) {
			if (!ok) return;
			clearPluginReloadTimers();
			pluginAutoReloadArmed = true;
			pluginUpdateInFlight = true;
			setCacheBanner(false);
			setBusy('btn-plugin-check', true, '检查插件更新');
			setBusy('btn-plugin-update', true, '启动中...');
			showBtn('btn-plugin-update', false);
			showBtn('btn-plugin-reload', false);
			setPluginProgress(0, true);
			pluginBadge('更新中', 'update');
			pluginHint('正在校验最新版本并准备下载...', '');
			stopPluginPoll();
			refreshTasks();
			snapshotPluginStatus().then(function () {
				pluginFresh = true;
				return ubus('start_plugin_update');
			}).then(function (res) {
				if (res && res.ok === false) {
					pluginFresh = false;
					pluginBadge('更新失败', 'err');
					pluginHint(res.error || '插件更新未能启动', 'err');
					setBusy('btn-plugin-check', false, '检查插件更新');
					setBusy('btn-plugin-update', false, '更新插件');
					showBtn('btn-plugin-update', true);
					return;
				}
				startPluginPoll();
			}).catch(function (e) {
				pluginFresh = false;
				pluginBadge('更新失败', 'err');
				pluginHint('插件更新请求失败: ' + e.message, 'err');
				setBusy('btn-plugin-check', false, '检查插件更新');
				setBusy('btn-plugin-update', false, '更新插件');
				showBtn('btn-plugin-update', true);
			});
		});
	}

	/* ---------------- 四套独立状态模型 / 统一诊断层 (v2.6) ----------------
	 * 只读渲染：get_states 只读取 /tmp 下的独立缓存文件，不消耗 GitHub 额度。
	 * 刷新走 refresh_states（detached），再有限次读取缓存，避免高频轮询。
	 * 所有状态同时用「文字 + data-state」表达，不依赖颜色单独区分。 */

	var statesBusy = false;      // 请求去重：同一时刻只允许一个 get_states 在途
	var statesRefreshing = false;
	var statesBaseline = 0;

	function stSetHtml(id, html) {
		var el = $(id);
		if (el) el.innerHTML = html;
	}

	function stRow(label, value, extraCls) {
		if (value === undefined || value === null || value === '' || value === 'unknown') return '';
		return '<div class="ou-st-row' + (extraCls ? ' ' + extraCls : '') + '">' +
			'<span class="ou-st-key">' + esc(label) + '</span>' +
			'<span class="ou-st-val">' + esc(value) + '</span></div>';
	}

	function stBadge(id, state, label) {
		var el = $(id);
		if (!el) return;
		el.setAttribute('data-state', String(state || 'unknown'));
		el.textContent = label || '未知';
	}

	function stList(arr, fmt, limit) {
		if (!Array.isArray(arr) || !arr.length) return '';
		var out = '', n = Math.min(arr.length, limit || 5);
		for (var i = 0; i < n; i++) out += fmt(arr[i]);
		if (arr.length > n) out += '<p class="ou-st-more">还有 ' + (arr.length - n) + ' 项…</p>';
		return out;
	}

	function stApiNote(api) {
		if (!api) return '';
		var bits = [];
		if (api.status === 'rate_limited') bits.push('API 限流');
		else if (api.status === 'error') bits.push('查询失败');
		else if (api.status === 'cached') bits.push('缓存命中');
		else if (api.status === 'ok') bits.push('实时数据');
		else bits.push('未查询');
		if (api.stale) bits.push('数据已过期，非实时');
		if (api.last_success_local) bits.push('上次成功 ' + api.last_success_local);
		if (api.error) bits.push(api.error);
		return '<p class="ou-st-api" data-status="' + esc(api.status || '') + '">' +
			esc(bits.join(' · ')) + '</p>';
	}

	function renderActions(a) {
		if (!a) return;
		stBadge('st-actions-state', a.state, a.state_label);
		var h = '<p class="ou-st-lead">' + esc(a.detail || '') + '</p>';
		var lb = a.latest_build;
		if (lb && lb.workflow_name) {
			h += '<div class="ou-st-kv">' +
				stRow('Workflow', lb.workflow_name) +
				stRow('状态', lb.state_label) +
				stRow('分支', lb.branch) +
				stRow('Commit', lb.sha ? String(lb.sha).substring(0, 10) : '') +
				stRow('触发方式', lb.event) +
				stRow('开始时间', lb.started_at_local || lb.created_at_local) +
				stRow('完成时间', lb.completed_at_local) +
				(lb.html_url ? '<div class="ou-st-row"><a class="ou-file-text" href="' + esc(lb.html_url) +
					'" target="_blank" rel="noopener">在 GitHub 查看本次运行 ↗</a></div>' : '') +
				'</div>';
		}
		if (a.runs && a.runs.length > 1) {
			h += '<details class="ou-st-details"><summary>全部运行记录 (' + a.runs.length + ')</summary>' +
				stList(a.runs, function (r) {
					return '<div class="ou-st-mini"><span class="ou-file-text">' + esc(r.workflow_name) +
						'</span><span class="ou-st-mini-state" data-state="' + esc(r.state) + '">' +
						esc(r.state_label) + '</span><span>' + esc(r.branch) + '</span></div>';
				}, 10) + '</details>';
		}
		if (a.workflow_count) h += '<p class="ou-st-foot">自动发现 ' + a.workflow_count + ' 个 Workflow，' +
			a.run_count + ' 条运行记录' +
			(a.workflow_filter ? '（已按 ' + esc(a.workflow_filter) + ' 筛选）' : '') + '</p>';
		h += stApiNote(a.api);
		stSetHtml('st-actions-body', h);
	}

	function renderReleases(r) {
		if (!r) return;
		stBadge('st-releases-state', r.state, r.state_label);
		var h = '<p class="ou-st-lead">' + esc(r.detail || '') + '</p>';
		if (r.latest && r.latest.tag_name) {
			h += '<div class="ou-st-kv">' +
				stRow('Release', r.latest.name || r.latest.tag_name) +
				stRow('Tag', r.latest.tag_name) +
				stRow('发布时间', r.latest.published_at_local) +
				stRow('预发布', r.latest.prerelease ? '是' : '否') +
				stRow('资产数', r.latest.asset_count) +
				(r.latest.html_url ? '<div class="ou-st-row"><a class="ou-file-text" href="' +
					esc(r.latest.html_url) + '" target="_blank" rel="noopener">查看 Release ↗</a></div>' : '') +
				'</div>';
		}
		if (r.releases && r.releases.length > 1) {
			h += '<details class="ou-st-details"><summary>全部 Release (' + r.releases.length + ')</summary>' +
				stList(r.releases, function (rel) {
					return '<div class="ou-st-mini"><span class="ou-file-text">' + esc(rel.tag_name) +
						'</span><span>' + esc(rel.published_at_local || '') + '</span><span>' +
						(rel.prerelease ? '预发布' : '正式') + '</span></div>';
				}, 10) + '</details>';
		}
		h += '<p class="ou-st-foot">资产合计 ' + (r.total_assets || 0) +
			' 个，其中识别为固件候选 ' + (r.total_firmware_candidates || 0) + ' 个</p>';
		h += stApiNote(r.api);
		stSetHtml('st-releases-body', h);
	}

	function renderArtifacts(t) {
		if (!t) return;
		stBadge('st-artifacts-state', t.state, t.state_label);
		var h = '<p class="ou-st-lead">' + esc(t.detail || '') + '</p>';
		if (t.artifacts && t.artifacts.length) {
			h += stList(t.artifacts, function (a) {
				return '<div class="ou-st-art"><span class="ou-file-text">' + esc(a.name) + '</span>' +
					'<span>' + esc(a.size_human) + '</span>' +
					'<span>' + (a.expired ? '已过期' : '未过期') + '</span>' +
					'<span>' + (a.downloadable ? '可下载' : '匿名不可下载') + '</span>' +
					'<span class="ou-st-art-time">' + esc(a.expires_at_local || '') + '</span></div>';
			}, 6);
			h += '<p class="ou-st-foot">未过期 ' + (t.usable_count || 0) + ' 个 / 已过期 ' +
				(t.expired_count || 0) + ' 个 / 可下载 ' + (t.downloadable_count || 0) + ' 个</p>';
		}
		h += '<p class="ou-st-note">Artifact 会过期，且内部文件必须下载后安全解析，名称不足以判定固件。</p>';
		h += stApiNote(t.api);
		stSetHtml('st-artifacts-body', h);
	}

	function renderCompat(c) {
		if (!c) return;
		stBadge('st-compat-state', c.state, c.state_label);
		var h = '<p class="ou-st-lead">' + esc(c.detail || '') + '</p>';
		if (c.checks && c.checks.length) {
			h += stList(c.checks, function (chk) {
				var layers = '';
				if (chk.layers && chk.layers.length) {
					layers = '<div class="ou-st-layers">' + chk.layers.map(function (l) {
						return '<span class="ou-st-layer" data-passed="' + (l.passed ? '1' : '0') + '">' +
							'L' + l.layer + ' ' + esc(l.name) + (l.passed ? ' ✓' : ' · 待验证') + '</span>';
					}).join('') + '</div>';
				}
				return '<div class="ou-st-fw"><span class="ou-file-text">' + esc(chk.name) + '</span>' +
					'<span class="ou-st-fw-state" data-state="' + esc(chk.state) + '">' +
					esc(chk.state_label) + '</span><span>' + esc(chk.match_level_label) + '</span>' +
					'<p class="ou-st-fw-reason">' + esc(chk.reason) + '</p>' + layers + '</div>';
			}, 4);
		}
		h += '<p class="ou-st-foot">' + (c.can_upgrade ? '允许进入刷写流程' : '暂不允许自动刷写') +
			' · 本机 ' + (c.supports_sysupgrade_test ? '支持' : '不支持') + ' sysupgrade -T 预检</p>';
		h += stApiNote(c.api);
		stSetHtml('st-compat-body', h);
	}

	function renderDeviceInfo(d) {
		if (!d) return;
		stBadge('st-device-state', d.complete ? 'ok' : 'warning', d.complete ? '信息完整' : '部分未知');
		var compat = Array.isArray(d.compatible) ? d.compatible.join(', ') : d.compatible;
		var methods = Array.isArray(d.upgrade_methods) ? d.upgrade_methods.join(', ') : d.upgrade_methods;
		var h = '<div class="ou-st-kv ou-st-kv-device">' +
			stRow('设备型号', d.model) + stRow('board_name', d.board_name) +
			stRow('Device Tree Compatible', compat) +
			stRow('Target', d.target) + stRow('Subtarget', d.subtarget) +
			stRow('CPU 架构', d.cpu_arch) + stRow('Package Arch', d.pkg_arch) +
			stRow('ABI', d.abi) + stRow('发行版', d.distro) +
			stRow('固件版本', d.firmware_version) + stRow('内核版本', d.kernel_version) +
			stRow('系统标识', d.system_id) + stRow('固件平台', d.platform) +
			stRow('支持的升级方式', methods) + '</div>';
		if (d.unknown_fields && d.unknown_fields.length)
			h += '<p class="ou-st-note">以下字段未能识别，已保留未知（未推测）：' +
				esc(d.unknown_fields.join('、')) + '</p>';
		stSetHtml('st-device-body', h);
	}

	function renderNetwork(net, policy) {
		var state = 'not_checked', label = '未检测';
		var h = '';
		if (net) {
			state = net.class || 'unknown';
			label = net.label || '未知';
			h = '<div class="ou-st-kv">' +
				stRow('检测结果', net.label) + stRow('说明', net.detail) +
				stRow('HTTP 状态', net.http_status ? String(net.http_status) : '') +
				stRow('耗时', net.latency_ms ? net.latency_ms + ' ms' : '') +
				stRow('上次成功', net.last_success_local) +
				(net.stale ? stRow('数据状态', '缓存/已过期，非实时') : '') + '</div>';
		} else {
			h = '<p class="ou-st-empty">尚未执行网络连通性检测（真实 HTTP 请求，非 Ping）</p>';
		}
		if (policy) {
			h += '<p class="ou-st-foot">线路策略：' +
				(policy.api_via_proxy ? 'API 可经加速源' : 'API 默认直连 api.github.com') +
				' · 下载加速源优先、失败回退官方 · TLS 校验' +
				(policy.tls_verification_disabled ? '已关闭（异常）' : '开启') +
				' · 并发上限 ' + policy.max_concurrency + '</p>';
		}
		stBadge('st-network-state', state, label);
		stSetHtml('st-network-body', h);
	}

	function renderDiagnostics(diag) {
		if (!diag) return;
		var sev = diag.severity || 'unknown';
		var box = $('st-diag');
		if (box) box.setAttribute('data-severity', sev);
		setText('st-diag-severity', diag.severity_label || '未知');
		setText('st-diag-summary', diag.summary || '暂无诊断结论');
		var h = '';
		if (diag.blocking_reasons && diag.blocking_reasons.length) {
			h += '<div class="ou-st-diag-block"><strong>无法升级的原因</strong><ul>' +
				diag.blocking_reasons.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
				'</ul></div>';
		} else {
			h += '<div class="ou-st-diag-ok"><span class="ou-st-diag-ok-dot"></span>' +
				'当前没有阻断升级的因素；仍需下载后完成完整性与本机预检</div>';
		}
		if (diag.next_actions && diag.next_actions.length) {
			h += '<div class="ou-st-diag-next"><strong>建议下一步</strong><ol>' +
				diag.next_actions.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
				'</ol></div>';
		}
		if (diag.sections && diag.sections.length) {
			// blocking / next 已在上面单独成段，明细里不再重复
			var secs = diag.sections.filter(function (s) {
				return s.key !== 'blocking' && s.key !== 'next';
			});
			if (secs.length) {
				h += '<details class="ou-st-details" id="st-diag-sections"><summary>完整诊断明细（' +
					secs.length + ' 项）</summary><div class="ou-st-diag-grid">';
				for (var i = 0; i < secs.length; i++) {
					var s = secs[i];
					var ev = '';
					if (s.evidence && s.evidence.length) {
						ev = '<ul class="ou-st-diag-ev">' + s.evidence.slice(0, 3).map(function (e) {
							return '<li>' + esc(e) + '</li>';
						}).join('') + '</ul>';
					}
					h += '<div class="ou-st-diag-sec" data-severity="' + esc(s.severity) + '">' +
						'<div class="ou-st-diag-sec-title"><span class="ou-st-diag-sec-sev">' +
						esc(s.severity_label) + '</span>' + esc(s.title) + '</div>' +
						'<p>' + esc(s.text) + '</p>' + ev + '</div>';
				}
				h += '</div></details>';
			}
		}
		stSetHtml('st-diag-body', h);
	}

	function renderStates(st) {
		if (!st || st.ok === false) {
			hint('states-hint', (st && st.error) ? ('读取状态失败: ' + st.error +
				(st.hint ? '。' + st.hint : '')) : '读取状态失败', 'err');
			return;
		}
		statesBaseline = Number(st.generated_at) || 0;
		renderDiagnostics(st.diagnostics);
		renderActions(st.actions);
		renderReleases(st.releases);
		renderArtifacts(st.artifacts);
		renderCompat(st.compat);
		renderDeviceInfo(st.device);
		renderNetwork(st.network, st.policy);

		var fresh = (st.model_freshness || st.diagnostics && st.diagnostics.model_freshness) || [];
		var staleCount = 0;
		for (var i = 0; i < fresh.length; i++) if (fresh[i].stale) staleCount++;
		var pill = $('st-freshness-pill');
		if (pill) {
			pill.setAttribute('data-state', staleCount ? 'warning' : 'ok');
			pill.innerHTML = '<span class="ou-dot ' + (staleCount ? '' : 'ok') + '"></span> ' +
				(staleCount ? (staleCount + ' 套缓存数据') : '状态已同步');
		}
		// hint() 用 textContent 写入，不能再 esc()，否则会显示 &amp; 等实体
		hint('states-hint', '仓库 ' + (st.repo || '未配置') + ' · ' +
			(st.generated_at_local || '') + ' · 四套状态独立缓存，API 故障不覆盖真实状态', '');
	}

	// get_states 被 rpcd 拒绝（升级后 rpcd 未重载 / 会话 ACL 快照过期）时，
	// 四套面板保持「尚未查询」会让用户误以为功能没做；这里改为明确的
	// 文字化失败状态 + 可操作指引，不用颜色单独表达。
	function renderStatesFailure(msg) {
		var note = '<p class="ou-st-empty">' + esc(msg) + '</p>';
		var ids = ['actions', 'releases', 'artifacts', 'compat', 'device', 'network'];
		for (var i = 0; i < ids.length; i++) {
			stBadge('st-' + ids[i] + '-state', 'error', '无法读取');
			stSetHtml('st-' + ids[i] + '-body', note);
		}
		stBadge('st-diag-severity', 'error', '异常');
		stSetHtml('st-diag-summary', '远程状态未加载');
		stSetHtml('st-diag-body', note);
		var pill = $('st-freshness-pill');
		if (pill) pill.setAttribute('data-state', 'error');
	}

	// 请求去重：同一时刻只允许一个 get_states 在途，避免轮询叠加浪费请求。
	function loadStates() {
		if (statesBusy) return Promise.resolve(null);
		statesBusy = true;
		return ubus('get_states').then(function (st) {
			renderStates(st);
			return st;
		}).catch(function (e) {
			hint('states-hint', '读取状态失败: ' + e.message, 'err');
			renderStatesFailure(e.message);
			return null;
		}).then(function (st) {
			statesBusy = false;
			return st;
		});
	}

	// 刷新：detached 提交后有限次读取缓存（最多 4 次，约 8 秒），
	// 不做无限轮询；用户可随时点「读取缓存」手动刷新。
	function refreshStates(force) {
		if (statesRefreshing) return;
		statesRefreshing = true;
		setBusy('btn-states-refresh', true, '刷新中...');
		hint('states-hint', '已提交状态刷新，正在等待各模型独立写入缓存...', '');
		ubus('refresh_states', { model: '', force: !!force }).then(function (r) {
			if (r && r.ok === false) {
				hint('states-hint', '刷新被拒绝: ' + (r.error || ''), 'err');
				statesRefreshing = false;
				setBusy('btn-states-refresh', false, '刷新状态');
				return;
			}
			var tries = 0;
			var tick = function () {
				tries++;
				loadStates().then(function () {
					if (tries >= 4) {
						statesRefreshing = false;
						setBusy('btn-states-refresh', false, '刷新状态');
						return;
					}
					setTimeout(tick, 2000);
				});
			};
			setTimeout(tick, 1800);
		}).catch(function (e) {
			hint('states-hint', '刷新请求失败: ' + e.message, 'err');
			statesRefreshing = false;
			setBusy('btn-states-refresh', false, '刷新状态');
		});
	}

	/* ---------------- 诊断工具（v2.6） ---------------- */

	// 从当前表单取仓库地址：通用地址 > 旧 owner/repo > 粘贴的完整 URL
	function currentRepoSpec() {
		var ids = ['cfg-repo-url', 'cfg-repo', 'cfg-url'];
		for (var i = 0; i < ids.length; i++) {
			var el = $(ids[i]);
			if (el && el.value.trim()) return el.value.trim();
		}
		return '';
	}

	function probeRepo() {
		var repo = currentRepoSpec();
		if (!repo) { hint('states-hint', '请先在「仓库配置」中填写仓库地址', 'err'); return; }
		setBusy('btn-probe-repo', true, '校验中...');
		hint('states-hint', '正在校验仓库地址并读取公开信息...', '');
		ubus('probe_repo', { repo: repo }).then(function (r) {
			if (r && r.ok) {
				var meta = r.repo || {};
				var wf = (r.workflows && r.workflows.length) || 0;
				hint('states-hint', '仓库可用：' + esc(meta.slug || (r.parsed && r.parsed.slug) || repo) +
					(meta.default_branch ? (' · 默认分支 ' + esc(meta.default_branch)) : '') +
					' · 发现 ' + wf + ' 个公开 Workflow', 'ok');
			} else {
				hint('states-hint', '仓库校验失败：' + esc((r && r.error) || '未知错误'), 'err');
			}
		}).catch(function (e) {
			hint('states-hint', '仓库校验请求失败: ' + e.message, 'err');
		}).then(function () {
			setBusy('btn-probe-repo', false, '校验仓库');
		});
	}

	function runNetcheck() {
		setBusy('btn-netcheck', true, '检测中...');
		hint('states-hint', '正在执行真实 HTTP 连通性探测...', '');
		ubus('netcheck', { force: true }).then(function (r) {
			var ok = r && (r.class === 'ok' || r.label === '正常');
			hint('states-hint', '网络检测：' + esc((r && r.label) || '未知') +
				' — ' + esc((r && r.detail) || '') +
				((r && r.http_status) ? (' (HTTP ' + r.http_status + ')') : ''), ok ? 'ok' : 'err');
			loadStates();
		}).catch(function (e) {
			hint('states-hint', '网络检测请求失败: ' + e.message, 'err');
		}).then(function () {
			setBusy('btn-netcheck', false, '网络检测');
		});
	}

	function clearStatesCache() {
		setBusy('btn-clear-states', true, '清理中...');
		ubus('clear_states_cache').then(function (r) {
			hint('states-hint', '已清空 ' + ((r && r.cleared) || 0) +
				' 份状态缓存；固件文件、任务历史与运行日志不受影响', 'ok');
			loadStates();
		}).catch(function (e) {
			hint('states-hint', '清空缓存失败: ' + e.message, 'err');
		}).then(function () {
			setBusy('btn-clear-states', false, '清空状态缓存');
		});
	}

	/* ---------------- 手机端信息密度 ---------------- */

	/* ---------------- 初始化 ---------------- */

	function boot() {
		if (window.OUIcons) {
			OUIcons.mountIcons(document);
			OUIcons.renderRebootGraphic($('reboot-graphic-mount'));
			OUIcons.renderHero($('hero-telemetry'), { mode: 'idle', pct: 0, lanes: 6, label: '多连接引擎就绪' });
			OUIcons.renderRing($('task-live-ring'), 0, { tone: 'muted', label: '就绪' });
			OUIcons.renderSegments($('task-live-segments'), '', { max: 32, height: 20 });
			OUIcons.renderSparkline($('task-speed-spark'), [], {});
		}
		$('btn-check').addEventListener('click', runCheck);

	// Token 默认掩码显示，可临时切换为明文核对。
	(function () {
		var btn = $('btn-toggle-token'), field = $('cfg-token');
		if (!btn || !field) return;
		btn.addEventListener('click', function () {
			var show = field.type === 'password';
			field.type = show ? 'text' : 'password';
			var lbl = btn.querySelector('.btn-label'); if (lbl) lbl.textContent = show ? '隐藏' : '显示';
		});
	})();
		$('btn-upgrade').addEventListener('click', function () { startUpgrade(false); });
		$('btn-force').addEventListener('click', function () { startUpgrade(true); });
		$('btn-backup').addEventListener('click', runBackup);
		$('btn-download').addEventListener('click', downloadBackup);
		$('btn-auto-restore').addEventListener('click', autoRestore);
		$('btn-manual-restore').addEventListener('click', manualRestorePick);
		$('manual-backup-file').addEventListener('change', manualRestoreUpload);
		$('btn-parse-url').addEventListener('click', parseUrl);
		$('btn-fetch-assets').addEventListener('click', fetchAssets);
		$('cfg-asset').addEventListener('change', onAssetSelected);
		$('btn-apply-asset').addEventListener('click', applyAsset);
		$('btn-save-config').addEventListener('click', saveConfig);
		$('btn-refresh-log').addEventListener('click', refreshLog);
		var logTgl = $('btn-toggle-log');
		if (logTgl) logTgl.addEventListener('click', function () {
			var lc = $('card-log');
			if (!lc) return;
			var open = !lc.classList.contains('is-expanded');
			lc.classList.toggle('is-expanded', open);
			logTgl.setAttribute('aria-expanded', open ? 'true' : 'false');
			var lbl = logTgl.querySelector('.btn-label');
			if (lbl) lbl.textContent = open ? '收起' : '展开';
		});
		$('btn-clear-log').addEventListener('click', clearLog);
		$('btn-refresh-tasks').addEventListener('click', refreshTasks);
		$('btn-task-more').addEventListener('click', function () { taskExpanded = !taskExpanded; renderTaskList(); });
		document.querySelector('.ou-filter-group').addEventListener('click', function (e) {
			var el = e.target;
			while (el && !el.hasAttribute('data-task-filter')) el = el.parentElement;
			if (!el || el === this) return;
			taskFilter = el.getAttribute('data-task-filter');
			taskExpanded = false;
			renderTaskList();
		});
		$('task-list').addEventListener('click', function (e) {
			var el = e.target;
			while (el && el !== this && !el.hasAttribute('data-act')) el = el.parentElement;
			if (!el || el === this) return;
			var id = el.getAttribute('data-task-id');
			var t = null;
			for (var i = 0; i < lastTasks.length; i++) if (lastTasks[i].id === id) { t = lastTasks[i]; break; }
			if (!t) return;
			if (el.getAttribute('data-act') === 'detail') showTaskDetail(id);
			else if (el.getAttribute('data-act') === 'delete') deleteTask(id, t.state);
		});
		$('btn-start-download').addEventListener('click', startDownload);
		$('btn-pause-download').addEventListener('click', function () { taskCommand('pause_download', '暂停'); });
		$('btn-resume-download').addEventListener('click', function () { taskCommand('resume_download', '继续'); });
		$('btn-cancel-download').addEventListener('click', function () { taskCommand('cancel_download', '停止'); });
		$('btn-reload').addEventListener('click', function () { hardRefreshPage(); });
		$('btn-plugin-check').addEventListener('click', runPluginCheck);
		$('btn-plugin-update').addEventListener('click', runPluginUpdate);
		$('btn-plugin-reload').addEventListener('click', function () { clearPluginReloadTimers(); hardRefreshPage(); });
		$('btn-cache-reload') && $('btn-cache-reload').addEventListener('click', function () { clearPluginReloadTimers(); hardRefreshPage(); });
		$('btn-cache-dismiss') && $('btn-cache-dismiss').addEventListener('click', function () { setCacheBanner(false); });
		$('evidence-toggle').addEventListener('click', function () {
			setEvidenceExpanded(!$('check-evidence').classList.contains('is-open'));
		});
		// 四套状态模型 / 诊断层：只读加载缓存，刷新走独立 detached 命令
		$('btn-states-refresh') && $('btn-states-refresh').addEventListener('click', function () { refreshStates(false); });
		$('btn-states-reload') && $('btn-states-reload').addEventListener('click', function () { loadStates(); });
		$('btn-probe-repo') && $('btn-probe-repo').addEventListener('click', probeRepo);
		$('btn-netcheck') && $('btn-netcheck').addEventListener('click', runNetcheck);
		$('btn-clear-states') && $('btn-clear-states').addEventListener('click', clearStatesCache);
		bindDialog();
		bindLogFilters();
		bindDrawers();

		document.querySelectorAll('.ou-quick-pill').forEach(function (pill) {
			pill.addEventListener('click', function () {
				var p = this.getAttribute('data-proxy');
				$('cfg-proxy').value = p;
				hint('config-hint', p ? ('已填入代理节点: ' + p) : '已切换为 GitHub 直连模式', 'ok');
				updateDrawerDirty('config');
			});
		});

		refreshLog();
		// 模块数据按需加载：打开对应抽屉时才读取，避免首屏叠加无关请求。
		ubus('get_plugin_status').then(function (st) {
			if (renderPluginStatus(st)) startPluginPoll();
		}).catch(function () {});
		// 纯本地资源戳对比：若通过 SSH 或外部包管理器升级了插件，提示加载新版界面（不自动刷新）
		ubus('plugin_info').then(function (info) {
			if (info && !pluginUpdateInFlight) checkAssetFreshness(info);
		}).catch(function () {});
		ubus('get_sysinfo').then(renderSysinfo).catch(function () { setText('cur-ver', '读取失败'); });
		ubus('get_config').then(function (r) {
			fillConfig(r.settings || {});
			setConfigBaseline();
		}).catch(function (e) {
			hint('config-hint', ' 读取配置失败: ' + e.message, 'err');
		});
		refreshTasks();
		taskTimer = setInterval(function () { if (!document.hidden) refreshTasks(); }, 2000);
		document.addEventListener('visibilitychange', function () { if (!document.hidden) { taskFailCount = 0; refreshTasks(); } });

		// 若已有任务在运行（例如升级途中刷新了页面），恢复对应的界面状态
		ubus('get_status').then(function (st) {
			if (st.stage === 'idle' || st.stage === 'check_done' || st.stage === 'check_failed') {
				if (st.stage === 'check_done' && st.result) renderCheckResult(st.result);
				return;
			}
			if (st.stage === 'flashing') { showRebootOverlay(); return; }
			if (st.stage === 'downloading' || st.stage === 'paused' || st.stage === 'downloaded' ||
				st.stage === 'saving' || st.stage === 'backing_up' || st.stage === 'backup_done') {
				if (st.stage === 'downloaded' && st.result && st.result.firmware) {
					$('card-progress').classList.add('is-download-only');
					renderProgress(st);
					return;
				}
				renderProgress(st);
				pollUpgrade('auto');
			}
		}).catch(function () {});
	}

	if (document.readyState === 'loading')
		document.addEventListener('DOMContentLoaded', boot);
	else
		boot();
})();
