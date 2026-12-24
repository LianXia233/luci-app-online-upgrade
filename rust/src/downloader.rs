// Tokio 多连接下载器。
// 关键设计（参考 FluxDown HTTP 引擎）：
//  - Range 响应必须校验 Content-Range 与强 ETag，拒绝错段/200 全量写入；
//  - 断流或暂停直接断开 HTTP 流并记录块内偏移，重连从已落盘偏移续传；
//  - 取消、暂停、意外退出保留可续传断点；跨线路仅在强校验器一致时复用；
//  - 429/403 限流触发连接额度乘性收缩、退避和 Retry-After 感知；
//  - 独立 500ms 快照上报 + EMA 平滑速度，任务历史最多每 5 秒写一次闪存。

use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::{Client, StatusCode};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::io::SeekFrom;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncSeekExt, AsyncWriteExt};
use tokio::sync::{watch, Mutex as AsyncMutex};
use tokio::task::{JoinHandle, JoinSet};

use crate::taskctl::{DownloadControl, RunState, SlowPolicy, StopReason};

const DEFAULT_WORKERS: usize = 6;
const MAX_UCI_WORKERS: usize = 16;
const SINGLE_STREAM_MAX: u64 = 2 * 1024 * 1024;
const MAX_CHUNK_RETRIES: u32 = 3;
const MIN_ADAPTIVE_CHUNK: u64 = 256 * 1024;
const MIN_FORCE_CHUNK: u64 = 64 * 1024;
const MAX_GRID_CHUNKS: usize = 256;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(500);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);

/// 单次下载尝试的失败类型。
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DownloadError {
    /// 用户取消或慢速保护终止；不切换镜像，并保留断点。
    Stopped(StopReason),
    /// 当前线路的网络 / IO / 协议失败，可回退其它 URL。
    Other(String),
}

impl DownloadError {
    pub fn message(&self) -> String {
        match self {
            DownloadError::Stopped(r) => r.text().to_string(),
            DownloadError::Other(s) => s.clone(),
        }
    }

    pub fn is_route_failure(&self) -> bool {
        matches!(self, DownloadError::Other(_))
    }
}

impl std::fmt::Display for DownloadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message())
    }
}

#[derive(Clone, Copy, Debug)]
struct DlCfg {
    workers: usize,
    chunk_size: u64,
    stall: Duration,
    retries: u32,
    slow: SlowPolicy,
}

impl DlCfg {
    fn load() -> Self {
        let get_u32 = |key: &str, def: u32, lo: u32, hi: u32| -> u32 {
            crate::uci::get(key)
                .and_then(|v| v.parse::<u32>().ok())
                .map(|v| v.clamp(lo, hi))
                .unwrap_or(def)
        };
        Self {
            workers: get_u32(
                "dl_workers",
                DEFAULT_WORKERS as u32,
                1,
                MAX_UCI_WORKERS as u32,
            ) as usize,
            chunk_size: get_u32("dl_chunk_mb", 4, 1, 32) as u64 * 1024 * 1024,
            stall: Duration::from_secs(get_u32("dl_stall_sec", 30, 5, 600) as u64),
            retries: get_u32("dl_retries", MAX_CHUNK_RETRIES, 1, 10),
            slow: SlowPolicy::load(),
        }
    }
}

#[derive(Debug)]
pub struct Downloaded {
    pub total: u64,
    pub etag: Option<String>,
    pub resumed_chunks: usize,
    pub segments: usize,
    pub chunk_size: u64,
    pub chunks_total: usize,
    pub workers: usize,
}

/// 传给界面的实时下载进度快照（speed_bps 为平滑后的实时吞吐）。
#[derive(Clone, Debug)]
pub struct Progress {
    pub done: u64,
    pub total: u64,
    pub workers: usize,
    pub segments: usize,
    pub chunk_size: u64,
    pub chunks_total: usize,
    pub chunks_done: usize,
    pub chunks_running: usize,
    pub speed_bps: u64,
    /// 0=等待，1=传输中，2=完成。
    pub states: Vec<u8>,
}

pub type ProgressFn = Arc<dyn Fn(Progress) + Send + Sync>;

#[derive(Clone, Debug, Default)]
pub struct DownloadOptions {
    pub force_split: bool,
    /// 不含镜像前缀的稳定资产标识；跨加速源切换时用它绑定续传身份。
    pub source_key: String,
}

#[derive(Clone, Debug)]
struct Validators {
    etag: Option<String>,
    last_modified: Option<String>,
}

impl Validators {
    fn if_range(&self) -> Option<&str> {
        self.etag.as_deref().or_else(|| {
            self.last_modified
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
        })
    }
}

#[derive(Clone, Debug)]
struct Probe {
    total: Option<u64>,
    ranges: bool,
    validators: Validators,
}

