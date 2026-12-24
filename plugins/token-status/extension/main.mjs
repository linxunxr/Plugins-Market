import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const COMMAND_ID = 'refresh';
const MAX_TEXT = 40;
const MAX_TOOLTIP = 200;
const DB_REFRESH_MIN_MS = 400;
const DB_RETRY_MS = 15_000;
// composer.status 胶囊正文可用宽度约 130px（max-w-40 减去内边距、图标与间距）。
// 界面字号调大时正文字号最大约 14px，按 14px 折算成 12px 下的宽度预算，避免被省略号截断。
const CAPSULE_TEXT_BUDGET_12PX = 111.4;

let runtime = null;

export function activate(ctx) {
  if (runtime) runtime.dispose();
  runtime = createRuntime(ctx);
  runtime.start();
}

export function deactivate() {
  if (!runtime) return;
  runtime.dispose();
  runtime = null;
}

function createRuntime(ctx) {
  // token-status、token-usage、token-activity 共用同一份扩展脚本，按插件 ID 区分显示哪部分指标
  const pluginId = String(ctx.extension?.id ?? '');
  const isUsage = pluginId.includes('token-usage');
  const isActivity = pluginId.includes('token-activity');
  const slotId = isUsage ? 'token-usage' : isActivity ? 'token-activity' : 'token-stats';
  const states = new Map();
  const timers = new Set();
  const stops = [];
  const seenWarnings = new Set();
  let disposed = false;
  let db = null;
  let sqlite = null;
  let lastDbAttemptAt = 0;
  let lastVisibleSessions = [];

  const logInfo = (message) => {
    try {
      ctx.log.info(message);
    } catch {
      // 扩展停用后 ctx 可能已失效
    }
  };
  const logWarn = (message) => {
    try {
      ctx.log.warn(message);
    } catch {
      // 扩展停用后 ctx 可能已失效
    }
  };
  const warnOnce = (key, message) => {
    if (seenWarnings.has(key)) return;
    seenWarnings.add(key);
    logWarn(message);
  };

  function schedule(fn, ms) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!disposed) fn();
    }, ms);
    timer.unref?.();
    timers.add(timer);
    return timer;
  }

  // ---------- 本地用量库（ZCode 把每次模型请求的 token 用量写入 db.sqlite 的 model_usage 表） ----------

  function resolveDbPath() {
    const bases = [];
    const envBase = process.env.ZCODE_DATA_BASE_DIR?.trim();
    if (envBase) bases.push(envBase);
    try {
      for (const name of ['setting.json', 'config.json']) {
        const file = join(homedir(), '.zcode', 'v2', name);
        if (!existsSync(file)) continue;
        const data = JSON.parse(readFileSync(file, 'utf8'));
        const dir = typeof data?.dataBaseDir === 'string' ? data.dataBaseDir.trim() : '';
        if (dir) bases.push(dir);
      }
    } catch {
      // 配置读不到时退回 home 目录
    }
    bases.push(homedir());
    const seen = new Set();
    for (const base of bases) {
      const key = base.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const candidate = join(base, '.zcode', 'cli', 'db', 'db.sqlite');
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  async function openDb() {
    if (db) return db;
    const now = Date.now();
    if (lastDbAttemptAt && now - lastDbAttemptAt < DB_RETRY_MS) return null;
    lastDbAttemptAt = now;
    try {
      if (!sqlite) sqlite = await import('node:sqlite');
      const path = resolveDbPath();
      if (!path) {
        warnOnce('db-missing', '[token-status] 未找到 ZCode 本地用量库 db.sqlite，暂以本次观测到的输出 tokens 兜底');
        return null;
      }
      let handle;
      try {
        handle = new sqlite.DatabaseSync(path, { readOnly: true });
      } catch {
        handle = new sqlite.DatabaseSync(path);
      }
      try {
        handle.exec('PRAGMA busy_timeout = 2000');
      } catch {
        // busy_timeout 设置失败不影响只读查询
      }
      db = handle;
      logInfo(`[token-status] 已连接 ZCode 本地用量库：${path}`);
      return db;
    } catch (error) {
      warnOnce('db-open', `[token-status] 打开 ZCode 本地用量库失败：${describe(error)}`);
      return null;
    }
  }

  const USAGE_SQL = `SELECT query_source, provider_id, model_id, status, id, turn_id, logical_request_id,
    input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens,
    computed_total_tokens, duration_ms, time_to_first_token_ms, started_at
    FROM model_usage WHERE session_id = ?`;
  const TOOL_TIME_SQL = `SELECT COALESCE(SUM(duration_ms), 0) AS duration_ms
    FROM tool_usage WHERE session_id = ?`;

  function aggregateUsage(rows, toolMs) {
    let requests = 0;
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    let total = 0;
    let modelMs = 0;
    let ttftSum = 0;
    let ttftCount = 0;
    let decodeMs = 0;
    let decodeTokens = 0;
    let latest = null;
    let latestStats = null;
    const turns = new Set();
    const steps = new Set();
    for (const row of rows ?? []) {
      if (!row || row.query_source !== 'main_turn') continue;
      if (typeof row.turn_id === 'string' && row.turn_id) turns.add(row.turn_id);
      const stepKey = row.logical_request_id || row.id;
      if (typeof stepKey === 'string' && stepKey) steps.add(stepKey);
      const inTok = num(row.input_tokens);
      const outTok = num(row.output_tokens);
      const cr = num(row.cache_read_input_tokens);
      const cw = num(row.cache_creation_input_tokens);
      const computed = num(row.computed_total_tokens);
      input += inTok;
      output += outTok;
      cacheRead += cr;
      cacheWrite += cw;
      total += computed > 0 ? computed : inTok + outTok;
      if (row.status !== 'running') requests += 1;
      const startedAt = num(row.started_at);
      if (!latest || startedAt >= num(latest.started_at)) latest = row;
      const ttft = nullableNum(row.time_to_first_token_ms);
      const duration = nullableNum(row.duration_ms);
      if (row.status === 'completed') {
        if (duration !== null && duration > 0) modelMs += duration;
        if (ttft !== null) {
          ttftSum += ttft;
          ttftCount += 1;
        }
        if (outTok > 0 && ttft !== null && duration !== null && duration > ttft) {
          decodeMs += duration - ttft;
          decodeTokens += outTok;
        }
      }
      if (
        row.status === 'completed' &&
        outTok > 0 &&
        ttft !== null &&
        duration !== null &&
        duration > ttft &&
        (!latestStats || startedAt >= num(latestStats.started_at))
      ) {
        latestStats = row;
      }
    }
    const result = {
      totals: {
        requests,
        turns: turns.size,
        steps: steps.size,
        input,
        output,
        cacheRead,
        cacheWrite,
        total: total > 0 ? total : input + output,
        modelMs,
        toolMs: num(toolMs),
        avgTtftMs: ttftCount > 0 ? ttftSum / ttftCount : null,
        avgTps: decodeMs > 0 ? decodeTokens / (decodeMs / 1000) : null,
      },
      lastTps: null,
      lastTtftMs: null,
      lastOutputTokens: null,
      model: null,
    };
    if (latestStats) {
      const ttft = nullableNum(latestStats.time_to_first_token_ms);
      const duration = nullableNum(latestStats.duration_ms);
      const outTok = num(latestStats.output_tokens);
      if (ttft !== null) result.lastTtftMs = ttft;
      if (outTok > 0) result.lastOutputTokens = outTok;
      if (outTok > 0 && ttft !== null && duration !== null && duration > ttft) {
        result.lastTps = outTok / ((duration - ttft) / 1000);
      }
    }
    if (latest) {
      result.model = {
        providerId: typeof latest.provider_id === 'string' ? latest.provider_id : '',
        modelId: typeof latest.model_id === 'string' ? latest.model_id : '',
      };
    }
    return result;
  }

  function queryToolDuration(conn, sessionId) {
    try {
      return num(conn.prepare(TOOL_TIME_SQL).get(sessionId)?.duration_ms);
    } catch {
      return 0;
    }
  }

  async function querySessionUsage(sessionId) {
    let conn = await openDb();
    if (!conn) return null;
    try {
      const rows = conn.prepare(USAGE_SQL).all(sessionId);
      return aggregateUsage(rows, queryToolDuration(conn, sessionId));
    } catch (error) {
      // 连接可能因数据库重建或锁冲突失效，丢弃后重连一次
      try {
        conn.close();
      } catch {
        // 忽略关闭失败
      }
      db = null;
      lastDbAttemptAt = 0;
      conn = await openDb();
      if (!conn) return null;
      try {
        const rows = conn.prepare(USAGE_SQL).all(sessionId);
        return aggregateUsage(rows, queryToolDuration(conn, sessionId));
      } catch (retryError) {
        warnOnce('db-query', `[token-status] 查询会话用量失败：${describe(retryError)}`);
        return null;
      }
    }
  }

  // ---------- 会话状态与状态栏渲染 ----------

  function getState(sessionId) {
    let state = states.get(sessionId);
    if (!state) {
      state = {
        sessionId,
        totals: null,
        turns: 0,
        steps: 0,
        modelMs: 0,
        toolMs: 0,
        avgTtftMs: null,
        avgTps: null,
        lastTps: null,
        lastTtftMs: null,
        lastOutputTokens: null,
        model: null,
        activeRequestId: null,
        phase: null,
        loadedAt: 0,
        loading: null,
        pendingForce: false,
        fallbackOutput: 0,
        lastValueKey: '',
      };
      states.set(sessionId, state);
    }
    return state;
  }

  function refreshSession(sessionId, options = {}) {
    if (disposed || !sessionId) return Promise.resolve();
    const state = getState(sessionId);
    const { force = false } = options;
    const now = Date.now();
    if (!force && state.loadedAt && now - state.loadedAt < DB_REFRESH_MIN_MS) {
      return Promise.resolve();
    }
    if (state.loading) {
      if (force) state.pendingForce = true;
      return state.loading;
    }
    state.loading = (async () => {
      try {
        const result = await querySessionUsage(sessionId);
        if (disposed) return;
        if (result) {
          state.loadedAt = Date.now();
          state.totals = result.totals;
          state.turns = result.totals.turns;
          state.steps = result.totals.steps;
          state.modelMs = result.totals.modelMs;
          state.toolMs = result.totals.toolMs;
          state.avgTtftMs = result.totals.avgTtftMs;
          state.avgTps = result.totals.avgTps;
          state.fallbackOutput = result.totals.output;
          if (result.model && (!state.model || !state.phase)) state.model = result.model;
          // 尚未收到实时事件时，用库里最近一次完成的请求补齐速度与首字
          if (!state.phase) {
            if (result.lastTps !== null) state.lastTps = result.lastTps;
            if (result.lastTtftMs !== null) state.lastTtftMs = result.lastTtftMs;
            if (result.lastOutputTokens !== null) state.lastOutputTokens = result.lastOutputTokens;
          }
          pushUpdate(state);
        }
      } catch (error) {
        warnOnce('refresh', `[token-status] 刷新会话用量失败：${describe(error)}`);
      } finally {
        state.loading = null;
        if (!disposed && state.pendingForce) {
          state.pendingForce = false;
          schedule(() => refreshSession(sessionId, { force: true }), 30);
        }
      }
    })();
    return state.loading;
  }

  function buildSlotValue(state) {
    let text = '';
    const candidates = [];
    if (isUsage) {
      const totals = state.totals;
      const totalTokens = totals ? totals.total : state.fallbackOutput;
      const hitPercent =
        totals && totals.cacheRead > 0 ? formatCacheHitPercent(totals.cacheRead, totals.input) : null;
      if (totalTokens > 0) {
        const amount = formatTokens(totalTokens);
        if (hitPercent !== null) {
          candidates.push(`${amount} tok · 缓存命中 ${hitPercent}%`);
          candidates.push(`${amount} tok·缓存命中${hitPercent}%`);
          candidates.push(`${amount} tok·缓存${hitPercent}%`);
          candidates.push(`${amount}·缓存命中${hitPercent}%`);
          candidates.push(`${amount}·缓存${hitPercent}%`);
        }
        candidates.push(`${amount} tok`, amount);
        text = pickCapsuleText(candidates);
      }
    } else if (isActivity) {
      if (state.turns > 0 && state.steps > 0) {
        candidates.push(`${state.turns}轮 ${state.steps}步`, `${state.turns}轮${state.steps}步`);
      } else if (state.steps > 0) {
        candidates.push(`${state.steps}步`);
      } else if (state.turns > 0) {
        candidates.push(`${state.turns}轮`);
      }
      text = pickCapsuleText(candidates);
    } else {
      const tps = formatTpsText(state.lastTps);
      const ttft =
        state.phase !== 'streaming' && state.lastTtftMs !== null ? formatTtft(state.lastTtftMs) : null;
      if (tps && ttft) {
        candidates.push(`${tps} · ${ttft}`);
      }
      if (tps) candidates.push(tps);
      if (ttft) candidates.push(ttft);
      text = pickCapsuleText(candidates);
    }
    text = clip(text, MAX_TEXT);

    if (!text) {
      return { text: null, tooltip: null, visible: false };
    }
    return { text, tooltip: clip(buildTooltip(state), MAX_TOOLTIP), visible: true };
  }

  function sessionSummaryParts(state) {
    const parts = [];
    const modelDuration = formatDuration(state.modelMs);
    if (modelDuration) parts.push(`模型用时 ${modelDuration}`);
    const toolDuration = formatDuration(state.toolMs);
    if (toolDuration) parts.push(`工具用时 ${toolDuration}`);
    if (state.avgTtftMs !== null) {
      const avgTtft = formatTtft(state.avgTtftMs);
      if (avgTtft) parts.push(`平均首字 ${avgTtft}`);
    }
    const avgTpsText = formatTpsText(state.avgTps);
    if (avgTpsText) parts.push(`平均速度 ${avgTpsText}`);
    return parts;
  }

  function buildTooltip(state) {
    const lines = [];
    if (isActivity) {
      if (state.turns > 0 || state.steps > 0) {
        lines.push(`本对话：${state.turns} 轮 ${state.steps} 步`);
      }
      const session = sessionSummaryParts(state);
      if (session.length > 0) lines.push(`会话：${session.join(' · ')}`);
    } else if (isUsage) {
      const totals = state.totals;
      if (totals) {
        const detail = [`输入 ${formatTokens(totals.input)}`, `输出 ${formatTokens(totals.output)}`];
        lines.push(`本对话：${formatTokens(totals.total)} tok（${detail.join(' · ')}）`);
        if (totals.cacheRead > 0) {
          const rate = totals.input > 0 ? formatCacheHitPercent(totals.cacheRead, totals.input) : null;
          lines.push(`缓存读取 ${formatTokens(totals.cacheRead)}${rate !== null ? ` · 命中 ${rate}%` : ''}`);
        }
        if (totals.turns > 0 || totals.steps > 0) {
          lines.push(`共 ${totals.turns} 轮 ${totals.steps} 步`);
        }
      } else if (state.fallbackOutput > 0) {
        lines.push(
          `本对话：已观测输出 ${formatTokens(state.fallbackOutput)} tok（未读到本地用量库，无法统计输入与缓存）`,
        );
      }
    } else {
      if (state.turns > 0 || state.steps > 0) {
        lines.push(`本对话：${state.turns} 轮 ${state.steps} 步`);
      }
      const turn = [];
      if (state.lastTtftMs !== null) turn.push(`首字 ${formatTtft(state.lastTtftMs)}`);
      const tpsText = formatTpsText(state.lastTps);
      if (tpsText) turn.push(tpsText);
      if (state.lastOutputTokens !== null) {
        turn.push(`输出 ${formatTokens(state.lastOutputTokens)} tok`);
      }
      if (turn.length > 0) lines.push(`本轮：${turn.join(' · ')}`);
      const session = sessionSummaryParts(state);
      if (session.length > 0) lines.push(`会话：${session.join(' · ')}`);
    }
    if (state.model && (state.model.providerId || state.model.modelId)) {
      lines.push(`模型：${state.model.providerId}/${state.model.modelId}`);
    }
    lines.push('点击刷新统计');
    return lines.join('\n');
  }

  function pushUpdate(state) {
    if (disposed) return;
    const value = buildSlotValue(state);
    const key = JSON.stringify(value);
    if (key === state.lastValueKey) return;
    state.lastValueKey = key;
    try {
      ctx.slots.update(slotId, value, { sessionId: state.sessionId });
    } catch (error) {
      state.lastValueKey = '';
      warnOnce('slot-update', `[token-status] 更新输入框状态栏失败：${describe(error)}`);
    }
  }

  // ---------- 事件接入 ----------

  function handleGenerate(event) {
    if (disposed || !event || typeof event.sessionId !== 'string') return;
    const state = getState(event.sessionId);
    if (event.model && typeof event.model === 'object') {
      const providerId = typeof event.model.providerId === 'string' ? event.model.providerId : '';
      const modelId = typeof event.model.modelId === 'string' ? event.model.modelId : '';
      if (providerId || modelId) state.model = { providerId, modelId };
    }
    const tps = Number(event.outputTokensPerSecond);
    if (event.phase === 'streaming') {
      if (state.activeRequestId !== event.requestId) {
        state.activeRequestId = event.requestId;
        state.lastTtftMs = null;
        state.lastOutputTokens = null;
      }
      state.phase = 'streaming';
      if (Number.isFinite(tps) && tps > 0) state.lastTps = tps;
      pushUpdate(state);
      return;
    }
    if (event.phase === 'final') {
      if (Number.isFinite(tps) && tps > 0) state.lastTps = tps;
      if (typeof event.timeToFirstTokenMs === 'number') {
        state.lastTtftMs = event.timeToFirstTokenMs;
      }
      if (typeof event.outputTokens === 'number') {
        state.lastOutputTokens = event.outputTokens;
        if (!state.totals && !db && event.outputTokens > 0) {
          state.fallbackOutput += event.outputTokens;
        }
      }
      state.phase = 'final';
      state.activeRequestId = null;
      pushUpdate(state);
      // 数据库写入与事件可能有毫秒级时差，补两次刷新
      schedule(() => refreshSession(event.sessionId, { force: true }), 150);
      schedule(() => refreshSession(event.sessionId, { force: true }), 1200);
    }
  }

  function handleWorkbench(payload) {
    const sessions = Array.isArray(payload?.sessions) ? payload.sessions : [];
    lastVisibleSessions = sessions;
    for (const item of sessions) {
      if (!item || typeof item.sessionId !== 'string') continue;
      refreshSession(item.sessionId, { force: item.focused === true });
    }
  }

  function subscribe(register, handler, label) {
    let current = null;
    let retryTimer = null;
    let stopped = false;

    const retry = () => {
      if (disposed || stopped || retryTimer) return;
      retryTimer = schedule(() => {
        retryTimer = null;
        attempt();
      }, 2000);
    };

    const attempt = () => {
      if (disposed || stopped) return;
      let sub = null;
      try {
        sub = register(handler, (error) => {
          if (current !== sub) return;
          current = null;
          logWarn(`[token-status] ${label}订阅中断：${describe(error)}`);
          retry();
        });
        current = sub;
      } catch (error) {
        logWarn(`[token-status] ${label}订阅失败：${describe(error)}`);
        retry();
      }
    };

    attempt();
    return () => {
      stopped = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        timers.delete(retryTimer);
        retryTimer = null;
      }
      if (current) {
        try {
          current.dispose();
        } catch {
          // 忽略重复释放
        }
        current = null;
      }
    };
  }

  function handleRefreshCommand(payload) {
    const scope = payload?.scope;
    let sessionId = scope?.kind === 'session' && typeof scope.sessionId === 'string' ? scope.sessionId : '';
    if (!sessionId) {
      const focused = lastVisibleSessions.find((item) => item && item.focused === true);
      sessionId = focused?.sessionId ?? lastVisibleSessions[0]?.sessionId ?? '';
    }
    if (!sessionId) return;
    logInfo(`[token-status] 手动刷新会话用量 session=${sessionId}`);
    return refreshSession(sessionId, { force: true }).then(() => {
      const state = getState(sessionId);
      pushUpdate(state);
    });
  }

  function start() {
    logInfo(`[token-status] 已启用 extension=${ctx.extension?.id ?? ''}`);
    try {
      ctx.commands.register(COMMAND_ID, handleRefreshCommand);
    } catch (error) {
      warnOnce('command-register', `[token-status] 注册刷新命令失败：${describe(error)}`);
    }
    stops.push(
      subscribe((onEvent, onError) => ctx.workbench.onDidChange(onEvent, onError), handleWorkbench, '工作台会话'),
    );
    stops.push(
      subscribe((onEvent, onError) => ctx.models.onDidGenerate(onEvent, onError), handleGenerate, '模型生成事件'),
    );
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const stop of stops) {
      try {
        stop();
      } catch {
        // 忽略单个订阅释放失败
      }
    }
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const state of states.values()) {
      try {
        ctx.slots.update(
          slotId,
          { text: null, tooltip: null, visible: false },
          { sessionId: state.sessionId },
        );
      } catch {
        // 扩展停用阶段上下文可能已失效
      }
    }
    states.clear();
    if (db) {
      try {
        db.close();
      } catch {
        // 忽略关闭失败
      }
      db = null;
    }
  }

  return { start, dispose };
}

