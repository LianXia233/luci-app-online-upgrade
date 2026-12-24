#!/usr/bin/env python3
"""Fast CI checks for the dynamic-SVG LuCI frontend and packaging contract."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "root/www/luci-static/resources/online-upgrade"
TPL = ROOT / "root/usr/share/ucode/luci/template/online-upgrade/main.ut"


def fail(msg: str) -> None:
    raise SystemExit(f"ui_static_check: {msg}")


def main() -> None:
    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    m = re.search(r"^PKG_VERSION\s*:?=\s*(\S+)\s*$", makefile, re.M)
    if not m:
        fail("Makefile PKG_VERSION not found")
    version = m.group(1)

    cargo_toml = (ROOT / "rust/Cargo.toml").read_text(encoding="utf-8")
    cm = re.search(r'^version\s*=\s*"([^"]+)"', cargo_toml, re.M)
    if not cm or cm.group(1) != version:
        fail(f"Cargo.toml version ({cm.group(1) if cm else None}) != PKG_VERSION ({version})")

    tpl = TPL.read_text(encoding="utf-8")
    app = (RES / "app.js").read_text(encoding="utf-8")
    icons = (RES / "icons.js").read_text(encoding="utf-8")

    if re.search(r"<svg\b", tpl, re.I):
        fail("main.ut still contains static <svg> markup; use data-ou-icon slots")
    if re.search(r"<svg\b", app, re.I):
        fail("app.js contains literal <svg> markup; use OUIcons.svg()/slotHtml()")

    for asset in ("icons.js", "app.js", "style.css"):
        needle = asset + "?v={{ ou_asset_stamp }}"
        if tpl.count(needle) != 1:
            fail(f"{needle} must appear exactly once in main.ut (dynamic LuCI cache stamp)")
    if tpl.index("icons.js?v=") > tpl.index("app.js?v="):
        fail("icons.js must be loaded before app.js")
    if f'data-pkg-version="{version}"' not in tpl:
        fail("main.ut data-pkg-version does not match PKG_VERSION")
    rel_m = re.search(r"^PKG_RELEASE\s*:?=\s*(\S+)\s*$", makefile, re.M)
    pkg_rel = rel_m.group(1) if rel_m else "1"
    if f"let ou_ver_fallback = '{version}-r{pkg_rel}';" not in tpl:
        fail("main.ut ou_ver_fallback must match PKG_VERSION-PKG_RELEASE")

    for asset in ("icons.js", "app.js", "style.css"):
        if asset not in makefile:
            fail(f"Makefile does not install/package {asset}")

    ids = re.findall(r'\bid="([^"]+)"', tpl)
    if len(ids) != len(set(ids)):
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        fail(f"duplicate element IDs in main.ut: {dupes}")

    required_ids = [
        "ou-hero-card", "hero-state-pill", "hero-telemetry",
        "card-modules", "card-status", "status-badge", "check-result",
        "card-progress", "pipeline-steps-wrap", "progress-stage-badge", "progress-text",
        "card-tasks", "task-count-badge", "task-summary-line",
        "btn-start-download", "btn-pause-download", "btn-resume-download", "btn-cancel-download",
        "task-live-ring", "task-live-name", "task-live-state", "task-live-segments",
        "task-live-metrics", "task-live-speed", "task-speed-spark", "task-list", "btn-task-more",
        "card-log", "log-view", "manual-backup-file", "btn-toggle-log", "plugin-cache-stamp", "ou-cache-banner", "btn-cache-reload", "btn-cache-dismiss", "reboot-graphic-mount", "ou-dialog",
    ]
    missing = [i for i in required_ids if i not in ids]
    if missing:
        fail(f"required template IDs missing: {missing}")

    drawers = set(re.findall(r'data-ou-drawer-open="([^"]+)"', tpl))
    if drawers != {"states", "backup", "config", "plugin"}:
        fail(f"unexpected drawer triggers: {sorted(drawers)}")

    sh = re.search(r"var SHAPES = (\{.*?\});\n", icons, re.S)
    if not sh:
        fail("SHAPES map not found in icons.js")
    shapes = json.loads(sh.group(1))

    used = set(re.findall(r'data-ou-icon="([^"]+)"', tpl))
    for m2 in re.finditer(r"slotHtml\(\s*(?:isPlugin\s*\?\s*'package'\s*:\s*'chip'|'([^']+)')", app):
        if m2.group(1):
            used.add(m2.group(1))
    for m2 in re.finditer(r"OUIcons\.svg\('([^']+)'", app):
        used.add(m2.group(1))
    unknown = sorted(u for u in used if u not in shapes)
    if unknown:
        fail(f"icon names without SHAPES entry: {unknown}")

    for forbidden in re.findall(r"ghp_[A-Za-z0-9]{30,}", tpl + app + icons):
        fail(f"hardcoded GitHub token detected (len={len(forbidden)})")

    for js in (RES / "icons.js", RES / "app.js"):
        subprocess.run(["node", "--check", str(js)], check=True)

    subprocess.run(["node", str(ROOT / "tests/icons_smoke.js")], check=True)
    print(f"ui_static_check: OK (version={version}, unique_ids={len(ids)}, icons={len(used)})")


if __name__ == "__main__":
    main()