fn header_text(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// 弱 ETag（W/...）不能充当 If-Range 强校验器（参考 FluxDown http_resume）。
fn strong_etag(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.len() >= 2 && s.starts_with('"') && s.ends_with('"') {
        Some(s.to_string())
    } else {
        None
    }
}

fn parse_content_range(raw: &str) -> Option<(u64, u64, u64)> {
    let rest = raw.trim();
    let lower = rest.to_ascii_lowercase();
    let rest = if lower.starts_with("bytes ") {
        &rest[6..]
    } else {
        return None;
    };
    let (range, total) = rest.split_once('/')?;
    let (start, end) = range.split_once('-')?;
    let start = start.trim().parse::<u64>().ok()?;
    let end = end.trim().parse::<u64>().ok()?;
    let total = total.trim().parse::<u64>().ok()?;
    if total == 0 || start > end || end >= total {
        return None;
    }
    Some((start, end, total))
}

fn parse_retry_after(headers: &HeaderMap) -> Option<Duration> {
    header_text(headers, "retry-after")
        .and_then(|s| s.parse::<u64>().ok())
        .map(Duration::from_secs)
        .map(|d| d.min(Duration::from_secs(120)))
}

fn content_encoding_ok(headers: &HeaderMap) -> bool {
    match header_text(headers, "content-encoding") {
        Some(enc) => enc.eq_ignore_ascii_case("identity"),
        None => true,
    }
}

fn validator_consistent(headers: &HeaderMap, expected: &Validators) -> bool {
    match (
        header_text(headers, "etag").and_then(|s| strong_etag(&s)),
        &expected.etag,
    ) {
        (Some(actual), Some(want)) => actual == *want,
        _ => true,
    }
}

/// 不支持的编码、HTTP 状态码、Content-Range 或校验器漂移都归为协议错误。
async fn probe(client: &Client, url: &str) -> Result<Probe, String> {
    let resp = client
        .get(url)
        .header("Accept", "application/octet-stream")
        .header("Accept-Encoding", "identity")
        .header("Range", "bytes=0-0")
        .timeout(CONNECT_TIMEOUT)
        .send()
        .await
        .map_err(|e| format!("探测失败: {e}"))?;

    let status = resp.status();
    let headers = resp.headers().clone();
    if !status.is_success() {
        return Err(format!("探测 HTTP {}", status.as_u16()));
    }
    if !content_encoding_ok(&headers) {
        return Err("服务器返回非 identity 编码，无法按字节 Range 校验".to_string());
    }
    let etag = header_text(&headers, "etag").and_then(|s| strong_etag(&s));
    let last_modified = header_text(&headers, "last-modified");
    let validators = Validators {
        etag,
        last_modified,
    };

    if status == StatusCode::PARTIAL_CONTENT {
        let cr = header_text(&headers, "content-range")
            .ok_or_else(|| "HTTP 206 缺少 Content-Range".to_string())?;
        let (s, e, total) =
            parse_content_range(&cr).ok_or_else(|| format!("非法 Content-Range: {cr}"))?;
        if s != 0 || e != 0 {
            return Err(format!("Range 0-0 返回错位区间 {s}-{e}"));
        }
        Ok(Probe {
            total: Some(total),
            ranges: total > 0,
            validators,
        })
    } else {
        Ok(Probe {
            total: resp.content_length().filter(|n| *n > 0),
            ranges: false,
            validators,
        })
    }
}

// ---- 断点续传 sidecar ----

#[derive(Clone, Debug)]
struct Parts {
    source_key: String,
    url: String,
    etag: Option<String>,
    last_modified: Option<String>,
    total: u64,
    chunk: u64,
    done: Vec<usize>,
    /// 未完成分块已经顺序写入磁盘的字节数（相对于 chunk.start）。
    partial: BTreeMap<usize, u64>,
}

fn parts_path(out: &str) -> String {
    format!("{out}.parts.json")
}

fn parts_to_json(p: &Parts) -> String {
    use crate::json::Value;
    let mut done = p.done.clone();
    done.sort_unstable();
    let partial: Vec<Value> = p
        .partial
        .iter()
        .map(|(idx, bytes)| Value::Arr(vec![Value::num(*idx as u64), Value::num(*bytes)]))
        .collect();
    Value::Obj(vec![
        ("version".into(), Value::num(2)),
        ("source_key".into(), Value::str(&p.source_key)),
        ("url".into(), Value::str(&p.url)),
        (
            "etag".into(),
            p.etag.as_deref().map(Value::str).unwrap_or(Value::Null),
        ),
        (
            "last_modified".into(),
            p.last_modified
                .as_deref()
                .map(Value::str)
                .unwrap_or(Value::Null),
        ),
        ("total".into(), Value::num(p.total)),
        ("chunk".into(), Value::num(p.chunk)),
        (
            "done".into(),
            Value::Arr(done.into_iter().map(|i| Value::num(i as u64)).collect()),
        ),
        ("partial".into(), Value::Arr(partial)),
    ])
    .dump()
}

/// 仅在持有 save_lock 时调用，保证写临时文件与 rename 的顺序。
async fn persist_parts(out: &str, parts: &Arc<Mutex<Parts>>, save_lock: &Arc<AsyncMutex<()>>) {
    let _guard = save_lock.lock().await;
    let body = {
        let p = parts.lock().unwrap_or_else(|e| e.into_inner());
        parts_to_json(&p)
    };
    let path = parts_path(out);
    let tmp = format!("{path}.tmp");
    if tokio::fs::write(&tmp, body).await.is_ok() {
        let _ = tokio::fs::rename(&tmp, &path).await;
    }
}

fn drop_parts(out: &str) {
    let _ = std::fs::remove_file(parts_path(out));
    let _ = std::fs::remove_file(format!("{}.tmp", parts_path(out)));
}

/// 续传兼容规则：同一 URL 无校验器也可续传；跨镜像必须有完全一致的强 ETag，
/// 或双方一致的 Last-Modified。强 ETag 一旦存在则任一侧变化都拒绝复用。
fn validator_allows_resume(p: &Parts, current_url: &str, current: &Validators) -> bool {
    let same_route = p.url == current_url;
    match (p.etag.as_deref(), current.etag.as_deref()) {
        (Some(old), Some(cur)) => return old == cur,
        (Some(_), None) | (None, Some(_)) => return false,
        (None, None) => {}
    }
    match (p.last_modified.as_deref(), current.last_modified.as_deref()) {
        (Some(old), Some(cur)) if !old.is_empty() && !cur.is_empty() => old == cur,
        (Some(_), _) | (_, Some(_)) => false,
        (None, None) => same_route,
    }
}

#[allow(clippy::too_many_arguments)]
fn load_parts(
    out: &str,
    _source_key: &str,
    current_url: &str,
    current: &Validators,
    total: u64,
    chunk: u64,
    chunks: &[Chunk],
) -> Option<Parts> {
    let meta = std::fs::metadata(out).ok()?;
    if meta.len() != total {
        return None;
    }
    let text = std::fs::read_to_string(parts_path(out)).ok()?;
    let v = crate::json::parse(&text).ok()?;
    let num = |k: &str| v.get(k).and_then(|x| x.as_u64()).unwrap_or(0);
    if num("total") != total || num("chunk") != chunk || chunk == 0 {
        return None;
    }
    let saved_url = v.get("url").and_then(|x| x.as_str()).unwrap_or("");
    let saved_source = v
        .get("source_key")
        .and_then(|x| x.as_str())
        .unwrap_or(saved_url)
        .to_string();
    let etag = v
        .get("etag")
        .and_then(|x| x.as_str())
        .filter(|s| !s.is_empty())
        .and_then(strong_etag);
    let last_modified = v
        .get("last_modified")
        .and_then(|x| x.as_str())
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let mut done_set = BTreeSet::new();
    for item in v.get("done").and_then(|x| x.as_arr()).unwrap_or(&[]) {
        if let Some(i) = item.as_u64() {
            if (i as usize) < chunks.len() {
                done_set.insert(i as usize);
            }
        }
    }
    let mut partial = BTreeMap::new();
    if let Some(arr) = v.get("partial").and_then(|x| x.as_arr()) {
        for pair in arr {
            if let Some(p) = pair.as_arr() {
                if let (Some(i), Some(bytes)) = (
                    p.first().and_then(|x| x.as_u64()),
                    p.get(1).and_then(|x| x.as_u64()),
                ) {
                    let idx = i as usize;
                    if idx < chunks.len()
                        && bytes > 0
                        && bytes < chunks[idx].len()
                        && !done_set.contains(&idx)
                    {
                        partial.insert(idx, bytes);
                    }
                }
            }
        }
    }
    let candidate = Parts {
        source_key: saved_source,
        url: saved_url.to_string(),
        etag,
        last_modified,
        total,
        chunk,
        done: done_set.into_iter().collect(),
        partial,
    };
    if validator_allows_resume(&candidate, current_url, current) {
        Some(candidate)
    } else {
        None
    }
}

// ---- 分块与自适应并发 ----

#[derive(Clone, Debug, PartialEq, Eq)]
struct Chunk {
    idx: usize,
    start: u64,
    end: u64,
}

impl Chunk {
    fn len(&self) -> u64 {
        self.end - self.start + 1
    }
}

fn build_chunks(total: u64, chunk_size: u64) -> Vec<Chunk> {
    if total == 0 || chunk_size == 0 {
        return Vec::new();
    }
    let mut v = Vec::new();
    let mut start = 0u64;
    while start < total {
        let end = start.saturating_add(chunk_size).min(total) - 1;
        v.push(Chunk {
            idx: v.len(),
            start,
            end,
        });
        start = end + 1;
    }
    v
}

/// 每个 worker 预切约 4 个任务块，让尾部和慢连接有机会负载均衡，
/// 同时把分块网格限制在 256 块以内以控制 sidecar 与 UI 成本。
fn choose_chunk_size(total: u64, configured: u64, workers: usize, force_split: bool) -> u64 {
    if total == 0 {
        return configured.max(1);
    }
    let target = if workers <= 1 {
        (total.div_ceil(2 * 1024 * 1024)).clamp(1, MAX_GRID_CHUNKS as u64)
    } else {
        (workers as u64 * 4).clamp(4, MAX_GRID_CHUNKS as u64)
    };
    let floor = if force_split && total <= SINGLE_STREAM_MAX {
        MIN_FORCE_CHUNK
    } else {
        MIN_ADAPTIVE_CHUNK
    };
    let ideal = total.div_ceil(target).max(floor);
    configured.max(floor).min(ideal)
}

struct WorkerGovernor {
    limit: AtomicUsize,
    max: usize,
    successes: AtomicUsize,
}

impl WorkerGovernor {
    fn new(max: usize) -> Self {
        Self {
            limit: AtomicUsize::new(max.max(1)),
            max: max.max(1),
            successes: AtomicUsize::new(0),
        }
    }

    fn limit(&self) -> usize {
        self.limit.load(Ordering::Relaxed).min(self.max).max(1)
    }

    /// 429 或确认发生并发压力的 403：乘性减半；普通瞬时错误仅小幅退让。
    fn on_rejection(&self, rate_limited: bool) {
        self.successes.store(0, Ordering::Relaxed);
        let _ = self
            .limit
            .try_update(Ordering::Relaxed, Ordering::Relaxed, |cur| {
                let next = if rate_limited {
                    (cur / 2).max(1)
                } else {
                    cur.saturating_sub(1).max(1)
                };
                (next < cur).then_some(next)
            });
    }

    /// 连续 4 个分块成功后加 1 恢复额度（不超过配置上限）。
    fn on_success(&self) {
        let n = self.successes.fetch_add(1, Ordering::Relaxed) + 1;
        if n.is_multiple_of(4) {
            self.limit
                .try_update(Ordering::Relaxed, Ordering::Relaxed, |cur| {
                    (cur < self.max).then_some(cur + 1)
                })
                .ok();
        }
    }
}

/// FluxDown CounterRate 思路：非零样本用 EMA，停流后逐步衰减而非保留峰值。
#[derive(Default)]
struct SmoothRate {
    ema: f64,
    idle_ticks: u32,
}

impl SmoothRate {
    fn observe(&mut self, sample_bps: u64) -> u64 {
        if sample_bps == 0 {
            self.idle_ticks = self.idle_ticks.saturating_add(1);
            self.ema *= if self.idle_ticks >= 2 { 0.45 } else { 0.8 };
        } else {
            self.idle_ticks = 0;
            if self.ema <= 0.0 {
                self.ema = sample_bps as f64;
            } else {
                self.ema = self.ema * 0.65 + sample_bps as f64 * 0.35;
            }
        }
        if self.ema < 1024.0 {
            0
        } else {
            self.ema.round() as u64
        }
    }
}

// ---- 任务控制与监控 ----

async fn wait_running(state: &mut watch::Receiver<RunState>) -> Result<(), DownloadError> {
    loop {
        let cur = state.borrow_and_update().clone();
        match cur {
            RunState::Running => return Ok(()),
            RunState::Paused => {}
            RunState::Stopped(r) => return Err(DownloadError::Stopped(r)),
        }
        if state.changed().await.is_err() {
            return Err(DownloadError::Stopped(StopReason::UserCancel(
                "下载控制通道已关闭".to_string(),
            )));
        }
    }
}

async fn wait_running_or_abort(
    state: &mut watch::Receiver<RunState>,
    abort_rx: &mut watch::Receiver<bool>,
) -> Result<bool, DownloadError> {
    loop {
        if *abort_rx.borrow() {
            return Ok(false);
        }
        match state.borrow_and_update().clone() {
            RunState::Running => return Ok(true),
            RunState::Stopped(r) => return Err(DownloadError::Stopped(r)),
            RunState::Paused => {}
        }
        tokio::select! {
            biased;
            changed = abort_rx.changed() => {
                if changed.is_err() || *abort_rx.borrow() { return Ok(false); }
            }
            changed = state.changed() => {
                if changed.is_err() {
                    return Err(DownloadError::Stopped(StopReason::UserCancel("下载控制通道已关闭".to_string())));
                }
            }
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct SlowTracker {
    low_secs: u64,
    low_bytes: u64,
}

impl SlowTracker {
    fn observe(&mut self, bps: u64, policy: &SlowPolicy, in_grace: bool) -> Option<(u64, u64)> {
        if in_grace || !policy.enabled() {
            self.reset();
            return None;
        }
        if bps < policy.min_bps {
            self.low_secs = self.low_secs.saturating_add(1);
            self.low_bytes = self.low_bytes.saturating_add(bps);
            if self.low_secs >= policy.window_secs {
                return Some((self.low_bytes / self.low_secs, self.low_secs));
            }
        } else {
            self.reset();
        }
        None
    }

    fn reset(&mut self) {
        self.low_secs = 0;
        self.low_bytes = 0;
    }
}

#[allow(clippy::too_many_arguments)]
fn spawn_rate_sampler(
    downloaded: Arc<AtomicU64>,
    policy: SlowPolicy,
    tx: watch::Sender<RunState>,
    rx: watch::Receiver<RunState>,
    shared_speed: Arc<AtomicU64>,
) -> JoinHandle<()> {
    tokio::spawn(async move {
        let start = Instant::now();
        let mut last_done = downloaded.load(Ordering::Relaxed);
        let mut last_tick = Instant::now();
        let mut tracker = SlowTracker::default();
        let mut smooth = SmoothRate::default();
        let mut ticker = tokio::time::interval(Duration::from_secs(1));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            ticker.tick().await;
            let state = rx.borrow().clone();
            if matches!(state, RunState::Stopped(_)) {
                shared_speed.store(0, Ordering::Relaxed);
                return;
            }
            let now_total = downloaded.load(Ordering::Relaxed);
            let secs = last_tick.elapsed().as_secs_f64().max(0.05);
            let delta = now_total.saturating_sub(last_done);
            last_done = now_total;
            last_tick = Instant::now();
            if matches!(state, RunState::Paused) {
                tracker.reset();
                shared_speed.store(smooth.observe(0), Ordering::Relaxed);
                continue;
            }
            let raw_bps = (delta as f64 / secs) as u64;
            let bps = smooth.observe(raw_bps);
            shared_speed.store(bps, Ordering::Relaxed);
            let in_grace = start.elapsed() < Duration::from_secs(policy.grace_secs);
            if let Some((avg, window_secs)) = tracker.observe(raw_bps, &policy, in_grace) {
                let reason = format!(
                    "下载速度异常缓慢，已自动停止：近 {window_secs} 秒平均 {:.1} KB/s，低于阈值 {:.1} KB/s（断点已保留，可换线路续传）",
                    avg as f64 / 1024.0,
                    policy.min_bps as f64 / 1024.0,
                );
                let _ = tx.send(RunState::Stopped(StopReason::Slow {
                    reason,
                    bps: avg,
                    min_bps: policy.min_bps,
                    window_secs,
                }));
                shared_speed.store(0, Ordering::Relaxed);
                return;
            }
        }
    })
}

#[allow(clippy::too_many_arguments)]
fn snapshot_progress(
    states: &Arc<Mutex<Vec<u8>>>,
    done: u64,
    total: u64,
    workers: usize,
    limit: usize,
    chunk_size: u64,
    speed_bps: u64,
) -> Progress {
    let guard = states.lock().unwrap_or_else(|e| e.into_inner());
    let chunks_done = guard.iter().filter(|&&s| s == 2).count();
    let chunks_running = guard.iter().filter(|&&s| s == 1).count();
    Progress {
        done,
        total,
        workers,
        segments: limit,
        chunk_size,
        chunks_total: guard.len(),
        chunks_done,
        chunks_running,
        speed_bps,
        states: guard.clone(),
    }
}

// ---- Range 请求与流内断点 ----

#[derive(Clone, Copy, Debug)]
struct RangeBounds {
    start: u64,
    end: u64,
    total: u64,
}

#[derive(Debug)]
enum RangeFailure {
    Stopped(StopReason),
    Paused,
    Aborted,
    Retry {
        msg: String,
        rate_limited: bool,
        retry_after: Option<Duration>,
    },
    Fatal(String),
}

impl RangeFailure {
    fn stopped(self) -> DownloadError {
        match self {
            RangeFailure::Stopped(r) => DownloadError::Stopped(r),
            other => DownloadError::Other(match other {
                RangeFailure::Paused => "下载已暂停".into(),
                RangeFailure::Aborted => "线路重试已中止".into(),
                RangeFailure::Stopped(_) => unreachable!(),
                RangeFailure::Retry { msg, .. } | RangeFailure::Fatal(msg) => msg,
            }),
        }
    }
}

fn interrupt_download_control(
    state: &mut watch::Receiver<RunState>,
) -> Option<Result<(), RangeFailure>> {
    let cur = state.borrow_and_update().clone();
    match cur {
        RunState::Running => None,
        RunState::Paused => Some(Err(RangeFailure::Paused)),
        RunState::Stopped(r) => Some(Err(RangeFailure::Stopped(r))),
    }
}

/// 下载单个分块从 `start_offset` 起的剩余字节。
/// 已写入成功的字节通过 `committed` 实时返回给调用方；即使返回错误、暂停或
/// 本地线路取消，也不会把已写偏移丢弃或重复计入全局进度。
#[allow(clippy::too_many_arguments)]
async fn fetch_range(
    client: &Client,
    out: &str,
    url: &str,
    bounds: RangeBounds,
    validators: &Validators,
    committed: &mut u64,
    stall: Duration,
    downloaded: &Arc<AtomicU64>,
    control_rx: &mut watch::Receiver<RunState>,
    abort_rx: &mut watch::Receiver<bool>,
) -> Result<(), RangeFailure> {
    let target_len = bounds.end - bounds.start + 1;
    if *committed >= target_len {
        return Ok(());
    }
    if let Err(r) = interrupt_download_control(control_rx).transpose() {
        return Err(r);
    }
    if *abort_rx.borrow() {
        return Err(RangeFailure::Aborted);
    }

    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .open(out)
        .await
        .map_err(|e| RangeFailure::Retry {
            msg: format!("打开目标文件失败: {e}"),
            rate_limited: false,
            retry_after: None,
        })?;
    file.seek(SeekFrom::Start(bounds.start + *committed))
        .await
        .map_err(|e| RangeFailure::Retry {
            msg: format!("定位文件偏移失败: {e}"),
            rate_limited: false,
            retry_after: None,
        })?;

    let result: Result<(), RangeFailure> = async {
        let from = bounds.start + *committed;
        let mut req = client
            .get(url)
            .header("Accept", "application/octet-stream")
            .header("Accept-Encoding", "identity")
            .header("Range", format!("bytes={from}-{}", bounds.end))
            .timeout(CONNECT_TIMEOUT);
        if *committed > 0 {
            if let Some(v) = validators.if_range() {
                if let Ok(hv) = HeaderValue::from_str(v) {
                    req = req.header(reqwest::header::IF_RANGE, hv);
                }
            }
        }

        let send_fut = req.send();
        tokio::pin!(send_fut);
        let resp = loop {
            tokio::select! {
                biased;
                changed = abort_rx.changed() => {
                    if changed.is_err() || *abort_rx.borrow() { return Err(RangeFailure::Aborted); }
                }
                changed = control_rx.changed() => {
                    if changed.is_err() {
                        return Err(RangeFailure::Stopped(StopReason::UserCancel("下载控制通道已关闭".to_string())));
                    }
                    if let Err(r) = interrupt_download_control(control_rx).transpose() { return Err(r); }
                }
                sent = &mut send_fut => break sent.map_err(|e| RangeFailure::Retry { msg: format!("建立连接失败: {e}"), rate_limited: false, retry_after: None })?,
            }
        };

        let status = resp.status();
        let headers = resp.headers();
        if status != StatusCode::PARTIAL_CONTENT {
            let code = status.as_u16();
            let msg = format!("Range 请求 HTTP {code}");
            if code == 429 || code == 403 || code == 408 || code == 425 || code >= 500 {
                return Err(RangeFailure::Retry {
                    msg,
                    rate_limited: code == 429 || code == 403,
                    retry_after: parse_retry_after(headers),
                });
            }
            return Err(RangeFailure::Fatal(if code == 200 {
                "服务器忽略 Range 并返回 HTTP 200，已拒绝写入错位数据".into()
            } else if code == 416 {
                "服务器拒绝续传偏移（HTTP 416），线路分块网格不匹配".into()
            } else {
                msg
            }));
        }
        if !content_encoding_ok(headers) {
            return Err(RangeFailure::Fatal("Range 响应使用了非 identity 内容编码".into()));
        }
        let cr = header_text(headers, "content-range")
            .ok_or_else(|| RangeFailure::Fatal("HTTP 206 缺少 Content-Range".into()))?;
        let (rs, re, rt) = parse_content_range(&cr)
            .ok_or_else(|| RangeFailure::Fatal(format!("非法 Content-Range: {cr}")))?;
        if rs != from || re != bounds.end || rt != bounds.total {
            return Err(RangeFailure::Fatal(format!(
                "Content-Range 不匹配：期望 {from}-{} / {}，实际 {rs}-{re} / {rt}",
                bounds.end, bounds.total
            )));
        }
        if !validator_consistent(headers, validators) {
            return Err(RangeFailure::Fatal("Range 响应 ETag 与探测结果不一致，拒绝混写不同版本".into()));
        }

        let mut stream = resp.bytes_stream();
        loop {
            if *committed >= target_len {
                break;
            }
            let next = tokio::select! {
                biased;
                changed = abort_rx.changed() => {
                    if changed.is_err() || *abort_rx.borrow() { return Err(RangeFailure::Aborted); }
                    continue;
                }
                changed = control_rx.changed() => {
                    if changed.is_err() {
                        return Err(RangeFailure::Stopped(StopReason::UserCancel("下载控制通道已关闭".to_string())));
                    }
                    if let Err(r) = interrupt_download_control(control_rx).transpose() { return Err(r); }
                    continue;
                }
                item = tokio::time::timeout(stall, stream.next()) => match item {
                    Ok(Some(Ok(bytes))) => Some(bytes),
                    Ok(Some(Err(e))) => return Err(RangeFailure::Retry { msg: format!("分块传输中断: {e}"), rate_limited: false, retry_after: None }),
                    Ok(None) => None,
                    Err(_) => return Err(RangeFailure::Retry { msg: format!("分块停滞超过 {} 秒，主动断开重连", stall.as_secs()), rate_limited: false, retry_after: None }),
                }
            };
            match next {
                Some(bytes) => {
                    if bytes.is_empty() { continue; }
                    let remain = (target_len - *committed) as usize;
                    let slice = &bytes[..bytes.len().min(remain)];
                    file.write_all(slice)
                        .await
                        .map_err(|e| RangeFailure::Fatal(format!("写入文件失败: {e}")))?;
                    *committed += slice.len() as u64;
                    downloaded.fetch_add(slice.len() as u64, Ordering::Relaxed);
                }
                None => {
                    if *committed >= target_len { break; }
                    return Err(RangeFailure::Retry {
                        msg: format!("分块提前结束：已收 {} / {} 字节", *committed, target_len),
                        rate_limited: false,
                        retry_after: None,
                    });
                }
            }
        }
        Ok(())
    }
    .await;

    let _ = file.flush().await;
    result
}

pub async fn download_with(
    client: &Client,
    url: &str,
    out: &str,
    report: ProgressFn,
    control: &DownloadControl,
    options: DownloadOptions,
) -> Result<Downloaded, DownloadError> {
    let source_key = if options.source_key.trim().is_empty() {
        url.to_string()
    } else {
        options.source_key.clone()
    };
    let p = probe(client, url).await.map_err(DownloadError::Other)?;
    if let RunState::Stopped(r) = control.state() {
        return Err(DownloadError::Stopped(r));
    }
    let cfg = DlCfg::load();
    crate::logline!(
        "[download] 并发 {} / 最大分块 {} KB / 停滞 {}s / 重试 {} / 低速阈值 {} KB/s",
        cfg.workers,
        cfg.chunk_size / 1024,
        cfg.stall.as_secs(),
        cfg.retries,
        cfg.slow.min_bps / 1024,
    );
    // 移除上一轮可能残留的完成标记，避免传输中途被误判为已校验成品。
    let _ = std::fs::remove_file(format!("{out}.ts"));
    download_configured(
        client,
        url,
        &source_key,
        out,
        report,
        control,
        options.force_split,
        cfg,
        p,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn download_configured(
    client: &Client,
    url: &str,
    source_key: &str,
    out: &str,
    report: ProgressFn,
    control: &DownloadControl,
    force_split: bool,
    cfg: DlCfg,
    p: Probe,
) -> Result<Downloaded, DownloadError> {
    let total_hint = p.total.unwrap_or(0);
    let downloaded = Arc::new(AtomicU64::new(0));
    let shared_speed = Arc::new(AtomicU64::new(0));
    let shared_for_caller = control.speed();
    let sampler = spawn_rate_sampler(
        Arc::clone(&downloaded),
        cfg.slow,
        control.tx(),
        control.rx(),
        Arc::clone(&shared_speed),
    );

    let result = if p.ranges && total_hint > 0 {
        segmented_inner(
            client,
            url,
            source_key,
            out,
            report,
            control,
            cfg,
            &p.validators,
            total_hint,
            force_split,
            &downloaded,
            &shared_speed,
        )
        .await
    } else {
        single_stream_inner(
            client,
            url,
            out,
            &report,
            control,
            cfg.stall,
            cfg.retries,
            total_hint,
            &p.validators,
            &downloaded,
            &shared_speed,
        )
        .await
    };
    sampler.abort();
    let _ = sampler.await;
    shared_for_caller.store(0, Ordering::Relaxed);
    result
}

fn backoff_delay(
    attempt: u32,
    idx: usize,
    rate_limited: bool,
    retry_after: Option<Duration>,
) -> Duration {
    if let Some(ra) = retry_after {
        return ra.min(Duration::from_secs(60)) + Duration::from_millis((idx * 97 % 400) as u64);
    }
    let base_ms: u64 = if rate_limited { 2000 } else { 450 };
    let shift = attempt.min(5);
    let exp = base_ms
        .saturating_mul(1u64 << shift)
        .min(if rate_limited { 20_000 } else { 10_000 });
    Duration::from_millis(exp + ((idx * 131 + attempt as usize * 53) % 350) as u64)
}

async fn sleep_with_control(
    duration: Duration,
    control_rx: &mut watch::Receiver<RunState>,
    abort_rx: &mut watch::Receiver<bool>,
) -> Result<bool, DownloadError> {
    let start = Instant::now();
    loop {
        if *abort_rx.borrow() {
            return Ok(false);
        }
        let state_now = { control_rx.borrow_and_update().clone() };
        match state_now {
            RunState::Stopped(r) => return Err(DownloadError::Stopped(r)),
            RunState::Paused => {
                if !wait_running_or_abort(control_rx, abort_rx).await? {
                    return Ok(false);
                }
            }
            RunState::Running => {}
        }
        let remain = duration.saturating_sub(start.elapsed());
        if remain.is_zero() {
            return Ok(true);
        }
        tokio::select! {
            biased;
            changed = abort_rx.changed() => {
                if changed.is_err() || *abort_rx.borrow() { return Ok(false); }
            }
            changed = control_rx.changed() => {
                if changed.is_err() {
                    return Err(DownloadError::Stopped(StopReason::UserCancel("下载控制通道已关闭".to_string())));
                }
            }
            _ = tokio::time::sleep(remain.min(Duration::from_millis(250))) => {}
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn segmented_inner(
    client: &Client,
    url: &str,
    source_key: &str,
    out: &str,
    report: ProgressFn,
    control: &DownloadControl,
    cfg: DlCfg,
    validators: &Validators,
    total: u64,
    force_split: bool,
    downloaded: &Arc<AtomicU64>,
    shared_speed: &Arc<AtomicU64>,
) -> Result<Downloaded, DownloadError> {
    let max_workers = if !force_split && total <= SINGLE_STREAM_MAX {
        1
    } else {
        cfg.workers.clamp(1, MAX_UCI_WORKERS)
    };
    let chunk_size = choose_chunk_size(total, cfg.chunk_size, max_workers, force_split);
    let all_chunks = Arc::new(build_chunks(total, chunk_size));
    if all_chunks.is_empty() {
        return Err(DownloadError::Other("空文件不能进入分段下载".into()));
    }
    let initial_limit = max_workers.min(all_chunks.len()).max(1);

    let prev = load_parts(
        out,
        source_key,
        url,
        validators,
        total,
        chunk_size,
        &all_chunks,
    );
    if prev.is_none() {
        drop_parts(out);
    }
    let resumed_chunks = prev
        .as_ref()
        .map(|p| p.done.len() + p.partial.len())
        .unwrap_or(0);
    let mut initial_parts = prev.unwrap_or_else(|| Parts {
        source_key: source_key.to_string(),
        url: url.to_string(),
        etag: validators.etag.clone(),
        last_modified: validators.last_modified.clone(),
        total,
        chunk: chunk_size,
        done: Vec::new(),
        partial: BTreeMap::new(),
    });
    let done_set: BTreeSet<usize> = initial_parts.done.iter().copied().collect();
    let mut already_done: u64 = 0;
    for (idx, c) in all_chunks.iter().enumerate() {
        if done_set.contains(&idx) {
            already_done += c.len();
        } else if let Some(n) = initial_parts.partial.get(&idx) {
            already_done += (*n).min(c.len());
        }
    }
    initial_parts.source_key = source_key.to_string();
    initial_parts.url = url.to_string();
    downloaded.store(already_done, Ordering::Relaxed);
    let parts_state = Arc::new(Mutex::new(initial_parts));
    let save_lock = Arc::new(AsyncMutex::new(()));
    persist_parts(out, &parts_state, &save_lock).await;

    // 只在预分配后写已完成/块内偏移区域；不截断已有续传文件。
    std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(out)
        .map_err(|e| DownloadError::Other(format!("无法创建文件 {out}: {e}")))?
        .set_len(total)
        .map_err(|e| DownloadError::Other(format!("预分配失败: {e}")))?;

    let queue = {
        let p = parts_state.lock().unwrap_or_else(|e| e.into_inner());
        let done: BTreeSet<usize> = p.done.iter().copied().collect();
        Arc::new(Mutex::new(
            all_chunks
                .iter()
                .filter(|c| !done.contains(&c.idx))
                .map(|c| c.idx)
                .collect::<VecDeque<usize>>(),
        ))
    };
    let states = Arc::new(Mutex::new(
        all_chunks
            .iter()
            .map(|c| if done_set.contains(&c.idx) { 2u8 } else { 0u8 })
            .collect::<Vec<u8>>(),
    ));
    let governor = Arc::new(WorkerGovernor::new(initial_limit));
    let (abort_tx, _) = watch::channel(false);
    let done_report = Arc::new(AtomicBool::new(false));

    let report_for_ticker = report.clone();
    let ticker_control_rx = control.rx();
    let done_ticker = Arc::clone(&done_report);
    let speed_ticker = Arc::clone(shared_speed);
    let ticker_states = Arc::clone(&states);
    let ticker_governor = Arc::clone(&governor);
    let ticker_downloaded = Arc::clone(downloaded);
    let ticker = tokio::spawn(async move {
        let mut interval = tokio::time::interval(PROGRESS_INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            if done_ticker.load(Ordering::Relaxed) {
                break;
            }
            if matches!(ticker_control_rx.borrow().clone(), RunState::Paused) {
                continue;
            }
            report_for_ticker(snapshot_progress(
                &ticker_states,
                ticker_downloaded.load(Ordering::Relaxed),
                total,
                initial_limit,
                ticker_governor.limit(),
                chunk_size,
                speed_ticker.load(Ordering::Relaxed),
            ));
        }
    });

    if let Some(first_err) = run_workers(
        client,
        url,
        out,
        &all_chunks,
        validators,
        cfg.stall,
        cfg.retries,
        initial_limit,
        &queue,
        &states,
        &governor,
        &parts_state,
        &save_lock,
        &abort_tx,
        control,
        total,
        downloaded,
    )
    .await
    {
        done_report.store(true, Ordering::Relaxed);
        let _ = ticker.await;
        let _ = abort_tx.send(true);
        for s in states.lock().unwrap_or_else(|e| e.into_inner()).iter_mut() {
            if *s != 2 {
                *s = 0;
            }
        }
        shared_speed.store(0, Ordering::Relaxed);
        report(snapshot_progress(
            &states,
            downloaded.load(Ordering::Relaxed),
            total,
            initial_limit,
            governor.limit(),
            chunk_size,
            0,
        ));
        return Err(first_err);
    }

    done_report.store(true, Ordering::Relaxed);
    let _ = ticker.await;
    drop_parts(out);
    report(Progress {
        done: total,
        total,
        workers: initial_limit,
        segments: governor.limit(),
        chunk_size,
        chunks_total: all_chunks.len(),
        chunks_done: all_chunks.len(),
        chunks_running: 0,
        speed_bps: shared_speed.load(Ordering::Relaxed),
        states: vec![2; all_chunks.len()],
    });
    Ok(Downloaded {
        total,
        etag: validators.etag.clone(),
        resumed_chunks,
        segments: initial_limit,
        chunk_size,
        chunks_total: all_chunks.len(),
        workers: initial_limit,
    })
}

#[allow(clippy::too_many_arguments)]
async fn run_workers(
    client: &Client,
    url: &str,
    out: &str,
    all_chunks: &Arc<Vec<Chunk>>,
    validators: &Validators,
    stall: Duration,
    max_retries: u32,
    worker_count: usize,
    queue: &Arc<Mutex<VecDeque<usize>>>,
    states: &Arc<Mutex<Vec<u8>>>,
    governor: &Arc<WorkerGovernor>,
    parts_state: &Arc<Mutex<Parts>>,
    save_lock: &Arc<AsyncMutex<()>>,
    abort_tx: &watch::Sender<bool>,
    control: &DownloadControl,
    total: u64,
    downloaded: &Arc<AtomicU64>,
) -> Option<DownloadError> {
    let mut set = JoinSet::new();
    for worker_id in 0..worker_count {
        set.spawn(worker_loop(
            worker_id,
            client.clone(),
            url.to_string(),
            out.to_string(),
            Arc::clone(all_chunks),
            validators.clone(),
            stall,
            max_retries,
            Arc::clone(queue),
            Arc::clone(states),
            Arc::clone(governor),
            Arc::clone(parts_state),
            Arc::clone(save_lock),
            abort_tx.subscribe(),
            control.rx(),
            total,
            Arc::clone(downloaded),
        ));
    }

    let mut first_err: Option<DownloadError> = None;
    while let Some(joined) = set.join_next().await {
        match joined {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                if first_err.is_none() {
                    first_err = Some(e);
                    let _ = abort_tx.send(true);
                }
            }
            Err(join_err) => {
                if first_err.is_none() {
                    first_err = Some(DownloadError::Other(format!(
                        "下载 worker 异常退出: {join_err}"
                    )));
                    let _ = abort_tx.send(true);
                }
            }
        }
    }
    if let Some(err) = &first_err {
        for s in states.lock().unwrap_or_else(|e| e.into_inner()).iter_mut() {
            if *s != 2 {
                *s = 0;
            }
        }
        persist_parts(out, parts_state, save_lock).await;
        let _ = err;
    }
    first_err
}

#[allow(clippy::too_many_arguments)]
async fn worker_loop(
    worker_id: usize,
    client: Client,
    url: String,
    out: String,
    chunks: Arc<Vec<Chunk>>,
    validators: Validators,
    stall: Duration,
    max_retries: u32,
    queue: Arc<Mutex<VecDeque<usize>>>,
    states: Arc<Mutex<Vec<u8>>>,
    governor: Arc<WorkerGovernor>,
    parts_state: Arc<Mutex<Parts>>,
    save_lock: Arc<AsyncMutex<()>>,
    mut abort_rx: watch::Receiver<bool>,
    mut control_rx: watch::Receiver<RunState>,
    total: u64,
    downloaded: Arc<AtomicU64>,
) -> Result<(), DownloadError> {
    loop {
        if !wait_running_or_abort(&mut control_rx, &mut abort_rx).await? {
            return Ok(());
        }
        // 超过当前限速额度的 worker 保持空闲（不退出），额度恢复后可重新加入。
        if worker_id >= governor.limit() {
            if !sleep_with_control(Duration::from_millis(350), &mut control_rx, &mut abort_rx)
                .await?
            {
                return Ok(());
            }
            continue;
        }
        let next = queue.lock().unwrap_or_else(|e| e.into_inner()).pop_front();
        let Some(idx) = next else { return Ok(()) };
        set_chunk_state(&states, idx, 1);
        let c = &chunks[idx];
        let bounds = RangeBounds {
            start: c.start,
            end: c.end,
            total,
        };
        let mut offset = {
            let p = parts_state.lock().unwrap_or_else(|e| e.into_inner());
            p.partial.get(&idx).copied().unwrap_or(0).min(c.len())
        };
        let mut net_fails = 0u32;
        let mut rate_fails = 0u32;

        loop {
            if *abort_rx.borrow() {
                record_partial(&parts_state, idx, offset, c.len());
                return Ok(());
            }
            match fetch_range(
                &client,
                &out,
                &url,
                bounds,
                &validators,
                &mut offset,
                stall,
                &downloaded,
                &mut control_rx,
                &mut abort_rx,
            )
            .await
            {
                Ok(()) => {
                    {
                        let mut p = parts_state.lock().unwrap_or_else(|e| e.into_inner());
                        if !p.done.contains(&idx) {
                            p.done.push(idx);
                        }
                        p.partial.remove(&idx);
                    }
                    set_chunk_state(&states, idx, 2);
                    governor.on_success();
                    persist_parts(&out, &parts_state, &save_lock).await;
                    break;
                }
                Err(RangeFailure::Paused) => {
                    record_partial(&parts_state, idx, offset, c.len());
                    set_chunk_state(&states, idx, 0);
                    persist_parts(&out, &parts_state, &save_lock).await;
                    if !wait_running_or_abort(&mut control_rx, &mut abort_rx).await? {
                        return Ok(());
                    }
                    if !*abort_rx.borrow() {
                        set_chunk_state(&states, idx, 1);
                    }
                    continue;
                }
                Err(RangeFailure::Aborted) => {
                    record_partial(&parts_state, idx, offset, c.len());
                    return Ok(());
                }
                Err(e @ RangeFailure::Stopped(_)) => {
                    record_partial(&parts_state, idx, offset, c.len());
                    set_chunk_state(&states, idx, 0);
                    persist_parts(&out, &parts_state, &save_lock).await;
                    return Err(e.stopped());
                }
                Err(RangeFailure::Fatal(msg)) => {
                    record_partial(&parts_state, idx, offset, c.len());
                    persist_parts(&out, &parts_state, &save_lock).await;
                    return Err(DownloadError::Other(msg));
                }
                Err(RangeFailure::Retry {
                    msg,
                    rate_limited,
                    retry_after,
                }) => {
                    record_partial(&parts_state, idx, offset, c.len());
                    let current_fail = if rate_limited {
                        rate_fails += 1;
                        governor.on_rejection(true);
                        rate_fails
                    } else {
                        net_fails += 1;
                        if net_fails == 2 {
                            governor.on_rejection(false);
                        }
                        net_fails
                    };
                    persist_parts(&out, &parts_state, &save_lock).await;
                    let limit = if rate_limited {
                        max_retries.max(5).min(10)
                    } else {
                        max_retries
                    };
                    if current_fail > limit {
                        set_chunk_state(&states, idx, 0);
                        return Err(DownloadError::Other(format!(
                            "分块 {} 重试耗尽: {msg}",
                            idx + 1
                        )));
                    }
                    let delay = backoff_delay(current_fail, idx, rate_limited, retry_after);
                    if !sleep_with_control(delay, &mut control_rx, &mut abort_rx).await? {
                        record_partial(&parts_state, idx, offset, c.len());
                        return Ok(());
                    }
                    if matches!(control_rx.borrow().clone(), RunState::Running) {
                        set_chunk_state(&states, idx, 1);
                    }
                }
            }
        }
    }
}

fn set_chunk_state(states: &Arc<Mutex<Vec<u8>>>, idx: usize, state: u8) {
    if let Some(s) = states
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_mut(idx)
    {
        *s = state;
    }
}

fn record_partial(parts_state: &Arc<Mutex<Parts>>, idx: usize, offset: u64, chunk_len: u64) {
    let mut p = parts_state.lock().unwrap_or_else(|e| e.into_inner());
    if !p.done.contains(&idx) {
        if offset > 0 && offset < chunk_len {
            p.partial.insert(idx, offset);
        } else if offset == 0 {
            p.partial.remove(&idx);
        }
    }
}

// ---- 不支持 Range / 未知长度的单流兜底 ----

#[allow(clippy::too_many_arguments)]
async fn single_stream_inner(
    client: &Client,
    url: &str,
    out: &str,
    report: &ProgressFn,
    control: &DownloadControl,
    stall: Duration,
    max_retries: u32,
    total_hint: u64,
    validators: &Validators,
    downloaded: &Arc<AtomicU64>,
    shared_speed: &Arc<AtomicU64>,
) -> Result<Downloaded, DownloadError> {
    let mut last_error = "单流下载失败".to_string();
    for attempt in 0..=max_retries {
        wait_running(&mut control.rx()).await?;
        if attempt > 0 {
            tokio::time::sleep(backoff_delay(attempt, 0, false, None)).await;
        }
        downloaded.store(0, Ordering::Relaxed);
        let total_seen = Arc::new(AtomicU64::new(total_hint));
        let stop_ticker = Arc::new(AtomicBool::new(false));
        let report_t = report.clone();
        let down_t = Arc::clone(downloaded);
        let total_t = Arc::clone(&total_seen);
        let stop_t = Arc::clone(&stop_ticker);
        let speed_t = Arc::clone(shared_speed);
        let ticker = tokio::spawn(async move {
            let mut interval = tokio::time::interval(PROGRESS_INTERVAL);
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                interval.tick().await;
                if stop_t.load(Ordering::Relaxed) {
                    break;
                }
                report_t(Progress {
                    done: down_t.load(Ordering::Relaxed),
                    total: total_t.load(Ordering::Relaxed),
                    workers: 1,
                    segments: 1,
                    chunk_size: 0,
                    chunks_total: 0,
                    chunks_done: 0,
                    chunks_running: 0,
                    speed_bps: speed_t.load(Ordering::Relaxed),
                    states: Vec::new(),
                });
            }
        });

        let res = single_stream_attempt(
            client,
            url,
            out,
            stall,
            validators,
            total_hint,
            downloaded,
            &total_seen,
            control,
        )
        .await;
        stop_ticker.store(true, Ordering::Relaxed);
        let _ = ticker.await;
        match res {
            Ok(written) => {
                drop_parts(out);
                let total = total_hint.max(written);
                report(Progress {
                    done: total,
                    total,
                    workers: 1,
                    segments: 1,
                    chunk_size: 0,
                    chunks_total: 0,
                    chunks_done: 0,
                    chunks_running: 0,
                    speed_bps: shared_speed.load(Ordering::Relaxed),
                    states: Vec::new(),
                });
                return Ok(Downloaded {
                    total,
                    etag: validators.etag.clone(),
                    resumed_chunks: 0,
                    segments: 1,
                    chunk_size: 0,
                    chunks_total: 0,
                    workers: 1,
                });
            }
            Err(RangeFailure::Stopped(r)) => {
                drop_parts(out);
                return Err(DownloadError::Stopped(r));
            }
            Err(RangeFailure::Paused) => {
                // 无 Range 服务端不支持前缀续传；立即断开并在恢复后重写。
                let _ = std::fs::remove_file(out);
                drop_parts(out);
                wait_running(&mut control.rx()).await?;
                continue;
            }
            Err(RangeFailure::Aborted) | Err(RangeFailure::Fatal(_)) => {
                let msg = match res {
                    Err(RangeFailure::Fatal(m)) => m,
                    _ => "单流下载被中止".into(),
                };
                last_error = msg;
                break;
            }
            Err(RangeFailure::Retry { msg, .. }) => {
                last_error = msg;
                // 无 Range 时半成品不可追加，下轮重试前清掉。
                let _ = std::fs::remove_file(out);
                drop_parts(out);
            }
        }
    }
    let _ = last_error.clone();
    Err(DownloadError::Other(last_error))
}

#[allow(clippy::too_many_arguments)]
async fn single_stream_attempt(
    client: &Client,
    url: &str,
    out: &str,
    stall: Duration,
    _validators: &Validators,
    total_hint: u64,
    downloaded: &Arc<AtomicU64>,
    total_seen: &Arc<AtomicU64>,
    control: &DownloadControl,
) -> Result<u64, RangeFailure> {
    let mut control_rx = control.rx();
    let req = client
        .get(url)
        .header("Accept", "application/octet-stream")
        .header("Accept-Encoding", "identity")
        .timeout(CONNECT_TIMEOUT);
    let resp = req.send().await.map_err(|e| RangeFailure::Retry {
        msg: format!("建立连接失败: {e}"),
        rate_limited: false,
        retry_after: None,
    })?;
    if !resp.status().is_success() {
        return Err(RangeFailure::Retry {
            msg: format!("单流 HTTP {}", resp.status().as_u16()),
            rate_limited: resp.status().as_u16() == 429,
            retry_after: None,
        });
    }
    let expected = resp
        .content_length()
        .or_else(|| (total_hint > 0).then_some(total_hint))
        .unwrap_or(0);
    if expected > 0 {
        total_seen.store(expected, Ordering::Relaxed);
    }
    let mut file = tokio::fs::File::create(out)
        .await
        .map_err(|e| RangeFailure::Fatal(format!("创建文件失败: {e}")))?;
    let mut stream = resp.bytes_stream();
    let mut written = 0u64;
    loop {
        tokio::select! {
            biased;
            changed = control_rx.changed() => {
                if changed.is_err() {
                    return Err(RangeFailure::Stopped(StopReason::UserCancel("下载控制通道已关闭".to_string())));
                }
                if let Err(r) = interrupt_download_control(&mut control_rx).transpose() { return Err(r); }
            }
            item = tokio::time::timeout(stall, stream.next()) => match item {
                Ok(Some(Ok(bytes))) => {
                    if bytes.is_empty() { continue; }
                    file.write_all(&bytes).await.map_err(|e| RangeFailure::Fatal(format!("写入文件失败: {e}")))?;
                    written += bytes.len() as u64;
                    downloaded.store(written, Ordering::Relaxed);
                    if expected > 0 && written >= expected {
                        // 不多读额外字节，超出部分留给下方长度一致性检查拒绝。
                        break;
                    }
                }
                Ok(Some(Err(e))) => return Err(RangeFailure::Retry { msg: format!("单流中断: {e}"), rate_limited: false, retry_after: None }),
                Ok(None) => break,
                Err(_) => return Err(RangeFailure::Retry { msg: format!("单流停滞超过 {} 秒", stall.as_secs()), rate_limited: false, retry_after: None }),
            }
        }
    }
    file.flush()
        .await
        .map_err(|e| RangeFailure::Fatal(format!("刷新文件失败: {e}")))?;
    if expected > 0 && written != expected {
        return Err(RangeFailure::Retry {
            msg: format!("文件长度不符：期望 {expected}，实际 {written}"),
            rate_limited: false,
            retry_after: None,
        });
    }
    Ok(written)
}

pub fn short_url(url: &str) -> String {
    let s = url
        .trim_start_matches("https://")
        .trim_start_matches("http://");
    if s.len() <= 64 {
        s.to_string()
    } else {
        format!("{}…", &s[..61])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    use tokio::net::{TcpListener, TcpStream};

    struct MockState {
        payload: Vec<u8>,
        etag: String,
        range_log: Mutex<Vec<String>>,
        drop_first_chunk: AtomicBool,
        dropped_done: AtomicBool,
        expected_resume_from: AtomicUsize,
        open_streams: AtomicUsize,
        throttle_ms: AtomicU64,
        wrong_content_range: AtomicBool,
        no_ranges: AtomicBool,
        seen_if_range: Mutex<Vec<String>>,
    }

    fn sample_payload(mb: usize) -> Vec<u8> {
        (0..(mb * 1024 * 1024 + 321))
            .map(|i| ((i * 31 + i / 997) % 251) as u8)
            .collect()
    }

    async fn spawn_mock(payload: Vec<u8>) -> (String, Arc<MockState>, tokio::task::JoinHandle<()>) {
        let state = Arc::new(MockState {
            payload,
            etag: "\"strong-fw-v1\"".to_string(),
            range_log: Mutex::new(Vec::new()),
            drop_first_chunk: AtomicBool::new(false),
            dropped_done: AtomicBool::new(false),
            expected_resume_from: AtomicUsize::new(usize::MAX),
            open_streams: AtomicUsize::new(0),
            throttle_ms: AtomicU64::new(0),
            wrong_content_range: AtomicBool::new(false),
            no_ranges: AtomicBool::new(false),
            seen_if_range: Mutex::new(Vec::new()),
        });
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = tokio::spawn({
            let state = Arc::clone(&state);
            async move {
                loop {
                    let Ok((sock, _)) = listener.accept().await else {
                        break;
                    };
                    let st = Arc::clone(&state);
                    tokio::spawn(async move {
                        let _ = serve_conn(sock, st).await;
                    });
                }
            }
        });
        (format!("http://{addr}/asset.bin"), state, handle)
    }

    async fn serve_conn(mut sock: TcpStream, st: Arc<MockState>) -> std::io::Result<()> {
        let mut reader = BufReader::new(&mut sock);
        let mut headers = String::new();
        loop {
            let mut line = String::new();
            if reader.read_line(&mut line).await? == 0 {
                return Ok(());
            }
            headers.push_str(&line);
            if line == "\r\n" || line == "\n" {
                break;
            }
        }
        let mut range = (0usize, st.payload.len() - 1);
        let mut has_range = false;
        let mut if_range = String::new();
        for line in headers.lines() {
            let lower = line.to_ascii_lowercase();
            if let Some(rest) = lower.strip_prefix("range:") {
                if let Some((s, e)) = rest
                    .trim()
                    .strip_prefix("bytes=")
                    .unwrap_or("")
                    .split_once('-')
                {
                    if let (Ok(s), Ok(e)) = (s.parse::<usize>(), e.parse::<usize>()) {
                        range = (s, e.min(st.payload.len() - 1));
                        has_range = true;
                    }
                }
            }
            if lower.starts_with("if-range:") {
                if_range = line[9..].trim().to_string();
            }
        }
        st.range_log
            .lock()
            .unwrap()
            .push(format!("{}-{}", range.0, range.1));
        if !if_range.is_empty() {
            st.seen_if_range.lock().unwrap().push(if_range);
        }

        let wrong = st.wrong_content_range.load(Ordering::Relaxed) && range.0 > 0;
        let no_ranges = st.no_ranges.load(Ordering::Relaxed);
        let (status, body_start, body_end, content_range) = if wrong {
            (
                206,
                10usize,
                100usize,
                format!("bytes 10-100/{}", st.payload.len()),
            )
        } else if no_ranges {
            (200, 0, st.payload.len(), String::new())
        } else if has_range {
            (
                206,
                range.0,
                range.1 + 1,
                format!("bytes {}-{}/{}", range.0, range.1, st.payload.len()),
            )
        } else {
            (200, 0, st.payload.len(), String::new())
        };
        let body_len = body_end - body_start;
        let cr_header = if status == 206 {
            format!("Content-Range: {content_range}\r\n")
        } else {
            String::new()
        };
        let reason = if status == 206 {
            "Partial Content"
        } else {
            "OK"
        };
        let resp_head = format!(
            "HTTP/1.1 {status} {reason}\r\nContent-Length: {body_len}\r\n{cr_header}ETag: {}\r\nAccept-Ranges: bytes\r\nConnection: close\r\n\r\n",
            st.etag
        );
        sock.write_all(resp_head.as_bytes()).await?;

        st.open_streams.fetch_add(1, Ordering::Relaxed);
        let stream_res: std::io::Result<()> = async {
            let throttle = st.throttle_ms.load(Ordering::Relaxed);
            if st.drop_first_chunk.load(Ordering::Relaxed)
                && !st.dropped_done.swap(true, Ordering::Relaxed)
                && range.0 < 600_000
            {
                let n = (body_len / 3).max(1024).min(body_len - 1);
                st.expected_resume_from
                    .store(body_start + n, Ordering::Relaxed);
                sock.write_all(&st.payload[body_start..body_start + n])
                    .await?;
            } else if throttle > 0 {
                let mut pos = body_start;
                while pos < body_end {
                    let n = (body_end - pos).min(16 * 1024);
                    sock.write_all(&st.payload[pos..pos + n]).await?;
                    sock.flush().await?;
                    pos += n;
                    tokio::time::sleep(Duration::from_millis(throttle)).await;
                }
            } else {
                sock.write_all(&st.payload[body_start..body_end]).await?;
            }
            Ok(())
        }
        .await;
        st.open_streams.fetch_sub(1, Ordering::Relaxed);
        stream_res
    }

    fn test_client() -> Client {
        Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .unwrap()
    }

    fn tmp_out(name: &str) -> String {
        std::env::temp_dir()
            .join(format!(
                "ou-dl-test-{name}-{}-{}",
                std::process::id(),
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ))
            .to_string_lossy()
            .to_string()
    }

    fn cleanup_out(out: &str) {
        let _ = std::fs::remove_file(out);
        drop_parts(out);
    }

    fn test_control() -> (watch::Sender<RunState>, Arc<DownloadControl>) {
        let (tx, rx) = watch::channel(RunState::Running);
        let control = DownloadControl::for_test(tx.clone(), rx);
        (tx, Arc::new(control))
    }

    fn test_cfg() -> DlCfg {
        DlCfg {
            workers: 4,
            chunk_size: 512 * 1024,
            stall: Duration::from_secs(2),
            retries: 4,
            slow: SlowPolicy::new(0, 15, 0),
        }
    }

    fn noop_report() -> (ProgressFn, Arc<Mutex<Vec<Progress>>>) {
        let items = Arc::new(Mutex::new(Vec::new()));
        let copy = Arc::clone(&items);
        (Arc::new(move |p| copy.lock().unwrap().push(p)), items)
    }

    #[test]
    fn strong_etag_and_content_range_parsing() {
        assert_eq!(strong_etag("  \"abc\" "), Some("\"abc\"".to_string()));
        assert_eq!(strong_etag("W/\"abc\""), None);
        assert_eq!(strong_etag("abc"), None);
        assert_eq!(
            parse_content_range("bytes 10-99/1000"),
            Some((10, 99, 1000))
        );
        assert_eq!(parse_content_range("bytes 100-10/1000"), None);
        assert_eq!(parse_content_range("items 0-1/2"), None);
    }

    #[test]
    fn adaptive_chunk_size_balances_tail_and_caps_grid() {
        assert_eq!(
            choose_chunk_size(150 * 1024 * 1024, 4 * 1024 * 1024, 6, false),
            4 * 1024 * 1024
        );
        assert_eq!(
            choose_chunk_size(10 * 1024 * 1024, 4 * 1024 * 1024, 4, false),
            640 * 1024
        );
        assert!(
            choose_chunk_size(1024 * 1024 * 1024, 64 * 1024 * 1024, 16, true) >= 4 * 1024 * 1024
        );
    }

    #[test]
    fn governor_backs_off_and_recovers_gradually() {
        let g = WorkerGovernor::new(6);
        assert_eq!(g.limit(), 6);
        g.on_rejection(true);
        assert_eq!(g.limit(), 3);
        g.on_rejection(true);
        assert_eq!(g.limit(), 1);
        for _ in 0..8 {
            g.on_success();
        }
        assert_eq!(g.limit(), 3);
    }

    #[test]
    fn smooth_rate_decays_on_idle_instead_of_latching_peak() {
        let mut s = SmoothRate::default();
        assert_eq!(s.observe(1_000_000), 1_000_000);
        assert!(s.observe(0) < 1_000_000);
        for _ in 0..12 {
            s.observe(0);
        }
        assert_eq!(s.observe(0), 0);
    }

    #[test]
    fn sidecar_handles_missing_etag_and_cross_route_validators() {
        let out = tmp_out("parts-meta");
        let total = 2 * 1024 * 1024;
        let chunks = build_chunks(total, 1024 * 1024);
        std::fs::write(&out, vec![0u8; total as usize]).unwrap();
        let base = Parts {
            source_key: "https://github.example/release.bin".into(),
            url: "https://mirror1.example/release.bin".into(),
            etag: None,
            last_modified: None,
            total,
            chunk: 1024 * 1024,
            done: vec![0],
            partial: BTreeMap::from([(1usize, 4096u64)]),
        };
        std::fs::write(parts_path(&out), parts_to_json(&base)).unwrap();
        let none_val = Validators {
            etag: None,
            last_modified: None,
        };
        let same = load_parts(
            &out,
            &base.source_key,
            &base.url,
            &none_val,
            total,
            1024 * 1024,
            &chunks,
        );
        assert_eq!(
            same.unwrap().partial.get(&1).copied(),
            Some(4096),
            "无 ETag 同线路可续传"
        );
        assert!(
            load_parts(
                &out,
                &base.source_key,
                "https://mirror2.example/release.bin",
                &none_val,
                total,
                1024 * 1024,
                &chunks
            )
            .is_none(),
            "无校验器跨镜像拒绝混续"
        );

        let mut with_etag = base.clone();
        with_etag.etag = Some("\"v1\"".into());
        std::fs::write(parts_path(&out), parts_to_json(&with_etag)).unwrap();
        let v1 = Validators {
            etag: Some("\"v1\"".into()),
            last_modified: None,
        };
        let v2 = Validators {
            etag: Some("\"v2\"".into()),
            last_modified: None,
        };
        assert!(
            load_parts(
                &out,
                &base.source_key,
                "https://mirror2.example/release.bin",
                &v1,
                total,
                1024 * 1024,
                &chunks
            )
            .is_some(),
            "相同强 ETag 允许跨线路续传"
        );
        assert!(
            load_parts(
                &out,
                &base.source_key,
                "https://mirror2.example/release.bin",
                &v2,
                total,
                1024 * 1024,
                &chunks
            )
            .is_none(),
            "不同 ETag 拒绝混写"
        );

        let legacy = format!(
            "{{\"url\":\"{u}\",\"etag\":\"\",\"total\":{total},\"chunk\":1048576,\"done\":[0]}}",
            u = base.url
        );
        std::fs::write(parts_path(&out), legacy).unwrap();
        assert!(
            load_parts(
                &out,
                &base.source_key,
                &base.url,
                &none_val,
                total,
                1024 * 1024,
                &chunks
            )
            .is_some(),
            "兼容旧版 etag 空字符串"
        );
        cleanup_out(&out);
    }

    #[tokio::test]
    async fn dropped_connection_resumes_inside_chunk_without_overcount() {
        let payload = sample_payload(3);
        let (url, state, server) = spawn_mock(payload.clone()).await;
        state.drop_first_chunk.store(true, Ordering::Relaxed);
        let out = tmp_out("resume-offset");
        let (tx, control) = test_control();
        let (report, seen) = noop_report();
        let probe_info = probe(&test_client(), &url).await.unwrap();
        let res = download_configured(
            &test_client(),
            &url,
            &url,
            &out,
            report,
            &control,
            true,
            test_cfg(),
            probe_info,
        )
        .await;
        tx.send(RunState::Stopped(StopReason::UserCancel("test end".into())))
            .ok();
        server.abort();
        let d = res.expect("断流后应续传成功");
        assert_eq!(d.total, payload.len() as u64);
        assert_eq!(std::fs::read(&out).unwrap(), payload);
        let expected = state.expected_resume_from.load(Ordering::Relaxed);
        assert!(expected != usize::MAX, "断流注入确已触发");
        let prefix = format!("{expected}-");
        assert!(
            state
                .range_log
                .lock()
                .unwrap()
                .iter()
                .any(|r| r.starts_with(&prefix)),
            "重连应从已收偏移 {expected} 续传，日志: {:?}",
            state.range_log.lock().unwrap()
        );
        assert!(
            state
                .seen_if_range
                .lock()
                .unwrap()
                .iter()
                .all(|v| v == "\"strong-fw-v1\""),
            "块内续传携带强 ETag If-Range"
        );
        let progresses = seen.lock().unwrap();
        assert!(
            progresses.windows(2).all(|w| w[0].done <= w[1].done),
            "进度不倒退"
        );
        assert_eq!(
            progresses.last().map(|p| p.done),
            Some(payload.len() as u64)
        );
        assert!(!std::path::Path::new(&parts_path(&out)).exists());
        cleanup_out(&out);
    }

    #[tokio::test]
    async fn pause_drops_connections_and_resume_completes() {
        let payload = sample_payload(8);
        let (url, state, server) = spawn_mock(payload.clone()).await;
        state.throttle_ms.store(40, Ordering::Relaxed);
        let out = tmp_out("pause-resume");
        let (tx, control) = test_control();
        let (report, _seen) = noop_report();
        let client = test_client();
        let handle = tokio::spawn({
            let out = out.clone();
            let url = url.clone();
            let control = Arc::clone(&control);
            async move {
                let pi = probe(&client, &url).await.unwrap();
                let mut cfg = test_cfg();
                cfg.stall = Duration::from_secs(5);
                download_configured(&client, &url, &url, &out, report, &control, true, cfg, pi)
                    .await
            }
        });
        tokio::time::sleep(Duration::from_millis(350)).await;
        tx.send(RunState::Paused).unwrap();
        let mut closed = false;
        for _ in 0..30 {
            if state.open_streams.load(Ordering::Relaxed) == 0 {
                closed = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        assert!(closed, "暂停必须立即断开底层 HTTP 连接，而非挂起空闲响应");
        assert!(!handle.is_finished(), "暂停期间任务保持可恢复");
        assert!(
            std::path::Path::new(&parts_path(&out)).exists(),
            "暂停持久化 sidecar"
        );
        tx.send(RunState::Running).unwrap();
        let res = tokio::time::timeout(Duration::from_secs(25), handle)
            .await
            .expect("恢复后不应超时")
            .unwrap();
        server.abort();
        let done_meta = res.expect("恢复后下载完成");
        assert!(done_meta.etag.is_some(), "校验器元数据随完成结果返回");
        assert_eq!(std::fs::read(&out).unwrap(), payload);
        cleanup_out(&out);
    }

    #[tokio::test]
    async fn cancel_while_paused_stops_promptly_and_keeps_sidecar() {
        let payload = sample_payload(8);
        let (url, state, server) = spawn_mock(payload).await;
        state.throttle_ms.store(40, Ordering::Relaxed);
        let out = tmp_out("pause-then-cancel");
        let (tx, control) = test_control();
        let (report, _seen) = noop_report();
        let client = test_client();
        let handle = tokio::spawn({
            let out = out.clone();
            let url = url.clone();
            let control = Arc::clone(&control);
            async move {
                let pi = probe(&client, &url).await.unwrap();
                download_configured(
                    &client,
                    &url,
                    &url,
                    &out,
                    report,
                    &control,
                    true,
                    test_cfg(),
                    pi,
                )
                .await
            }
        });
        tokio::time::sleep(Duration::from_millis(300)).await;
        tx.send(RunState::Paused).unwrap();
        tokio::time::sleep(Duration::from_millis(350)).await;
        assert!(!handle.is_finished(), "暂停后任务应等待用户指令");
        tx.send(RunState::Stopped(StopReason::UserCancel(
            "暂停中停止".into(),
        )))
        .unwrap();
        let err = tokio::time::timeout(Duration::from_secs(5), handle)
            .await
            .expect("暂停中点击停止也必须立即退出")
            .unwrap()
            .unwrap_err();
        assert!(!err.is_route_failure());
        server.abort();
        assert!(
            std::path::Path::new(&parts_path(&out)).exists(),
            "暂停后停止仍保留断点 sidecar"
        );
        cleanup_out(&out);
    }

    #[tokio::test]
    async fn cancel_preserves_resumable_sidecar() {
        let payload = sample_payload(6);
        let (url, state, server) = spawn_mock(payload).await;
        state.throttle_ms.store(35, Ordering::Relaxed);
        let out = tmp_out("cancel-parts");
        let (tx, control) = test_control();
        let (report, _seen) = noop_report();
        let client = test_client();
        let handle = tokio::spawn({
            let out = out.clone();
            let url = url.clone();
            async move {
                let pi = probe(&client, &url).await.unwrap();
                download_configured(
                    &client,
                    &url,
                    &url,
                    &out,
                    report,
                    &control,
                    true,
                    test_cfg(),
                    pi,
                )
                .await
            }
        });
        tokio::time::sleep(Duration::from_millis(500)).await;
        tx.send(RunState::Stopped(StopReason::UserCancel("用户取消".into())))
            .unwrap();
        let err = tokio::time::timeout(Duration::from_secs(5), handle)
            .await
            .expect("取消应立即返回")
            .unwrap()
            .unwrap_err();
        assert!(!err.is_route_failure(), "用户取消不能触发其他镜像重试");
        server.abort();
        let text = std::fs::read_to_string(parts_path(&out)).expect("取消保留断点文件");
        let v = crate::json::parse(&text).unwrap();
        assert!(v.get("done").is_some());
        cleanup_out(&out);
    }

    #[tokio::test]
    async fn content_range_mismatch_and_non_range_fallback() {
        let payload = sample_payload(3);
        let (url, state, server) = spawn_mock(payload.clone()).await;
        state.wrong_content_range.store(true, Ordering::Relaxed);
        let out = tmp_out("bad-cr");
        let (_tx, control) = test_control();
        let (report, _s) = noop_report();
        let client = test_client();
        let pi = probe(&client, &url).await.unwrap();
        let err = download_configured(
            &client,
            &url,
            &url,
            &out,
            report,
            &control,
            true,
            test_cfg(),
            pi,
        )
        .await
        .unwrap_err();
        assert!(err.message().contains("Content-Range"), "{err}");
        server.abort();
        cleanup_out(&out);

        // 不支持 Range 的服务端自动回退单流并保留进度与长度核验。
        let (url2, state2, server2) = spawn_mock(payload.clone()).await;
        state2.no_ranges.store(true, Ordering::Relaxed);
        let out2 = tmp_out("single-fallback");
        let (_tx2, control2) = test_control();
        let (report2, _s2) = noop_report();
        let pi2 = probe(&client, &url2).await.unwrap();
        assert!(!pi2.ranges);
        let d = download_configured(
            &client,
            &url2,
            &url2,
            &out2,
            report2,
            &control2,
            false,
            test_cfg(),
            pi2,
        )
        .await
        .expect("单流兜底成功");
        assert_eq!(d.workers, 1);
        assert_eq!(std::fs::read(&out2).unwrap(), payload);
        server2.abort();
        cleanup_out(&out2);
    }
}