// ---------- 工具函数 ----------

function num(value) {
  const n = typeof value === 'bigint' ? Number(value) : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function nullableNum(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function describe(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function trimFixed(value, digits) {
  return value
    .toFixed(digits)
    .replace(/\.0+$/, '')
    .replace(/(\.\d*?[1-9])0+$/, '$1');
}

function formatTokens(value) {
  const n = Math.max(0, Number(value) || 0);
  if (n >= 999_950_000) return `${trimFixed(n / 1e9, 2)}B`;
  if (n >= 999_950) return `${trimFixed(n / 1e6, 1)}M`;
  if (n >= 1_000) return `${trimFixed(n / 1e3, 1)}K`;
  return String(Math.round(n));
}

function formatTps(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 100) return String(Math.round(n));
  return trimFixed(n, 1);
}

function formatTpsText(value) {
  const tps = formatTps(value);
  return tps === null ? null : `${tps} tok/s`;
}

function formatTtft(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return null;
  const sec = n / 1000;
  if (sec >= 10) return `${Math.round(sec)}s`;
  return `${trimFixed(sec, 1)}s`;
}

// 约 12px 字号（Windows 下 Segoe UI + 中文字体）下各字符的像素宽度，用于挑选能放进胶囊的文案
const CHAR_WIDTH_12PX = new Map([
  [' ', 3.6],
  ['.', 2.9],
  ['·', 2.9],
  ['%', 10.7],
  ['/', 5.1],
  ['B', 7.5],
  ['K', 7.6],
  ['M', 11.7],
  ['k', 6.5],
  ['o', 7.6],
  ['p', 7.7],
  ['s', 5.6],
  ['t', 4.5],
]);

function estimateWidth12(text) {
  let px = 0;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      px += 7;
    } else if (ch.codePointAt(0) >= 0x2e80) {
      px += 12;
    } else {
      px += CHAR_WIDTH_12PX.get(ch) ?? 6.5;
    }
  }
  return px;
}

function pickCapsuleText(candidates) {
  const list = candidates.filter((c) => typeof c === 'string' && c.length > 0);
  for (const candidate of list) {
    if (estimateWidth12(candidate) <= CAPSULE_TEXT_BUDGET_12PX) return candidate;
  }
  return list.length > 0 ? list[list.length - 1] : '';
}

function formatCacheHitPercent(cacheRead, input) {
  if (!(input > 0) || !(cacheRead >= 0)) return null;
  if (cacheRead >= input) return '100';
  const pct = (cacheRead / input) * 100;
  const rounded = Math.round(pct);
  if (rounded < 100) return String(rounded);
  // 接近 100% 但并非全命中时保留一位小数，不四舍五入成 100%
  return (Math.floor(pct * 10) / 10).toFixed(1);
}

function formatDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return null;
  const sec = n / 1000;
  if (sec < 60) return `${trimFixed(sec, 1)}s`;
  const whole = Math.round(sec);
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return seconds > 0 ? `${minutes}m${seconds}s` : `${minutes}m`;
}

function clip(text, max) {
  if (text.length <= max) return text;
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > max - 1) break;
    out += ch;
  }
  return `${out}…`;
}
