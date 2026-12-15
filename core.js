/** 只保留聚合数字，不保存或向浏览器传输输出内容。 */
export const WINDOW_SECONDS = 60;

/** 粗略文字密度：中日韩字符约 1 token，其余 Unicode 码点约 1/4 token。 */
export function estimateText(text) {
  let total = 0;
  for (const character of text) {
    total += /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(character) ? 1 : 0.25;
  }
  return total;
}

/** 一秒一桶的滚动聚合；所有时间均为 Host 接收时间，而非模型生成时间。 */
export class TokenMonitor {
  constructor({ now = Date.now, maxSessions = 256, onAttach } = {}) {
    this.now = now;
    this.maxSessions = maxSessions;
    this.onAttach = onAttach;
    this.startedAt = Math.ceil(now() / 1000);
    this.lastTick = Math.floor(now() / 1000);
    this.gaps = new Set();
    this.rows = new Map();
    this.retired = new WeakSet();
  }

  attach(agent, title = '') {
    if (this.retired.has(agent)) return undefined;
    const id = String(agent.id);
    let row = this.rows.get(id);
    const needsMetadata = row?.agent?.deref() !== agent;
    if (!row) {
      if (this.rows.size >= this.maxSessions) {
        const victim = [...this.rows.values()].filter(item => !item.running && !item.attempt)
          .sort((a, b) => a.updatedAt - b.updatedAt)[0];
        if (!victim) return undefined;
        this.rows.delete(victim.id);
      }
      row = { id, title, agent: new WeakRef(agent), running: agent.status === 'running', attempt: null,
        buckets: new Map(), reasoningKnown: new Set(), cumulative: { text: 0, reasoning: 0, tool: 0 },
        observedAt: Math.ceil(this.now() / 1000), updatedAt: this.now(), lastOutputAt: null,
        providerOutput: null, attemptEstimate: null, outcome: null, phase: 'idle' };
      this.rows.set(id, row);
    } else if (needsMetadata) {
      const previous = row.agent?.deref();
      if (previous) this.retired.add(previous);
      this.markReasoning(row);
      row.agent = new WeakRef(agent);
      row.attempt = null;
      row.running = agent.status === 'running';
      row.phase = 'unknown';
    }
    if (needsMetadata) this.onAttach?.(row, agent);
    if (title) row.title = title;
    return row;
  }

  status(agent, status) {
    const row = this.attach(agent);
    if (row) { row.running = status === 'running'; row.updatedAt = this.now(); }
  }

  detach(agent) {
    const row = this.rows.get(String(agent.id));
    if (row?.agent?.deref() !== agent) return;
    this.retired.add(agent);
    this.markReasoning(row);
    row.agent = null;
    row.running = false;
    row.attempt = null;
    row.phase = 'unloaded';
  }

  // 只在当前尝试已真实传回思考增量后标记可观测区间，不回填较早的未知秒。
  markReasoning(row) {
    const attempt = row.attempt;
    if (attempt?.reasoningFrom == null) return;
    const now = this.now();
    const second = Math.floor(now / 1000);
    const through = Math.ceil(now / 1000) - 1;
    for (let key = Math.max(attempt.reasoningFrom, second - WINDOW_SECONDS - 2); key <= through; key++) {
      row.reasoningKnown.add(key);
    }
    // 恰在整秒结束时，不把下一秒标成已观测；实际 delta 所在秒由 frame 明确标记。
    attempt.reasoningFrom = Math.max(attempt.reasoningFrom, through + 1);
  }

  tick() {
    const second = Math.floor(this.now() / 1000);
    // 事件循环暂停期间不把未知时间伪装成零，也不制造恢复瞬间的假峰值。
    if (second - this.lastTick > 2) {
      for (let gap = Math.max(this.lastTick + 1, second - 61); gap <= second; gap++) this.gaps.add(gap);
    }
    this.lastTick = second;
    const cutoff = second - WINDOW_SECONDS - 2;
    for (const gap of this.gaps) if (gap < cutoff) this.gaps.delete(gap);
    for (const row of this.rows.values()) {
      this.markReasoning(row);
      for (const bucket of row.buckets.keys()) if (bucket < cutoff) row.buckets.delete(bucket);
      for (const second of row.reasoningKnown) if (second < cutoff) row.reasoningKnown.delete(second);
    }
  }

