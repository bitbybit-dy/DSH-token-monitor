import { TokenMonitor } from './core.js';

export const name = 'local-token-monitor';
export const inject = ['agents', 'connection', 'sessionProjections', 'sessionTitle'];

export function apply(ctx) {
  const metadataKeys = new Set(['title', 'subagent', 'modelSelection']);
  const updateMetadata = (row, session, key, value) => {
    if (key === 'modelSelection') {
      row.model = value?.lastUsed?.model ?? null;
      return;
    }
    if (key === 'title') row.sessionTitle = value ?? '';
    else if (key === 'subagent') {
      // fork 可能带有祖先的描述；只有本会话自己记录的描述才是它的任务名。
      row.subagentLabel = value?.label?.trim() && session.isOwnSeq(value.seq) ? value.label : null;
    }
    row.title = row.subagentLabel ?? row.sessionTitle ?? '';
  };
  const monitor = new TokenMonitor({ onAttach(row, agent) {
    const { session } = agent;
    const { values } = ctx.sessionProjections.getProjections(session, metadataKeys);
    for (const key of metadataKeys) updateMetadata(row, session, key, values[key]);
  } });
  // 先监听再取得名单；只观测已加载 Agent，绝不唤醒冷会话。
  ctx.on('agent/created', ({ agent }) => { monitor.attach(agent); });
  ctx.on('agent/disposed', ({ agent }) => { monitor.detach(agent); });
  ctx.on('agent/status', ({ agent, status }) => { monitor.status(agent, status); });
  ctx.on('agent/assistant-stream', ({ agent, frame }) => { monitor.frame(agent, frame); });
  ctx.sessionProjections.onEventChanged((session, changes) => {
    const row = monitor.rows.get(String(session.id));
    if (row?.agent?.deref()?.session !== session) return;
    for (const { key, val } of changes) {
      if (metadataKeys.has(key)) updateMetadata(row, session, key, val);
    }
  });
  for (const agent of ctx.agents.list()) monitor.attach(agent);
  ctx.effect(() => {
    const interval = setInterval(() => monitor.tick(), 1000);
    interval.unref?.();
    return () => clearInterval(interval);
  });
  // 复用共享 /api 的认证、Host/Origin 检查及 exact-route owner 权限。
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/token-monitor/snapshot', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      if (type !== 'application/json') return new Response('Expected application/json', { status: 415 });
      let body;
      try { body = await request.json(); } catch { return new Response('Invalid JSON', { status: 400 }); }
      if (!body || body.type !== 'client-request' || typeof body.rpcId !== 'string'
          || body.method !== 'token-monitor/snapshot' || !body.payload
          || typeof body.payload !== 'object' || Array.isArray(body.payload)
          || Object.keys(body.payload).length !== 0) {
        return new Response('Invalid monitor request', { status: 400 });
      }
      return Response.json({
        type: 'server-response', rpcId: body.rpcId,
        result: { ok: true, value: monitor.snapshot() },
      });
    },
  }));
}
