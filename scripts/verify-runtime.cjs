// 在独立进程验证真实 Cordis 的依赖注入及 Connection 路由，不读取浏览器凭据。
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const requireInstalled = createRequire(path.join(process.env.DSH_INSTALL_DIR, 'package.json'));
const { Context, Service } = requireInstalled('@deepseek-ai/cordis');
const connectionPlugin = requireInstalled('@deepseek-ai/dsh-client-connection');
const { installConnection } = requireInstalled('@deepseek-ai/dsh-client-connection/client');
const checkInstalled = process.argv.includes('--installed');
const packageName = '@local/dsh-token-monitor';
const profileRequire = checkInstalled ? createRequire(path.join(process.env.DSH_PROFILE_DIR, 'package.json')) : null;
const plugin = profileRequire ? profileRequire(packageName) : require('../index.js');
const { estimateText } = require('../core.js');
const root = new Context();

class Agents extends Service {
  constructor(ctx) { super(ctx, 'agents'); }
  list() { return []; }
}
class Projections extends Service {
  constructor(ctx) { super(ctx, 'sessionProjections'); }
  getProjections() { return { values: { title: null, subagent: null } }; }
  onEventChanged() { return () => {}; }
}
class Titles extends Service {
  constructor(ctx) { super(ctx, 'sessionTitle'); }
}
(async () => {
  try {
    for (const service of [Agents, Projections, Titles, connectionPlugin]) await root.plugin(service);
    // 聚合器捕获此时钟，随后立即恢复全局时钟，不等待真实整秒或触碰浏览器。
    let now = 100000;
    const originalNow = Date.now;
    let fiber;
    try {
      Date.now = () => now;
      fiber = root.plugin(plugin);
      await fiber;
    } finally {
      Date.now = originalNow;
    }
    const handler = root.connection.createSharedFetchHandler('/api');
    const request = (overrides = {}) => new Request('http://test/api/token-monitor/snapshot', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'integration-test', method: 'token-monitor/snapshot', payload: {}, ...overrides }),
    });
    const owner = root.connection.browserPeer;
    const guest = root.connection.createPeer({ principal: { kind: 'api-key', id: 'test' }, interactions: 'none' });
    const forbidden = await handler.fetch(request(), guest);
    assert.equal(forbidden.status, 403);
    const response = await handler.fetch(request(), owner);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.type, 'server-response');
    assert.equal(body.rpcId, 'integration-test');
    assert.equal(body.result.ok, true);
    assert.equal(body.result.value.version, 2);
    assert.equal((await handler.fetch(request({ method: 'other' }), owner)).status, 400);
    // 使用实际安装的 Client RPC 编解码器，不模拟 React、DOM 或浏览器登录。
    const clientRoot = new Context();
    const calls = [];
    let peer = owner;
    installConnection(clientRoot, { transport: { fetch: async (input, init) => {
      calls.push(String(input));
      assert.equal(init.method, 'POST');
      const response = await handler.fetch(new Request(new URL(input, 'http://test/'), init), peer);
      return response;
    } } });
    try {
      const snapshot = () => clientRoot.connection.rpc.call('/api', 'token-monitor/snapshot', {});
      const first = await snapshot();
      assert.equal(first.ok, true);
      assert.deepEqual(first.value.rows, []);
      assert.equal(calls[0], 'api/token-monitor/snapshot');
      const agent = { id: 'runtime-session', status: 'running', session: { id: 'runtime-session' } };
      root.emit('agent/created', { agent });
      const unobserved = (await snapshot()).value.rows[0];
      assert.equal(unobserved.toolRate, null);
      assert.equal(unobserved.toolPeak, 0);
      assert.ok(unobserved.toolSamples.every(value => value === null));
      root.emit('agent/assistant-stream', { agent, frame: { type: 'start', attemptId: 'runtime-attempt', revision: 1 } });
      const text = 'PRIVATE_RUNTIME_MARKER', reasoning = 'PRIVATE_REASONING_MARKER';
      const toolName = 'PRIVATE_RUNTIME_TOOL_NAME', firstArgs = 'PRIVATE_RUNTIME_ARGS_A', secondArgs = 'PRIVATE_RUNTIME_ARGS_B';
      const toolResult = 'PRIVATE_RUNTIME_TOOL_RESULT';
      let index = 0;
      const emit = chunk => root.emit('agent/assistant-stream', { agent, frame: {
        type: 'chunk', attemptId: 'runtime-attempt', revision: index + 2, index: index++, time: now, chunk,
      } });
      emit({ type: 'text-delta', index: 0, text });
      emit({ type: 'reasoning-delta', index: 1, text: reasoning });
      emit({ type: 'tool-call-delta', index: 2, name: toolName, argumentsDelta: firstArgs });
      emit({ type: 'tool-call-delta', index: 2, name: toolName, argumentsDelta: secondArgs });
      emit({ type: 'block-end', index: 2, block: { type: 'tool-call', name: toolName, arguments: firstArgs + secondArgs } });
      emit({ type: 'tool-result', index: 2, result: toolResult });
      emit({ type: 'usage', usage: { outputTokens: 999, reasoningTokens: 888 } });
      root.emit('agent/assistant-stream', { agent, frame: { type: 'end', attemptId: 'runtime-attempt', revision: index + 2, index: index++, outcome: { kind: 'committed' } } });
      now = 101000;
      const updated = await snapshot(), row = updated.value.rows[0];
      const expectedText = estimateText(text), expectedReasoning = estimateText(reasoning), expectedTool = estimateText(toolName + firstArgs + secondArgs);
      assert.equal(updated.value.version, 2);
      assert.deepEqual([row.textRate, row.reasoningRate, row.toolRate, row.rate], [expectedText, expectedReasoning, expectedTool, expectedText + expectedReasoning + expectedTool]);
      assert.deepEqual([row.textPeak, row.reasoningPeak, row.toolPeak, row.peak], [expectedText, expectedReasoning, expectedTool, row.rate]);
      assert.equal(row.attemptEstimate, row.rate);
      assert.equal(row.providerOutput, 999);
      for (const key of ['samples', 'textSamples', 'reasoningSamples', 'toolSamples']) {
        assert.equal(row[key].length, 60);
        assert.equal(row[key].filter(value => value === null).length, 59);
      }
      assert.equal(row.samples.at(-1), row.textSamples.at(-1) + row.reasoningSamples.at(-1) + row.toolSamples.at(-1));
      const encoded = JSON.stringify(updated);
      for (const marker of [text, reasoning, toolName, firstArgs, secondArgs, toolResult]) assert.ok(!encoded.includes(marker), marker);
      now = 102000;
      const quiet = (await snapshot()).value.rows[0];
      assert.equal(quiet.toolRate, 0);
      assert.equal(quiet.toolPeak, expectedTool);
      assert.equal(quiet.toolSamples.at(-2), expectedTool);
      assert.equal(quiet.reasoningRate, null);
      assert.equal(quiet.reasoningState, 'unobserved');
      // 纯工具会话必须保留在同一真实 RPC 快照中，且不能推断出思考已观测。
      const onlyTools = { id: 'runtime-tools-only', status: 'running', session: { id: 'runtime-tools-only' } };
      root.emit('agent/created', { agent: onlyTools });
      root.emit('agent/assistant-stream', { agent: onlyTools, frame: { type: 'start', attemptId: 'only-tools', revision: 1 } });
      root.emit('agent/assistant-stream', { agent: onlyTools, frame: {
        type: 'chunk', attemptId: 'only-tools', revision: 2, index: 0, time: now,
        chunk: { type: 'tool-call-delta', index: 0, name: toolName, argumentsDelta: firstArgs },
      } });
      now = 103000;
      const toolsSnapshot = await snapshot(), toolRow = toolsSnapshot.value.rows.find(row => row.id === onlyTools.id);
      assert.equal(toolRow.rate, estimateText(toolName + firstArgs));
      assert.equal(toolRow.toolRate, toolRow.rate);
      assert.equal(toolRow.toolPeak, toolRow.rate);
      assert.equal(toolRow.textRate, 0);
      assert.equal(toolRow.reasoningRate, null);
      assert.equal(toolRow.reasoningState, 'unobserved');
      assert.ok(toolRow.reasoningSamples.every(value => value === null));
      assert.equal(toolRow.toolSamples.at(-1), toolRow.rate);
      for (const marker of [toolName, firstArgs]) assert.ok(!JSON.stringify(toolsSnapshot).includes(marker), marker);
      peer = guest;
      await assert.rejects(snapshot(), /HTTP 403/);
      peer = owner;
      await fiber.dispose();
      assert.equal((await handler.fetch(request(), owner)).status, 404);
      await assert.rejects(snapshot(), /HTTP 404/);
      console.log('真实 Client RPC → Host 共享处理器：编解码、事件聚合、隐私、403/404 通过。');
    } finally {
      await clientRoot.fiber.dispose();
    }
    if (profileRequire) {
      // 比较实际安装产物，避免把工作区代码的验证误报为已安装新版。
      const published = ['package.json', 'index.js', 'core.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json'];
      const installedDir = path.dirname(profileRequire.resolve(packageName));
      for (const resource of published) {
        assert.deepEqual(fs.readFileSync(path.join(installedDir, resource)), fs.readFileSync(path.join(__dirname, '..', resource)), resource);
      }
      for (const resource of ['client', 'icon', 'locale/zh.json', 'locale/en.json']) {
        const resolved = profileRequire.resolve(`${packageName}/${resource}`);
        assert.ok(fs.statSync(resolved).size > 0);
      }
      console.log('已安装的代码、清单和资源与工作区一致。');
    }
    console.log('真实 Cordis / Connection：新进程 Host 激活、路由注册和卸载清理通过。');
  } finally {
    await root.fiber.dispose();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