  frame(agent, frame) {
    const row = this.attach(agent);
    if (!row) return;
    const now = this.now();
    row.updatedAt = now;
    if (frame.type === 'start') {
      this.markReasoning(row);
      row.attempt = { id: frame.attemptId, index: -1, revision: frame.revision, estimate: 0, seen: false, blocks: new Map(), reasoningFrom: null };
      row.phase = 'first';
      row.providerOutput = null;
      row.attemptEstimate = null;
      row.outcome = null;
      return;
    }
    if (frame.type === 'end') {
      if (row.attempt?.id !== frame.attemptId) return;
      this.markReasoning(row);
      row.attemptEstimate = row.attempt.estimate;
      row.outcome = frame.outcome?.kind ?? 'unknown';
      row.attempt = null;
      row.phase = 'waiting';
      return;
    }
    if (frame.type !== 'chunk') return;
    if (!row.attempt) {
      // 插件在流中途启用时允许观察后续数据；前半段保持未知。
      row.attempt = { id: frame.attemptId, index: -1, revision: frame.revision, estimate: 0, seen: false, blocks: new Map(), reasoningFrom: null };
      row.phase = 'unknown';
    }
    const attempt = row.attempt;
    if (attempt.id !== frame.attemptId || frame.index <= attempt.index) return;
    attempt.index = frame.index;
    const chunk = frame.chunk;
    if (chunk.type === 'usage') {
      if (Number.isFinite(chunk.usage?.outputTokens)) row.providerOutput = chunk.usage.outputTokens;
      return;
    }
    if (chunk.type === 'block-start' && chunk.blockType === 'tool-call') row.phase = 'tool';
    if (chunk.type === 'block-end') {
      attempt.blocks.delete(chunk.index);
      return; // delta 已累计，最终完整块不可重复计数。
    }
    let text, channel;
    if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
      text = chunk.text;
      channel = chunk.type === 'reasoning-delta' ? 'reasoning' : 'text';
      row.phase = channel;
    } else if (chunk.type === 'tool-call-delta') {
      // name 可能重复，只有第一次出现时计入，argumentsDelta 按增量累计。
      const key = chunk.index;
      // 仅跟踪未关闭块；异常流也不能把辅助表无限撑大。
      const firstName = chunk.name && !attempt.blocks.has(key) && attempt.blocks.size < 1024 ? chunk.name : '';
      if (firstName) attempt.blocks.set(key, true);
      text = firstName + (chunk.argumentsDelta ?? '');
      channel = 'tool';
      row.phase = 'tool';
    }
    if (typeof text !== 'string' || text.length === 0) return;
    const estimate = estimateText(text);
    attempt.estimate += estimate;
    // 累计的是实际收到的增量，不受速率桶窗口、暂停缺口或整秒限制。
    row.cumulative[channel] += estimate;
    attempt.seen = true;
    row.lastOutputAt = now;
    const second = Math.floor((Number.isFinite(frame.time) ? frame.time : now) / 1000);
    if (Math.abs(second - Math.floor(now / 1000)) <= 60) {
      const bucket = row.buckets.get(second) ?? { total: 0, text: 0, reasoning: 0, tool: 0 };
      bucket.total += estimate;
      if (channel) bucket[channel] += estimate; // 分类与合计共享同一份增量，工具名称与参数不混入正文。
      row.buckets.set(second, bucket);
      if (channel === 'reasoning') {
        row.reasoningKnown.add(second);
        attempt.reasoningFrom ??= Math.floor(now / 1000);
      }
    }
  }

  snapshot() {
    this.tick();
    const at = this.now();
    const end = Math.floor(at / 1000) - 1; // 只展示已完成的整秒，避免半秒伪低值。
    const start = end - WINDOW_SECONDS + 1;
    const rows = [...this.rows.values()].map(row => {
      const series = channel => Array.from({ length: WINDOW_SECONDS }, (_, offset) => {
        const second = start + offset;
        if (second < row.observedAt || this.gaps.has(second)) return null;
        if (channel === 'reasoning' && !row.reasoningKnown.has(second)) return null;
        return row.buckets.get(second)?.[channel] ?? 0;
      });
      const samples = series('total');
      const textSamples = series('text');
      const reasoningSamples = series('reasoning');
      const toolSamples = series('tool');
      const peak = values => Math.max(0, ...values.filter(value => value !== null));
      const recent = samples[samples.length - 1];
      return { id: row.id, title: row.title, model: row.model ?? null, running: row.running, loaded: row.phase !== 'unloaded',
        status: !row.running ? (row.phase === 'unloaded' ? 'unloaded' : 'idle')
          : row.attempt ? (row.lastOutputAt !== null && at - row.lastOutputAt < 2500 ? row.phase : row.attempt.seen ? 'waiting' : row.phase === 'unknown' ? 'unknown' : 'first') : 'waiting',
        updatedAt: row.updatedAt, samples, rate: recent,
        peak: peak(samples),
        textSamples, textRate: textSamples.at(-1), textPeak: peak(textSamples),
        reasoningSamples, reasoningRate: reasoningSamples.at(-1), reasoningPeak: peak(reasoningSamples),
        toolSamples, toolRate: toolSamples.at(-1), toolPeak: peak(toolSamples),
        reasoningState: reasoningSamples.at(-1) !== null ? 'observed'
          : row.attempt?.reasoningFrom != null ? 'pending' : 'unobserved',
        cumulative: { ...row.cumulative },
        providerOutput: row.providerOutput, attemptEstimate: row.attemptEstimate, outcome: row.outcome };
    });
    return { version: 2, at, start, end, startedAt: this.startedAt, scope: 'loaded-agents', capacity: this.maxSessions, rows };
  }
}
