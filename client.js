window.__ModuleLoader__.load({
  id: '@local/dsh-token-monitor',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const namespace = '@local/dsh-token-monitor';
    // 由宿主引导卡片提供尺寸与排版，插件只贡献随主题着色的波形图标。
    function MonitorGuideIcon({size=22,className}={}) {
      return h('svg',{width:size,height:size,className,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,focusable:'false'},
        h('rect',{x:2.5,y:4,width:19,height:13.5,rx:2}),
        h('path',{d:'M5 11.5h2.5l2-4 3.5 7 2-5 1.5 2H19 M9 21h6 M12 17.5V21'}));
    }
    const dictionaries = {
      zh: {
        dock: '停靠到右侧栏', undock: '切换为悬浮', dockDescription: '查看各会话实时估算 tokens/s',
        dockUnavailable: '请先打开一个会话，再停靠到右侧栏', dockFailed: '暂时无法打开右侧栏，请重试',
        embed: '嵌入会话面板', embedUnavailable: '请先打开一个会话，再嵌入会话面板',
        embedHidden: '已嵌入。打开有消息的「对话」页，从标题栏选择「显示会话面板」。',
        embedNoSession: '已嵌入：打开一个会话即可查看 Token 速度。',
        useHere: '在此处显示', elsewhere: '监控正在其它位置显示。', placementHelp: '三种展示方式共用数据和设置；关闭标签不会自动弹出浮窗。',
        title: 'Token 速度', subtitleSingle: '合计 · 最近 60 秒', subtitleTriple: '正文 / 思考 / 工具调用 · 最近 60 秒', collapse: '折叠面板', expand: '展开 Token 速度',
        modeSingle: '单曲线 · 合计', modeTriple: '三曲线 · 正文 / 思考 / 工具调用', tripleMode: '单 / 三曲线切换：开启为三曲线', modeHelp: '单曲线显示合计；三曲线拆分为正文实线、思考虚线和无边线工具调用面积。两种模式共享历史和合计峰值刻度，会记住选择。',
        runningHelp: '运行中的会话始终显示；结束后保留，直到最近 60 秒合计全部为零。未知秒不当成零；切换曲线模式不改变筛选。',
        retained: '保留历史', scaleHelp: '每卡按最近 60 秒合计峰值向上选固定档位，单 / 三模式刻度相同，最低 10、最高 2000 tokens/s。三通道同轴、不堆叠，合计峰值可能高于各通道峰值；合计超过 2000 时提示超量程，超出部分仅截顶，不截断数字。比较速度请看数字和各图上限，不按波形高度比较。',
        graphSingle: '合计（含工具）实线，估算速度单位 tokens/s', totalHelp: '合计包含正文、接口传回的思考及工具调用名称和参数，不含工具返回结果。合计为三个独立通道之和，不再与任一分项重复相加。', singleHelp: '单曲线显示合计，包含正文、接口传回的思考以及工具调用名称和参数，不含工具返回结果；三曲线将同一组历史拆成独立通道，仍使用相同合计峰值刻度。',
        move: '拖动面板；聚焦此按钮后用方向键移动，Home 复位', reset: '复位', resetTitle: '重置面板位置',
        connected: '监测连接正常', disconnected: '监测连接断开', loading: '正在连接监测…', error: '监测暂不可用，正在重试',
        all: '全部已观测会话', running: '仅运行中', session: '选择会话', empty: '还没有已加载的会话。开始对话后会自动出现。',
        emptyFilter: '当前没有符合条件的会话。', scope: '当前 DSH 进程中已加载的会话（含子代理）',
        active: '运行中', idle: '空闲', unloaded: '已卸载', first: '等待首个输出', waiting: '等待 / 工具执行',
        text: '接收输出', reasoning: '接收推理', tool: '接收工具参数', unknown: '中途接入，前段未知',
        scale: '每卡独立刻度', scaleMax: '纵轴上限', overRange: '合计超量程', overRangeHelp: '最近 60 秒的合计峰值超过 2000 tokens/s；两种模式均提示，三通道各自可能未超限。超出部分截于图顶，主速度数字不截断。', peak: '合计峰值',
        abandoned: '本次尝试未提交', unnamed: '未命名会话', seconds: '60 秒前', now: '现在',
        details: '统计口径', metric: '≈ 为启发式估算：中日韩字符约 1 token，其余 Unicode 码点约 1/4 token。合计包含正文、可见思考与工具名称及参数，按 Host 收到增量的时间分桶，不是模型实际生成时间。每秒刷新，显示上一完整秒，约延迟 1–2 秒。',
        accuracy: '未接入模型 tokenizer。中文、代码、表情和网络缓冲均可影响误差。供应商报告的输出用量不计入波形或累计估算。统计未知仍保留；正文和思考曲线将未知秒按 0 补画，工具调用和合计未知留空。',
        limit: '三曲线每行速率前的数字是该通道自插件观测本会话以来的累计 Token 估算，不含未观测历史。累计量与最近 60 秒波形仅存于 Host 内存；最多保留 256 个会话，插件重载、Host 重启或条目被回收后从头累计；不会唤醒冷会话。',
        stale: '数据已过期，曲线和累计值为最后一次快照', graph: '最近 60 秒估算接收速率：正文实线、可见思考虚线、工具调用半透明面积且无边线，从零轴填充、置于线下、不堆叠。工具调用未知留空；正文和思考曲线将未知秒按 0 补画，不代表实测为 0。三个独立通道之和为合计；相邻秒直线连接，单位 tokens/s',
        count: '个会话', showAll: '查看全部', total: '合计（含工具）', noData: '尚无完整秒数据',
        cumulativeLabel: '本会话已观测累计 Token（估算）', textRate: '正文', textHelp: '正文接收速率（估算）：仅 text-delta，不含思考、工具调用或工具返回结果。曲线将未知秒按 0 补画，不代表实测为 0；未知速率仍显示 —。',
        toolRate: '工具调用', toolHelp: '工具调用接收速率（估算）：仅模型生成的工具调用名称和参数，不含工具返回结果或工具执行耗时。面积从零轴填充、无边线、置于两条线下，不堆叠；未知秒留空。',
        reasoningRate: '思考', reasoningZeroHelp: '思考尚未观测，以 ≈ 0.0 占位显示，不代表实测速率为零。',
        timeHelp: '速率为上一完整秒，图为最近 60 秒历史；累计值截至最后一次快照。',
        reasoningNotice: '三通道同轴、不堆叠：正文实线、思考虚线、工具调用无边线面积；三者之和为合计，不含工具返回结果。思考按可见增量估算，非内部真实速度。原「未观测」数字以 ≈ 0.0 占位，曲线未知按 0 补画，均不代表实测为 0；无完整秒、断连或过期仍为 —。未观测不代表没有内部推理；已观测数字 0 仅表示该秒未收到思考增量，不代表没有计算。',
        filterHelp: '记住最近选择的「全部」或「仅运行中」；具体会话仅本次页面有效。',
        reasoningHelp: '可见思考接收速率（估算）：按 Host 收到接口思考增量的时刻粗估，不是模型内部真实 tokens/s。原「未观测」以 ≈ 0.0 占位，不代表实测为 0；已观测零只表示该秒未收到增量。思考曲线将未知秒按 0 补画，原始统计仍未知；无完整秒、断连或过期仍为 —。网络缓冲可能造成尖峰。',
        channels: '三曲线在同卡内同轴、不堆叠：正文实线、可见思考虚线、工具调用半透明面积（无边线），面积从零轴填充并置于两条线下。三个独立通道之和为合计；工具调用仅含模型生成的工具调用名称和参数，不含工具返回结果，也不表示执行耗时。单 / 三模式共享同一组历史与相同合计峰值刻度，不清空采样。正文和思考曲线将未知秒按 0 补画，与相邻秒直线连接；工具调用和合计仍在未知处断开。未知正文速率仍显示 —，思考数字原「未观测」以 ≈ 0.0 占位。补零和占位只为视觉展示，不改原始样本、筛选或峰值，不代表实测为 0 或没有内部推理。连线只连接秒级样本，不代表秒内真实变化，不平滑。孤立工具样本只用窄面积标记，不跨越未知秒。思考在当前尝试收到首个增量前、结束后及新尝试中仍可为统计未知；上一完整秒的数值和 60 秒历史可以保留。',
      },
      en: {
        dock: 'Dock to right sidebar', undock: 'Switch to floating', dockDescription: 'Live estimated tokens/s for every session',
        dockUnavailable: 'Open a session before docking to the right sidebar', dockFailed: 'Could not open the right sidebar. Try again.',
        embed: 'Embed in session panel', embedUnavailable: 'Open a session before embedding the monitor',
        embedHidden: 'Embedded. Open a Chat with messages and choose “Show session panel” in the header.',
        embedNoSession: 'Embedded. Open a session to see token speed.',
        useHere: 'Show here', elsewhere: 'The monitor is displayed elsewhere.', placementHelp: 'All three views share data and settings. Closing a tab does not reopen the floating monitor.',
        title: 'Token speed', subtitleSingle: 'Total · last 60 s', subtitleTriple: 'Text / reasoning / tool calls · last 60 s', collapse: 'Collapse monitor', expand: 'Expand token monitor',
        modeSingle: 'Single · total', modeTriple: 'Triple · text / reasoning / tool calls', tripleMode: 'Single / triple chart switch: on for triple', modeHelp: 'Single shows total; triple splits it into solid text, dashed reasoning and tool-call area without an outline. Both modes share history and the total-peak scale. Your choice is remembered.',
        runningHelp: 'Running sessions stay visible. Ended sessions remain until all 60 seconds of total samples are zero. Unknown is not zero; chart mode does not change this filter.',
        retained: 'History retained', scaleHelp: 'Each card rounds its 60-second total peak up to a fixed step, from 10 to 2000 tokens/s; both modes use the same scale. The three channels share an axis without stacking, so total peak may exceed every channel peak. A total above 2000 triggers the warning; only graphics are capped, not the numbers. Compare values and axis limits, not heights across cards.',
        graphSingle: 'Total including tools, solid line; estimated speed in tokens/s', totalHelp: 'Total includes text, API-returned reasoning, tool-call names and arguments, not tool results. It is the sum of three independent channels; do not add a component to total again.', singleHelp: 'The single line shows total text, API-returned reasoning, tool-call names and arguments, not tool results. Triple mode splits the same history into independent channels using the same total-peak scale.',
        move: 'Drag panel; focus this button and use arrow keys to move, Home to reset', reset: 'Reset', resetTitle: 'Reset panel position',
        connected: 'Monitor connected', disconnected: 'Monitor disconnected', loading: 'Connecting monitor…', error: 'Monitor unavailable; retrying',
        all: 'All observed sessions', running: 'Running only', session: 'Choose session', empty: 'No loaded sessions yet. Start a conversation to see its graph.',
        emptyFilter: 'No sessions match this filter.', scope: 'Loaded sessions in this DSH process, including subagents',
        active: 'Running', idle: 'Idle', unloaded: 'Unloaded', first: 'Waiting for first output', waiting: 'Waiting / tools',
        text: 'Receiving output', reasoning: 'Receiving reasoning', tool: 'Receiving tool arguments', unknown: 'Joined mid-stream; earlier data unknown',
        scale: 'Independent scale per card', scaleMax: 'Y-axis maximum', overRange: 'Total over range', overRangeHelp: 'The total peak in the last 60 seconds exceeds 2000 tokens/s. Both modes warn even if individual channels are within range. Graphics are capped at the top; main rate numbers are not capped.', peak: 'Total peak',
        abandoned: 'Attempt not committed', unnamed: 'Untitled session', seconds: '60 s ago', now: 'Now',
        details: 'How it is measured', metric: '≈ is a heuristic: CJK characters count as about 1 token, other Unicode code points as about 1/4 token. Total includes text, observable reasoning, tool names and arguments, bucketed by arrival at the Host—not actual model generation time. Refreshes every second; the last complete second is shown with about 1–2 s delay.',
        accuracy: 'No model tokenizer is used. Language, code, emoji and network buffering affect accuracy. Provider-reported output usage is not included in charts or cumulative estimates. Unknown statistics stay unknown. Text and reasoning lines display unknown seconds as zero. Tool calls and total keep gaps.',
        limit: 'The number before each rate in triple mode is the estimated tokens observed for that channel since monitoring this session began. Totals and 60-second charts are kept in Host memory for up to 256 sessions. Totals reset on plugin reload, Host restart or eviction. Cold sessions are not woken.',
        stale: 'Stale data; charts and cumulative values show the last received snapshot', graph: 'Last 60 seconds of estimated receive rates: solid text, dashed visible reasoning and translucent tool-call area without an outline. Area fills from zero behind both lines without stacking. Tool calls keep unknown gaps. Text and reasoning lines display unknown seconds as zero, not measured zero. Three independent channels sum to total. Adjacent seconds joined by straight lines; tokens/s',
        count: 'sessions', showAll: 'Show all', total: 'Total (incl. tools)', noData: 'No complete second observed yet',
        cumulativeLabel: 'Estimated tokens observed in this session', textRate: 'Text', textHelp: 'Text receive rate (estimated): text-delta only, excluding reasoning, tool calls and tool results. The graph displays unknown seconds as zero, not measured zero. An unknown rate still shows —.',
        toolRate: 'Tool calls', toolHelp: 'Tool-call receive rate (estimated): model-generated tool-call names and arguments, not tool results or tool execution time. The area fills from zero without an outline behind both lines, without stacking; unknown seconds keep gaps.',
        reasoningRate: 'Reasoning', reasoningZeroHelp: 'Reasoning is unobserved; ≈ 0.0 is a display placeholder, not a measured zero rate.',
        timeHelp: 'Rates show the last complete second. Charts show 60 seconds of history. Cumulative values are as of the last snapshot.',
        reasoningNotice: 'Three channels share an axis without stacking: solid text, dashed reasoning, and tool-call area without an outline. They sum to total, excluding tool results. Estimated from visible reasoning, not true internal speed. Unobserved reasoning numbers use ≈ 0.0 as a placeholder; unknown line samples display as zero, neither is measured zero. Incomplete seconds, disconnection or stale data still show —. Unobserved does not mean no internal reasoning; an observed numeric zero means no reasoning delta arrived that second, not no computation.',
        filterHelp: 'Remembers your last All or Running only choice. A specific session is temporary to this page.',
        reasoningHelp: 'Visible reasoning receive rate (estimated): a heuristic bucketed by arrival at the Host, not true internal model tokens/s. Unobserved reasoning uses ≈ 0.0 as a display placeholder, not measured zero; an observed zero means no delta arrived that second. The reasoning line displays unknown seconds as zero; raw statistics stay unknown. Incomplete seconds, disconnection or stale data still show —. Network buffering may cause spikes.',
        channels: 'Within each card, solid text, dashed visible reasoning and translucent tool-call area without an outline share one axis without stacking. The area fills from zero behind both lines. Three independent channels sum to total; tool calls include model-generated tool-call names and arguments, not tool results or execution time. Single and triple modes share the same history and total-peak scale without resetting sampling. Text and reasoning lines display unknown seconds as zero and join adjacent seconds; tool calls and total keep unknown gaps. An unknown text rate still shows —; unobserved reasoning numbers use ≈ 0.0 as a placeholder. These display rules leave raw samples, filters and peaks unchanged. They do not mean measured zero or no internal reasoning. Lines only join second-level samples, not true within-second behavior, with no smoothing. An isolated tool sample uses a narrow area marker without bridging unknown seconds. Reasoning statistics can remain unknown before the first delta, after an attempt ends and in new attempts; the last complete value and 60-second history can remain.',
      },
    };
    const css = `
.tm-panel{position:fixed;width:430px;max-width:calc(100vw - 24px);max-height:calc(100vh - var(--dsh-frame-overlay-top,20px) - 12px);display:flex;flex-direction:column;box-sizing:border-box;pointer-events:auto;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l3);border-radius:14px;box-shadow:0 8px 30px var(--dsw-alias-bg-mask-2);font:12px/1.45 var(--dsw-font-family);overflow:hidden;-webkit-app-region:no-drag}
.tm-panel *{box-sizing:border-box}
.tm-panel button,.tm-panel select{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l3);border-radius:6px;min-height:30px}
.tm-panel button{cursor:pointer;padding:4px 8px}
.tm-panel button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tm-panel :is(button,select,summary):focus-visible{outline:2px solid var(--dsw-alias-link);outline-offset:-2px}
.tm-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px;border-bottom:1px solid var(--dsw-alias-border-l2);flex-shrink:0}
.tm-heading{flex:1;min-width:0}
.tm-place-row{flex-basis:100%;display:flex;flex-wrap:wrap;gap:4px;min-width:0;max-width:100%}
.tm-place-row button{max-width:100%;overflow-wrap:anywhere}
.tm-title{font-size:14px;font-weight:650}
.tm-muted{color:var(--dsw-alias-label-tertiary);font-size:11px}
.tm-move{touch-action:none;cursor:grab!important;user-select:none}
.tm-move:active{cursor:grabbing!important}
.tm-status{padding:7px 12px 0;color:var(--dsw-alias-label-secondary);font-size:11px}
.tm-bar{display:flex;gap:8px;align-items:center;padding:8px 12px}
.tm-bar select{flex:1;min-width:0;width:100%;padding:3px 6px}
.tm-options{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:0 12px 8px}
.tm-mode{display:inline-flex;align-items:center;gap:6px;max-width:100%;text-align:left;white-space:normal}
.tm-switch-track{position:relative;flex-shrink:0;width:26px;height:16px;border:1px solid var(--dsw-alias-border-l3);border-radius:9px;background:var(--dsw-alias-bg-base)}
.tm-switch-thumb{position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.tm-mode[aria-checked="true"] .tm-switch-track{background:var(--dsw-alias-link)}
.tm-mode[aria-checked="true"] .tm-switch-thumb{left:12px;background:var(--dsw-alias-bg-base)}
.tm-body{overflow:auto;overscroll-behavior:contain;max-height:48vh;min-height:0;padding:0 10px 10px}
.tm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.tm-card{min-width:0;padding:8px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px}
.tm-name{position:relative;display:flex;align-items:baseline;gap:4px;min-width:0;overflow:hidden;font-weight:600;white-space:nowrap}
.tm-name-viewport{display:block;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tm-name-text{white-space:nowrap}
.tm-name-measure{position:absolute;top:0;left:0;width:max-content;visibility:hidden;pointer-events:none;white-space:nowrap}
.tm-name[data-scrolling="true"] .tm-name-viewport{text-overflow:clip}
@media(prefers-reduced-motion:reduce){.tm-name-text{transform:none!important}}
.tm-channel{display:flex;justify-content:space-between;column-gap:3px;row-gap:0;align-items:center;flex-wrap:wrap;margin-top:0;min-height:19.2px}
.tm-channel-label{display:inline-flex;align-items:center;gap:3px;min-width:0;max-width:100%;overflow-wrap:anywhere;font-size:11px;line-height:1.2;color:var(--dsw-alias-label-secondary)}
.tm-channel-values{display:inline-flex;align-items:baseline;justify-content:flex-end;flex-wrap:wrap;column-gap:6px;min-width:0;max-width:100%;margin-inline-start:auto}
.tm-cumulative{min-width:0;max-width:100%;overflow-wrap:anywhere;text-align:right}
.tm-cumulative,.tm-chart-scale{font-size:10px;line-height:1.5;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.tm-swatch{width:16px;flex-shrink:0;border-top:2px solid var(--dsw-alias-chart-messages);align-self:center}
.tm-reasoning .tm-swatch{border-top:2px dashed var(--dsw-alias-link)}
.tm-rate{font-size:16px;line-height:1.2;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--dsw-alias-chart-messages)}
.tm-reasoning .tm-rate{color:var(--dsw-alias-link)}
.tm-tool .tm-swatch{height:8px;border:0;background:var(--dsw-alias-chart-tools);opacity:.3}
.tm-tool .tm-rate{color:var(--dsw-alias-chart-tools)}
.tm-phase{flex:1 1 0;min-width:0;text-align:left;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tm-chart-scale{margin-top:3px;text-align:right;white-space:nowrap;display:flex;justify-content:flex-end;align-items:baseline;gap:6px;min-width:0}
.tm-scale-value{flex:none}
.tm-range-warning{min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:var(--dsw-alias-label-primary)}
.tm-chart{display:block;width:100%;height:74px;border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base)}
.tm-axis{display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,max-content) minmax(max-content,1fr);column-gap:4px;align-items:baseline;white-space:nowrap;font-size:9px;color:var(--dsw-alias-label-tertiary)}
.tm-axis-model{grid-column:2;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis}
.tm-axis-now{grid-column:3;text-align:right}
.tm-cardfoot{font-size:10px;color:var(--dsw-alias-label-secondary);margin-top:4px}
.tm-empty{padding:16px;color:var(--dsw-alias-label-secondary)}
.tm-footer{padding:8px 12px;border-top:1px solid var(--dsw-alias-border-l2);flex-shrink:0}
.tm-footer summary{cursor:pointer;color:var(--dsw-alias-label-secondary)}
.tm-help{max-height:160px;overflow:auto;font-size:11px;color:var(--dsw-alias-label-secondary);padding-top:6px}
.tm-help p{margin:0 0 6px}
.tm-stale .tm-grid{opacity:.55}
.tm-pill{width:auto;max-width:calc(100vw - 24px);flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px;padding:6px;border-radius:12px}
.tm-pill button{border:0}
.tm-pill strong{color:var(--dsw-alias-chart-messages);font-variant-numeric:tabular-nums}
.tm-warn{color:var(--dsw-alias-label-secondary)}
.tm-panel.tm-docked{position:relative;inset:auto;width:100%;max-width:none;height:100%;max-height:none;min-width:0;min-height:0;flex:1;border:0;border-radius:0;box-shadow:none;background:var(--dsw-alias-bg-base);container-type:inline-size}
.tm-docked .tm-body{flex:1;max-height:none}
.tm-docked .tm-grid{grid-template-columns:1fr}
@container(min-width:460px){.tm-docked .tm-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tm-panel.tm-embedded{position:static;width:100%;min-width:0;max-width:none;max-height:none;border:0;border-radius:0;box-shadow:none;background:transparent;overflow:visible}
.tm-embedded .tm-head{padding:0 0 6px}
.tm-embedded .tm-bar,.tm-embedded .tm-options,.tm-embedded .tm-status,.tm-embedded .tm-footer{padding-inline:0}
.tm-embedded .tm-body{overflow:visible;max-height:none;padding:0 0 8px}
.tm-embedded .tm-grid{grid-template-columns:minmax(0,1fr)}
.tm-panel.tm-embed-hint{position:fixed;inset:auto 12px 12px auto;width:max-content;max-width:min(340px,calc(100vw - 24px));padding:8px 10px;gap:6px}
.tm-embed-hint p{margin:0}
.tm-dock-recovery{padding:12px;display:flex;flex-direction:column;gap:10px;color:var(--dsw-alias-label-secondary)}
.tm-dock-recovery button{align-self:flex-start}
@media(max-width:480px){.tm-grid{grid-template-columns:1fr}
.tm-panel{width:320px}
.tm-pill{width:auto}
.tm-body{max-height:40vh}}
`;
    const storageKey = 'dsh.token-monitor.layout.v1';
    function readLayout() {
      // 保留旧 single；旧 dual、缺失或损坏的模式统一迁移为三曲线，不更换存储键。
      try { const value = JSON.parse(localStorage.getItem(storageKey) || '{}');
        return { collapsed: value.collapsed === true, position: Number.isFinite(value.x) && Number.isFinite(value.y) ? {x:value.x,y:value.y} : null, mode:value.mode === 'single' ? 'single' : 'triple', placement:['sidebar','embedded'].includes(value.placement) ? value.placement : 'floating', filter:value.filter === 'running' ? 'running' : 'all' };
      } catch { return { collapsed:false, position:null, mode:'triple', placement:'floating', filter:'all' }; }
    }
    // 保存布局及全部/运行中偏好；会话 id 和快照只在同一页面的共享状态中保留。
    function createMonitorState(initial, persist) {
      const filterPreference=initial.filter === 'running' ? 'running' : 'all';
      let state={...initial,filter:filterPreference,filterPreference,snapshot:null,health:'loading',freshAt:0,clock:Date.now(),navigationError:null};
      const listeners=new Set();
      return {
        getSnapshot:()=>state,
        subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
        patch(values){
          const previous=state;
          state={...state,...values};
          if(previous.placement!==state.placement)persist(state);
          for(const listener of listeners)listener();
        },
        set(key,value){
          const next=typeof value==='function'?value(state[key]):value;
          if(Object.is(state[key],next))return;
          state={...state,[key]:next};
          if(key==='filter'&&(next==='all'||next==='running'))state={...state,filterPreference:next};
          if(['position','collapsed','mode','placement','filter'].includes(key))persist(state);
          for(const listener of listeners)listener();
        },
      };
    }
    function persistLayout({position,collapsed,mode,placement,filterPreference}) {
      try { localStorage.setItem(storageKey,JSON.stringify({x:position?.x,y:position?.y,collapsed,mode,placement,filter:filterPreference === 'running' ? 'running' : 'all'})); } catch { /* 存储被禁用时仍可使用，但无法跨重载记忆。 */ }
    }
    // 会话面板是否存在由宿主决定。只认当前主会话的挂载，保留身份直到整个区块卸载。
    function createEmbedRegistry() {
      const views=new Map(),listeners=new Set();
      const notify=()=>{for(const listener of listeners)listener();};
      return {
        owner(sessionId){return views.get(sessionId)?.values().next().value;},
        subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
        mount(sessionId,token){
          if(!views.has(sessionId))views.set(sessionId,new Set());
          const tokens=views.get(sessionId);
          tokens.add(token);notify();
          return()=>{tokens.delete(token);if(!tokens.size)views.delete(sessionId);notify();};
        },
      };
    }
    function changePlacement(store,docks,placement,close) {
      docks.cancel();
      store.patch({placement,activeDock:null,dockRequest:null,dockFocusRequest:null,navigationError:null,
        placementFocus:(store.getSnapshot().placementFocus??0)+1,placementFocusAt:Date.now()});
      // 只关闭用户操作的监控标签，不折叠含终端等其它工具的整个右侧栏。
      close?.();
    }
    // 插件只拥有一个 poller；会话面板和侧栏不另建采样请求。
    function startMonitorFeed(connection,store,env) {
      let disposed=false,timer,controller;
      const schedule=()=>{env.clearTimeout(timer);if(!disposed)timer=env.setTimeout(poll,1000);};
      const poll=async()=>{
        if(disposed)return;
        const generation=connection.generation.getSnapshot();
        if(!generation){store.patch({health:'disconnected'});schedule();return;}
        if(env.isHidden()){schedule();return;}
        controller=new AbortController();
        const currentController=controller;
        const timeout=env.setTimeout(()=>currentController.abort(),4000);
        try{
          const result=await connection.rpc.call('/api','token-monitor/snapshot',{},currentController.signal);
          if(disposed||connection.generation.getSnapshot()!==generation)return;
          if(!result.ok||result.value?.version !== 2||!Array.isArray(result.value.rows))throw new Error('Invalid monitor snapshot');
          store.patch({snapshot:result.value,freshAt:env.now(),health:'connected'});
        }catch{
          if(!disposed)store.patch({health:connection.generation.getSnapshot()?'error':'disconnected'});
        }finally{env.clearTimeout(timeout);controller=null;schedule();}
      };
      const stop=connection.generation.subscribe(()=>{
        if(!connection.generation.getSnapshot()){controller?.abort();store.patch({health:'disconnected'});}
      });
      const onVisible=()=>{if(!env.isHidden()&&!controller){env.clearTimeout(timer);void poll();}};
      const stopVisible=env.onVisible(onVisible);
      void poll();
      const ageTimer=env.setInterval(()=>store.patch({clock:env.now()}),1000);
      return()=>{disposed=true;env.clearTimeout(timer);env.clearInterval(ageTimer);controller?.abort();stop();stopVisible();};
    }
    // 纯展示协调器：所有会话/分栏竞争同一份正文，隐藏或恢复挂载不改变悬浮偏好。
    function createDockCoordinator(store,initialRevision=()=>0,isTargetAvailable=()=>true) {
      const views=new Map(),navigations=new WeakMap();
      let pending=null;
      const choose=preferred=>{
        const state=store.getSnapshot();
        if(state.placement!=='sidebar')return;
        const target=pending&&[...views.keys()].find(token=>{
          const info=views.get(token);
          return info.tab.visible&&info.sessionId===pending.sessionId&&
            (!pending.tabId||info.tab.id===pending.tabId)&&(!pending.paneId||info.panel.id===pending.paneId);
        });
        const active=views.get(state.activeDock)?.tab.visible?state.activeDock:undefined;
        const next=target??(pending?active:preferred??active)??[...views.keys()].find(token=>views.get(token).tab.visible)??null;
        if(target)pending=null;
        if(next!==state.activeDock)store.patch({activeDock:next});
      };
      return {
        views,
        update(token,info){
          // 合并或关闭后的旧 Body 可能尚未卸载，不让已消失的页签重新接管。
          if(!isTargetAvailable({sessionId:info.sessionId,tabId:info.tab.id})){
            views.delete(token);choose();return;
          }
          views.set(token,info);
          const previous=navigations.get(token),revision=info.tab.navigation.revision;
          navigations.set(token,revision);
          const fresh=previous===undefined?revision>initialRevision(info.sessionId,info.tab.id):previous!==revision;
          if(info.tab.visible&&fresh){
            // 新导航可取代已关闭或其它会话的旧请求；仍有效的停靠/合并请求优先。
            const current=store.getSnapshot();
            const obsolete=[pending,current.dockRequest].filter(target=>target?.tabId&&
              (target.sessionId!==info.sessionId||!isTargetAvailable(target)));
            if(obsolete.length){
              const patch={};
              const matches=target=>obsolete.some(old=>target?.sessionId===old.sessionId&&target?.tabId===old.tabId);
              if(matches(pending))pending=null;
              if(matches(current.dockRequest))patch.dockRequest=null;
              if(matches(current.dockFocusRequest))patch.dockFocusRequest=null;
              store.patch(patch);
            }
            const explicit=!!pending||!!store.getSnapshot().dockRequest;
            store.set('placement','sidebar');choose(token);
            if(!explicit&&store.getSnapshot().activeDock===token){
              store.patch({dockFocusRequest:{sessionId:info.sessionId,tabId:info.tab.id},navigationError:null});
            }
          }else choose();
        },
        request(target){pending=target;store.set('placement','sidebar');choose();store.patch({navigationError:null});},
        remove(token){views.delete(token);choose();},
        claim(token){pending=null;store.set('placement','sidebar');choose(token);store.patch({navigationError:null});},
        cancel(){pending=null;},
        clear(){pending=null;views.clear();},
      };
    }
    // 宿主停靠时可能合并同类页，必须使用合并后的实际 id，不能继续聚焦旧页。
    function openMonitorDock(sidebar,views,kind) {
      const sessionId=sidebar.mounted.getSnapshot();
      if(!sessionId)throw new Error('No mounted Session');
      const existing=sidebar.tabsIn(sessionId).find(tab=>tab.kind===kind);
      const view=existing&&[...views.values()].find(info=>info.sessionId===sessionId&&info.tab.id===existing.id);
      let tabId,deferred=false;
      if(existing){
        if(!sidebar.isExpanded())sidebar.toggleExpanded();
        if(view?.panel.isFloating){
          sidebar.dock(view.panel.id);
          const active=sidebar.active();
          if(active?.kind!==kind)throw new Error('Monitor docking did not select a monitor');
          tabId=active.id;
        }else{
          sidebar.focus(existing.id);tabId=existing.id;deferred=!view;
        }
      }else{
        sidebar.openTab(kind);
        const active=sidebar.active();
        if(active?.kind!==kind)throw new Error('Monitor opening did not select a monitor');
        tabId=active.id;
      }
      return {sessionId,tabId,deferred};
    }
    const number = value => value == null ? '—' : value.toFixed(1);
    const cumulativeFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
    const cumulativeText = value => Number.isFinite(value) && value >= 0 ? cumulativeFormatter.format(value) : null;
    // 只把此前的思考「未观测」改为占位零；过期或尚无完整秒仍显示破折号。
    function metricText(value, stale, reasoningUnknown = false) {
      if (stale) return '—';
      if (reasoningUnknown) return '≈ '+number(0);
      return value === null ? '—' : '≈ '+number(value);
    }

    // 模式不改变筛选依据；未知不能当成零，运行中即使暂时全零也保留。
    function retainInRunning(row) {
      return row.running || row.samples.length !== 60 || !row.samples.every(value => value === 0);
    }
    // 单图显示合计、三图拆成独立通道；仍按合计峰值选档，切换不改变纵轴或超量程判断。
    function chartPeak(row) {
      return row.peak;
    }
    const chartScaleSteps = Object.freeze([10,20,30,40,50,60,80,100,200,300,400,500,600,800,1000,2000]);
    function chartScale(row) {
      const peak=chartPeak(row);
      return chartScaleSteps.find(step=>peak<=step) ?? chartScaleSteps[chartScaleSteps.length-1];
    }
    function chartOverRange(row) {
      return chartPeak(row)>chartScaleSteps[chartScaleSteps.length-1];
    }

    // 先给首段与末段各留 3 秒；迭代结束直接跳回起点，不做反向动画。
    function titleScrollPlan(viewportWidth,textWidth) {
      if(!Number.isFinite(viewportWidth)||!Number.isFinite(textWidth)||viewportWidth<=0||textWidth<=viewportWidth)return null;
      const distance=Math.ceil(textWidth-viewportWidth);
      const duration=6000+distance/28*1000;
      const start='translateX(0px)',end=`translateX(-${distance}px)`;
      return {keyframes:[{transform:start,offset:0},{transform:start,offset:3000/duration},
        {transform:end,offset:(duration-3000)/duration},{transform:end,offset:1}],
        options:{duration,iterations:Infinity,easing:'linear'}};
    }
    // 只接收测量/动画端口，不按每秒快照重建；后台隐藏时暂停，卸载统一清理。
    function startTitleScroll(env) {
      let animation=null,signature,disposed=false;
      const sync=()=>{
        if(!animation)return;
        if(env.isHidden())animation.pause();else animation.play();
      };
      const update=()=>{
        if(disposed)return;
        const {width,textWidth}=env.measure();
        const overflow=width>0&&textWidth>width;
        const plan=overflow&&!env.isReduced()?titleScrollPlan(width,textWidth):null;
        const next=plan?plan.options.duration:0;
        if(next!==signature){
          signature=next;animation?.cancel();animation=null;
          if(plan)animation=env.animate(plan.keyframes,plan.options);
          sync();
        }
        env.onState({scrolling:!!animation});
      };
      const stopResize=env.onResize(update),stopReduced=env.onReduced(update),stopVisible=env.onVisible(sync);
      update();
      return {
        dispose(){disposed=true;stopResize();stopReduced();stopVisible();animation?.cancel();animation=null;},
      };
    }

    function graphPaths(samples, max) {
      let line = '', segment = [];
      const flush = () => {
        if (!segment.length) return;
        const points = segment.map(([x,y]) => `${x.toFixed(2)},${y.toFixed(2)}`);
        // 直线连接相邻秒；合计保留未知断口，正文和思考用补零后的绘图副本。
        if (segment.length === 1) line += `M${points[0]} h0.01 `;
        else line += `M${points.join(' L')} `;
        segment = [];
      };
      samples.forEach((value,index) => {
        if (value === null) { flush(); return; }
        segment.push([index / 59 * 240, 72 - Math.min(value / max,1) * 70]);
      });
      flush();
      return line;
    }

    // 正文和思考仅在绘图副本中补零，不改样本或速率数字。
    function zeroFilledGraphPath(samples, max) {
      return graphPaths(samples.map(value => value === null ? 0 : value), max);
    }

    // 工具面积逐段闭合到零轴，未知秒断开；孤立样本只用窄标记，避免跨未知区间造数据。
    function toolAreaPath(samples, max) {
      let area = '', segment = [];
      const flush = () => {
        if (!segment.length) return;
        if (segment.length === 1) {
          const [x,y] = segment[0];
          const left = Math.max(0,x-0.5).toFixed(2), right = Math.min(240,x+0.5).toFixed(2);
          if (y < 72) area += `M${left},72.00 L${left},${y.toFixed(2)} L${right},${y.toFixed(2)} L${right},72.00 Z `;
        } else {
          const points = segment.map(([x,y]) => `${x.toFixed(2)},${y.toFixed(2)}`);
          area += `M${segment[0][0].toFixed(2)},72.00 L${points.join(' L')} L${segment.at(-1)[0].toFixed(2)},72.00 Z `;
        }
        segment = [];
      };
      samples.forEach((value,index) => {
        if (value === null) { flush(); return; }
        segment.push([index / 59 * 240, 72 - Math.min(value / max,1) * 70]);
      });
      flush();
      return area;
    }

    return {
      inject: ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(namespace, dictionaries));
        const t = ctx.locale.bind(namespace);
        const kind='local-token-monitor';
        const store=createMonitorState(readLayout(),persistLayout);
        const embeds=createEmbedRegistry();
        const subscribeLocale=listener=>ctx.locale.subscribe(listener);
        const getLocale=()=>ctx.locale.getSnapshot();
        const subscribeMounted=listener=>ctx.sidebarRight.mounted.subscribe(listener);
        const getMounted=()=>ctx.sidebarRight.mounted.getSnapshot();
        const useMounted=()=>React.useSyncExternalStore(subscribeMounted,getMounted);
        const getPlacement=()=>store.getSnapshot().placement;
        const getPlacementFocus=()=>store.getSnapshot().placementFocus;
        const usePlacement=()=>React.useSyncExternalStore(store.subscribe,getPlacement);
        let focusHandled=0,hintFocusHandled=0;
        const initialTabs=new Map(ctx.sidebarRight.openTabs.getSnapshot().filter(tab=>tab.kind===kind).map(tab=>{
          let revision=0;
          try{revision=ctx.sidebarRight.tabDomain.occurrence(tab.sessionId,{id:tab.tabId}).navigation.getSnapshot().revision;}
          catch{ /* 尚未挂载的持久标签初始 revision 为 0。 */ }
          return[JSON.stringify([tab.sessionId,tab.tabId]),revision];
        }));
        const docks=createDockCoordinator(store,
          (sessionId,tabId)=>initialTabs.get(JSON.stringify([sessionId,tabId]))??0,
          target=>ctx.sidebarRight.tabsIn(target.sessionId).some(tab=>tab.kind===kind&&tab.id===target.tabId));
        const dockViews=docks.views;
        ctx.effect(()=>startMonitorFeed(ctx.connection,store,{
          now:Date.now,isHidden:()=>document.hidden,
          setTimeout:(fn,ms)=>window.setTimeout(fn,ms),clearTimeout:id=>window.clearTimeout(id),
          setInterval:(fn,ms)=>window.setInterval(fn,ms),clearInterval:id=>window.clearInterval(id),
          onVisible(listener){document.addEventListener('visibilitychange',listener);return()=>document.removeEventListener('visibilitychange',listener);},
        }));
        ctx.effect(()=>()=>{docks.clear();});
        function openDock() {
          if(!getMounted()){store.patch({navigationError:'dockUnavailable'});return false;}
          try{
            const {sessionId,tabId,deferred}=openMonitorDock(ctx.sidebarRight,dockViews,kind);
            docks.request({sessionId,tabId});
            store.patch({dockFocusRequest:{sessionId,tabId},dockRequest:deferred?{sessionId,tabId}:null});
            return true;
          }catch{store.patch({navigationError:'dockFailed'});return false;}
        }
        function floatMonitor(close) {
          changePlacement(store,docks,'floating',close);
        }
        function embedMonitor(close) {
          if(!getMounted()){store.patch({navigationError:'embedUnavailable'});return;}
          changePlacement(store,docks,'embedded',close);
        }
        function EmbeddedBody({sessionId,dismissOverlay}) {
          const mounted=useMounted(),placement=usePlacement();
          const enabled=placement==='embedded'&&mounted===sessionId;
          const token=React.useRef({}).current;
          const probe=React.useRef(null);
          const [checked,setChecked]=React.useState(false);
          const getOwner=React.useCallback(()=>embeds.owner(sessionId),[sessionId]);
          const owner=React.useSyncExternalStore(embeds.subscribe,getOwner);
          React.useLayoutEffect(()=>{
            if(!enabled){setChecked(false);return;}
            setChecked(true);
            // 宿主 slot 不传会话实例类型；同 id 的嵌套对话不能抢占主会话的区块。
            if(probe.current?.closest('[data-conversation-content]')?.dataset.conversationVariant==='embedded')return;
            return embeds.mount(sessionId,token);
          },[enabled,sessionId,token]);
          if(!enabled)return null;
          if(!checked)return h('span',{hidden:true,ref:probe});
          if(owner!==token)return null;
          return h(Monitor,{embedded:true,dismissOverlay});
        }
        function Overlay() {
          const placement=usePlacement(),mounted=useMounted();
          const getOwner=React.useCallback(()=>embeds.owner(mounted),[mounted]);
          const owner=React.useSyncExternalStore(embeds.subscribe,getOwner);
          if(placement==='floating')return h(Monitor);
          if(placement==='embedded'&&!owner)return h(EmbedHint,{mounted});
          return null;
        }
        function EmbedHint({mounted}) {
          React.useSyncExternalStore(subscribeLocale,getLocale);
          const request=React.useSyncExternalStore(store.subscribe,getPlacementFocus);
          const button=React.useRef(null);
          const hintId=React.useId();
          React.useLayoutEffect(()=>{
            if(request&&request!==hintFocusHandled&&request!==focusHandled&&Date.now()-store.getSnapshot().placementFocusAt<1000){
              button.current?.focus({preventScroll:true});hintFocusHandled=request;
            }
          },[request]);
          return h('aside',{className:'tm-panel tm-embed-hint','aria-label':t('title')},h('style',null,css),
            h('p',{id:hintId},t(mounted?'embedHidden':'embedNoSession')),
            h('button',{ref:button,type:'button','aria-describedby':hintId,onClick:()=>floatMonitor()},t('undock')));
        }
        function DockBody({useTabInfo,sessionId}) {
          const info=useTabInfo();
          const state=React.useSyncExternalStore(store.subscribe,store.getSnapshot);
          const mounted=useMounted();
          React.useSyncExternalStore(subscribeLocale,getLocale);
          const token=info.tab.signal;
          React.useLayoutEffect(()=>{
            const pending=state.dockRequest;
            if(!pending||pending.sessionId!==sessionId||pending.tabId!==info.tab.id||!info.tab.visible||ctx.sidebarRight.mounted.getSnapshot()!==sessionId)return;
            try{
              if(info.panel.isFloating)ctx.sidebarRight.dock(info.panel.id);
              const active=ctx.sidebarRight.active();
              if(active?.kind!==kind)throw new Error('Monitor docking did not select a monitor');
              const tabId=active.id;
              docks.request({sessionId,tabId});store.patch({dockRequest:null,dockFocusRequest:{sessionId,tabId}});
            }catch{docks.cancel();store.set('placement','floating');store.patch({dockRequest:null,navigationError:'dockFailed'});}
          },[state.dockRequest,token,sessionId,info.tab.visible,info.panel.id,info.panel.isFloating]);
          React.useLayoutEffect(()=>{docks.update(token,{...info,sessionId});},
            [token,info.tab.visible,info.tab.navigation.revision,info.panel.id,info.panel.isFloating,sessionId,state.placement,state.activeDock]);
          React.useLayoutEffect(()=>()=>{docks.remove(token);},[token]);
          if(!info.tab.visible)return null;
          if(state.placement==='sidebar'&&state.activeDock===token)return h(Monitor,{docked:true,tabInfo:{...info,sessionId}});
          return h('aside',{className:'tm-panel tm-docked','aria-label':t('title')},h('style',null,css),
            h('div',{className:'tm-dock-recovery'},h('strong',null,t('title')),h('span',null,t('elsewhere')),
              h('button',{onClick:()=>{docks.claim(token);store.patch({dockFocusRequest:{sessionId,tabId:info.tab.id}});}},t('useHere')),
              h('div',{className:'tm-place-row'},
                h('button',{type:'button',onClick:()=>floatMonitor(info.tab.actions.close)},t('undock')),
                h('button',{type:'button',onClick:()=>embedMonitor(info.tab.actions.close),disabled:!mounted,title:t(mounted?'placementHelp':'embedUnavailable')},t('embed')))));
        }
        // 组件类型稳定，快照每秒刷新但同名标题的动画状态不重置。
        function ScrollingTitle({text,tooltip}) {
          const root=React.useRef(null),label=React.useRef(null),measure=React.useRef(null);
          const [scrolling,setScrolling]=React.useState(false);
          React.useLayoutEffect(()=>{
            const element=root.current,textElement=label.current,measureElement=measure.current;
            const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
            const current=startTitleScroll({
              measure:()=>({width:element.getBoundingClientRect().width,textWidth:measureElement.getBoundingClientRect().width}),
              isReduced:()=>reduced.matches||typeof textElement.animate!=='function',isHidden:()=>document.hidden,
              animate:(frames,options)=>textElement.animate(frames,options),
              onState:next=>setScrolling(next.scrolling),
              onResize(listener){const observer=new ResizeObserver(listener);observer.observe(element);observer.observe(measureElement);return()=>observer.disconnect();},
              onReduced(listener){reduced.addEventListener('change',listener);return()=>reduced.removeEventListener('change',listener);},
              onVisible(listener){document.addEventListener('visibilitychange',listener);return()=>document.removeEventListener('visibilitychange',listener);},
            });
            return()=>current.dispose();
          },[text]);
          return h('div',{ref:root,className:'tm-name',title:tooltip,'data-scrolling':scrolling},
            h('span',{ref:measure,className:'tm-name-measure','aria-hidden':true},text),
            h('span',{className:'tm-name-viewport'},h('span',{ref:label,className:'tm-name-text',style:scrolling?{display:'inline-block'}:undefined},text)));
        }
        function Monitor({docked=false,embedded=false,tabInfo=null,dismissOverlay}={}) {
          React.useSyncExternalStore(subscribeLocale, getLocale);
          const state=React.useSyncExternalStore(store.subscribe,store.getSnapshot);
          const {collapsed,position,mode,filter,snapshot,health,freshAt,clock,placement,navigationError}=state;
          const setCollapsed=value=>store.set('collapsed',value);
          const setPosition=value=>store.set('position',value);
          const setMode=value=>store.set('mode',value);
          const setFilter=value=>store.set('filter',value);
          const mounted=useMounted(),floating=!docked&&!embedded;
          const panel = React.useRef(null);
          const drag = React.useRef(null);
          const clamp = React.useCallback(value => {
            const rect = panel.current?.getBoundingClientRect();
            if (!rect) return value;
            const clearance = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dsh-frame-top-clearance')) || 0;
            return {x:Math.max(12,Math.min(value.x,window.innerWidth-rect.width-12)),y:Math.max(clearance+12,Math.min(value.y,window.innerHeight-rect.height-12))};
          }, []);
          React.useLayoutEffect(() => {
            if(!floating||placement!=='floating')return;
            const update = () => setPosition(value => clamp(value ?? {x:window.innerWidth-446,y:window.innerHeight-480}));
            update();
            const observer = new ResizeObserver(update);
            if (panel.current) observer.observe(panel.current);
            window.addEventListener('resize',update);
            return () => { observer.disconnect(); window.removeEventListener('resize',update); };
          },[clamp,collapsed,floating,placement]);
          React.useLayoutEffect(()=>{
            const request=state.placementFocus;
            if(!request||request===focusHandled||docked||placement!==(embedded?'embedded':'floating'))return;
            focusHandled=request;
            // 只在本次显式切换时交接焦点，之后切换会话或打开面板不抢焦点。
            if(Date.now()-state.placementFocusAt>=1000)return;
            let target=panel.current?.querySelector(embedded?'select':'button');
            // 会话面板有自己的滚动，传入焦点时允许宿主把筛选控件滚进视口。
            // 已折叠时保留宿主记忆，把焦点交给当前区块的原生展开按钮。
            if(embedded&&!target?.getClientRects().length){
              target=panel.current?.closest('[data-session-panel-section="local-token-monitor"]')?.querySelector('[data-section-collapse]');
            }
            if(target?.getClientRects().length)target.focus({preventScroll:!embedded});
          },[docked,embedded,placement,state.placementFocus,state.placementFocusAt]);
          React.useLayoutEffect(()=>{
            const pending=state.dockFocusRequest;
            if(docked&&pending?.sessionId===tabInfo.sessionId&&(!pending.tabId||pending.tabId===tabInfo.tab.id)&&(!pending.paneId||pending.paneId===tabInfo.panel.id)){
              panel.current?.querySelector('select')?.focus();store.patch({dockFocusRequest:null});
            }
          },[docked,tabInfo?.sessionId,tabInfo?.tab.id,state.dockFocusRequest]);
          const reset = () => setPosition(clamp({x:window.innerWidth-(panel.current?.offsetWidth ?? 430)-16,y:80}));
          const moveProps = {
            title:t('move'),'aria-label':t('move'),className:'tm-move',
            onPointerDown:event => { if(event.button!==0) return; const rect=panel.current.getBoundingClientRect(); drag.current={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top}; event.currentTarget.setPointerCapture(event.pointerId); },
            onPointerMove:event => { if(!drag.current) return; const d=drag.current; setPosition(clamp({x:d.left+event.clientX-d.x,y:d.top+event.clientY-d.y})); },
            onPointerUp:() => {drag.current=null;},onPointerCancel:()=>{drag.current=null;},onLostPointerCapture:()=>{drag.current=null;},
            onKeyDown:event => {
              const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
              if(event.key==='Home'){event.preventDefault();reset();return;}
              if(!delta) return; event.preventDefault(); setPosition(value=>clamp({x:(value?.x??12)+delta[0],y:(value?.y??80)+delta[1]}));
            },
          };
          const dockButton=h('button',{type:'button',onClick:()=>{if(openDock())dismissOverlay?.();},disabled:!mounted,title:t(mounted?'placementHelp':'dockUnavailable'),'aria-label':t('dock')},t('dock'));
          const embedButton=h('button',{type:'button',onClick:()=>embedMonitor(tabInfo?.tab.actions.close),disabled:!mounted,title:t(mounted?'placementHelp':'embedUnavailable')},t('embed'));
          const floatButton=h('button',{type:'button',onClick:()=>{floatMonitor(tabInfo?.tab.actions.close);dismissOverlay?.();},title:t('placementHelp')},t('undock'));
          const rows=snapshot?.rows??[];
          const live=rows.filter(row=>row.running).length;
          const stale=health!=='connected'||clock-freshAt>3500;
          const total=rows.some(row=>row.rate!==null) ? rows.reduce((sum,row)=>sum+(row.rate??0),0) : null;
          const visible=rows.filter(row=>filter==='all'||(filter==='running'?retainInRunning(row):row.id===filter));
          const retained=filter==='running'?visible.filter(row=>!row.running).length:0;
          const triple=mode==='triple';
          const style=floating?{left:position?.x??16,top:position?.y??80}:undefined;
          const statusText=t(stale&&health==='connected'?'stale':health);
          const card=row=>{
            const scale=chartScale(row);
            const overRange=chartOverRange(row);
            const rangeHelp=overRange?', '+t('overRangeHelp'):'';
            const reasoningPath=zeroFilledGraphPath(row.reasoningSamples,scale);
            const totalPath=graphPaths(row.samples,scale);
            const textPath=zeroFilledGraphPath(row.textSamples,scale);
            // v2 为兼容扩展；旧 Host 未给工具字段时保持未知，不把遗漏的数据伪装成零。
            const toolPath=toolAreaPath(row.toolSamples??Array(60).fill(null),scale);
            const reasoningUnknown=row.reasoningRate===null&&row.reasoningState==='unobserved'&&row.rate!==null;
            const metric=(key,value,channel='total')=>{
              const isReasoning=channel==='reasoning';
              const count=channel==='total'?null:cumulativeText(row.cumulative?.[channel]);
              return h('div',{className:'tm-channel tm-'+channel,title:t(channel+'Help')},
                h('span',{className:'tm-channel-label'},h('span',{className:'tm-swatch','aria-hidden':true}),h('span',null,t(key))),
                h('span',{className:'tm-channel-values'},
                  count===null?null:h('span',{className:'tm-cumulative',title:t('cumulativeLabel')+': '+count},count),
                  h('span',{className:'tm-rate','aria-label':!stale&&isReasoning&&reasoningUnknown?t('reasoningZeroHelp'):undefined},
                    metricText(value,stale,isReasoning&&reasoningUnknown))));
            };
            const title=(row.title||t('unnamed'))+' · '+row.id.slice(-6);
            const phase=t(row.status);
            return h('section',{className:'tm-card',key:row.id,'aria-label':title},
              h(ScrollingTitle,{text:title,tooltip:(row.title||t('unnamed'))+'\n'+row.id}),
              triple?h(React.Fragment,null,metric('textRate',row.textRate,'text'),metric('reasoningRate',row.reasoningRate,'reasoning'),metric('toolRate',row.toolRate??null,'tool')):metric('total',row.rate),
              h('div',{className:'tm-chart-scale'},
                h('span',{className:'tm-phase',title:phase},phase),
                overRange?h('span',{className:'tm-range-warning',title:t('overRangeHelp')},t('overRange')):null,
                h('span',{className:'tm-scale-value',title:t('scaleMax')+': '+scale+' tokens/s'+rangeHelp},scale+' tokens/s')),
              h('svg',{className:'tm-chart',viewBox:'0 0 240 74',preserveAspectRatio:'none',role:'img','aria-label':t(triple?'graph':'graphSingle')+', '+t('scaleMax')+' '+scale+' tokens/s, '+t('peak')+' '+number(chartPeak(row))+rangeHelp},
                h('path',{d:'M0 18.5H240 M0 37H240 M0 55.5H240 M40 0V74 M80 0V74 M120 0V74 M160 0V74 M200 0V74',stroke:'var(--dsw-alias-border-l2)',strokeWidth:0.7,fill:'none'}),
                // SVG 后绘制的图形覆盖先绘制的图形：工具面积 → 思考虚线 → 正文实线。
                triple?h('path',{d:toolPath,fill:'var(--dsw-alias-chart-tools)',fillOpacity:0.3,stroke:'none'}):null,
                triple?h('path',{d:reasoningPath,stroke:'var(--dsw-alias-link)',strokeWidth:1.5,strokeDasharray:'4 3',strokeLinecap:'round',fill:'none',vectorEffect:'non-scaling-stroke'}):null,
                h('path',{d:triple?textPath:totalPath,stroke:'var(--dsw-alias-chart-messages)',strokeWidth:1.5,strokeLinecap:'round',fill:'none',vectorEffect:'non-scaling-stroke'})),
              h('div',{className:'tm-axis'},
                h('span',null,t('seconds')),
                row.model?h('span',{className:'tm-axis-model',title:row.model},row.model):null,
                h('span',{className:'tm-axis-now'},t('now'))),
              row.outcome==='abandoned'?h('div',{className:'tm-cardfoot'},t('abandoned')):null);
          };
          if(collapsed&&floating) return h('aside',{ref:panel,className:'tm-panel tm-pill',style,'aria-label':t('title')},
            h('style',null,css),h('button',moveProps,'⠿'),
            h('button',{onClick:()=>setCollapsed(false),title:t('expand'),'aria-label':t('expand')},t('title')+' · '+live+' '+t('active')+' · '+t('total')+' ',h('strong',null,stale?'—':'≈ '+number(total)), ' tokens/s'),
            dockButton,embedButton,h('button',{onClick:reset,title:t('resetTitle'),'aria-label':t('resetTitle')},'↺'));
          return h('aside',{ref:panel,className:'tm-panel'+(docked?' tm-docked':embedded?' tm-embedded':'')+(stale?' tm-stale':''),style,'aria-label':t('title')},
            h('style',null,css),
            h('header',{className:'tm-head'},floating?h('button',moveProps,'⠿'):null,h('div',{className:'tm-heading'},!embedded?h('div',{className:'tm-title'},t('title')):null,h('div',{className:'tm-muted'},t(triple?'subtitleTriple':'subtitleSingle'))),
              floating?h('button',{onClick:reset,title:t('resetTitle')},t('reset')):null,
              floating?h('button',{onClick:()=>setCollapsed(true),title:t('collapse'),'aria-label':t('collapse')},'−'):null,
              h('div',{className:'tm-place-row'},floating?null:floatButton,docked?null:dockButton,embedded?null:embedButton)),
            h('div',{className:'tm-status',title:t('scope')},h('span',{role:'status'},statusText), ' · '+rows.length+' '+t('count')+' · '+live+' '+t('active'), retained>0?' · '+retained+' '+t('retained'):null),
            navigationError?h('div',{className:'tm-status',role:'alert'},t(navigationError)):null,
            h('div',{className:'tm-bar'},h('select',{value:filter,onChange:event=>setFilter(event.target.value),'aria-label':t('session'),title:t('filterHelp')},
              h('option',{value:'all'},t('all')),h('option',{value:'running'},t('running')),
              rows.map(row=>h('option',{key:row.id,value:row.id},(row.title||t('unnamed'))+' · '+row.id.slice(-6))))),
            h('div',{className:'tm-options'},
              h('button',{type:'button',className:'tm-mode',role:'switch','aria-checked':triple,'aria-label':t('tripleMode'),title:t('modeHelp'),onClick:()=>setMode(value=>value==='triple'?'single':'triple')},
                h('span',{className:'tm-switch-track','aria-hidden':true},h('span',{className:'tm-switch-thumb'})),t(triple?'modeTriple':'modeSingle'))),
            h('div',{className:'tm-body'},
              visible.length?h('div',{className:'tm-grid'},visible.map(card)):h('div',{className:'tm-empty'},t(rows.length?'emptyFilter':'empty'))),
            h('footer',{className:'tm-footer'},h('details',null,h('summary',null,t('details')),h('div',{className:'tm-help'},h('p',null,t(triple?'channels':'singleHelp')),h('p',null,t('timeHelp')),triple?h('p',null,t('reasoningNotice')):null,h('p',null,t('reasoningHelp')),h('p',null,t('scaleHelp')),h('p',null,t('runningHelp')),h('p',null,t('filterHelp')),h('p',null,t('metric')),h('p',null,t('accuracy')),h('p',null,t('scope')),h('p',null,t('limit'))))));
        }
        ctx.effect(()=>ctx.sidebarRightTabs.register({id:namespace,kind,title:()=>t('title'),
          guide:[{id:'monitor',order:45,title:()=>t('title'),description:()=>t('dockDescription'),icon:MonitorGuideIcon}]}));
        // 不接管引导卡片：复用宿主原生的整行尺寸、图标列与键盘行为。
        ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:namespace},DockBody));
        ctx.slots.inject('conversation.session.panel.section',()=>ctx.slots.register({
          name:'conversation.session.panel.section',id:kind,order:310,label:()=>t('title'),
        },EmbeddedBody));
        ctx.slots.inject('shell.overlay',()=>ctx.slots.register({name:'shell.overlay',id:'local-token-monitor',order:80},Overlay));
      },
    };
  },
});
