import test from 'node:test';
import assert from 'node:assert/strict';
import { TokenMonitor, estimateText } from '../core.js';

function fixture(options={}) {
  let time=100000;
  const monitor=new TokenMonitor({now:()=>time,...options});
  const agent={id:'session-a',status:'running'};
  let index=0;
  const start=(id='a')=>{index=0;monitor.frame(agent,{type:'start',attemptId:id,revision:1});};
  const chunk=(value,id='a',override={})=>monitor.frame(agent,{type:'chunk',attemptId:id,revision:2,index:index++,time,chunk:value,...override});
  return {monitor,agent,start,chunk,setTime:value=>{time=value;},row:()=>monitor.snapshot().rows[0]};
}

test('估算可累加，不因 SSE 分片数量改变结果',()=>{
  assert.equal(estimateText('中文abcd'),3);
  assert.equal(estimateText('a')+estimateText('bcd'),estimateText('abcd'));
});

test('显示上一完整秒；未观测历史为空，usage 不产生假峰值',()=>{
  const f=fixture(); f.start();
  f.chunk({type:'text-delta',index:0,text:'abcd'});
  f.chunk({type:'reasoning-delta',index:1,text:'中文'});
  f.chunk({type:'block-end',index:0,block:{type:'text',text:'abcd'}});
  f.setTime(101000);
  assert.equal(f.row().rate,3);
  assert.equal(f.row().samples.filter(v=>v===null).length,59);
  f.chunk({type:'usage',usage:{outputTokens:999}});
  f.setTime(102000);f.monitor.tick();
  assert.equal(f.row().rate,0);
  assert.equal(f.row().providerOutput,999);
  assert.equal(f.row().peak,3);
});

test('同一 frame 去重，工具名重复不重复累计',()=>{
  const f=fixture(); f.start();
  f.chunk({type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcd'});
  f.chunk({type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcd'},'a',{index:0});
  f.chunk({type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcd'});
  f.setTime(101000);
  const row=f.row();
  assert.deepEqual([row.rate,row.toolRate,row.toolPeak,row.textRate,row.reasoningRate],[3,3,3,0,null]);
});

test('结束尝试、重试与 late chunk 不混账',()=>{
  const f=fixture();f.start();f.chunk({type:'text-delta',index:0,text:'abcd'});
  f.chunk({type:'tool-call-delta',index:1,name:'tool',argumentsDelta:'abcd'});
  f.monitor.frame(f.agent,{type:'end',attemptId:'a',outcome:{kind:'abandoned'}});
  assert.equal(f.row().attemptEstimate,3);
  f.start('b');f.chunk({type:'text-delta',index:0,text:'abcd'},'b');
  f.chunk({type:'tool-call-delta',index:1,name:'tool',argumentsDelta:'abcd'},'b');
  f.chunk({type:'text-delta',index:0,text:'错误'},'a');
  f.chunk({type:'tool-call-delta',index:1,name:'旧工具',argumentsDelta:'错误'},'a');
  f.setTime(101000);
  assert.deepEqual([f.row().rate,f.row().textRate,f.row().toolRate],[6,2,4]);
  assert.equal(f.row().providerOutput,null);
});

test('会话累计按通道保留已接收增量，跨尝试、滚动窗口、卸载及同会话重新加载',()=>{
  const f=fixture();f.start();
  assert.deepEqual(f.row().cumulative,{text:0,reasoning:0,tool:0});
  f.chunk({type:'text-delta',index:0,text:'a'});
  f.chunk({type:'reasoning-delta',index:1,text:'中文'});
  f.chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'abc'});
  const first=f.row();
  assert.equal(first.rate,null);
  assert.deepEqual(first.cumulative,{text:0.25,reasoning:2,tool:1.75});
  f.monitor.frame(f.agent,{type:'end',attemptId:'a',outcome:{kind:'abandoned'}});
  f.setTime(161000);f.monitor.tick();f.start('b');
  f.chunk({type:'text-delta',index:0,text:'abc'},'b');
  f.chunk({type:'usage',usage:{outputTokens:999,reasoningTokens:888}},'b');
  f.chunk({type:'text-delta',index:0,text:'迟到'},'a');
  f.setTime(162000);
  f.monitor.detach(f.agent);
  assert.deepEqual(f.row().cumulative,{text:1,reasoning:2,tool:1.75});
  assert.deepEqual(first.cumulative,{text:0.25,reasoning:2,tool:1.75});
  const replacement={id:f.agent.id,status:'idle'};
  f.monitor.attach(replacement);
  f.monitor.attach({id:'other',status:'idle'});
  assert.deepEqual(f.row().cumulative,{text:1,reasoning:2,tool:1.75});
  assert.deepEqual(f.monitor.snapshot().rows[1].cumulative,{text:0,reasoning:0,tool:0});
});

test('Host 暂停形成缺口，滚动存储有界',()=>{
  const f=fixture();f.start();f.setTime(110000);
  assert.equal(f.row().rate,null);
  for(let i=111;i<200;i++){f.setTime(i*1000);f.monitor.tick();f.chunk({type:'text-delta',index:0,text:'abcd'});}
  assert.ok(f.monitor.rows.get('session-a').buckets.size<=63);
  assert.equal(f.row().samples.length,60);
});

test('同 id 替换后旧 disposed 不影响新 Agent',()=>{
  const f=fixture();f.start();
  const replacement={id:f.agent.id,status:'running'};
  f.monitor.attach(replacement,'新会话');f.monitor.detach(f.agent);
  assert.equal(f.row().running,true);
  assert.equal(f.row().loaded,true);
});

test('卸载释放 Agent 引用，并拒绝其迟到事件复活',()=>{
  const f=fixture();f.start();f.monitor.detach(f.agent);
  assert.equal(f.monitor.rows.get(f.agent.id).agent,null);
  assert.equal(f.monitor.attach(f.agent),undefined);
  assert.equal(f.row().loaded,false);
});

test('替换后的旧 Agent 迟到状态不覆盖当前对象',()=>{
  const f=fixture();f.start();
  const replacement={id:f.agent.id,status:'running'};
  f.monitor.attach(replacement);
  f.monitor.status(f.agent,'idle');
  assert.equal(f.row().running,true);
  assert.equal(f.monitor.rows.get(f.agent.id).agent.deref(),replacement);
});

test('已关闭工具块立即回收；未关闭块的名称去重状态有上限',()=>{
  const f=fixture();f.start();
  for(let i=0;i<10000;i++){
    f.chunk({type:'tool-call-delta',index:i,name:'tool',argumentsDelta:''});
    f.chunk({type:'block-end',index:i});
  }
  assert.equal(f.monitor.rows.get(f.agent.id).attempt.blocks.size,0);
  for(let i=0;i<2000;i++)f.chunk({type:'tool-call-delta',index:i,name:'tool',argumentsDelta:'abcd'});
  assert.equal(f.monitor.rows.get(f.agent.id).attempt.blocks.size,1024);
  f.setTime(101000);
  assert.deepEqual([f.row().rate,f.row().toolRate,f.row().textRate],[13024,13024,0]);
});

test('多个会话使用相同 attempt id 时，速度、用量和状态仍隔离',()=>{
  let time=100000;
  const monitor=new TokenMonitor({now:()=>time});
  const first={id:'first-session',status:'running'};
  const second={id:'second-session',status:'running'};
  for(const agent of [first,second])monitor.frame(agent,{type:'start',attemptId:'same-id',revision:1});
  monitor.frame(first,{type:'chunk',attemptId:'same-id',revision:2,index:0,time,chunk:{type:'text-delta',index:0,text:'abcdefgh'}});
  monitor.frame(second,{type:'chunk',attemptId:'same-id',revision:2,index:0,time,chunk:{type:'reasoning-delta',index:0,text:'中文测试'}});
  monitor.frame(first,{type:'chunk',attemptId:'same-id',revision:3,index:1,time,chunk:{type:'usage',usage:{outputTokens:37}}});
  monitor.frame(first,{type:'chunk',attemptId:'same-id',revision:4,index:2,time,chunk:{type:'tool-call-delta',index:1,name:'tool',argumentsDelta:'abcd'}});
  monitor.frame(second,{type:'chunk',attemptId:'same-id',revision:3,index:1,time,chunk:{type:'tool-call-delta',index:1,name:'tool',argumentsDelta:'abcdefgh'}});
  monitor.status(second,'idle');
  time=101000;
  const [a,b]=monitor.snapshot().rows;
  assert.deepEqual([a.id,b.id],['first-session','second-session']);
  assert.equal(a.rate,4);assert.equal(b.rate,7);
  assert.deepEqual([a.textRate,a.reasoningRate,a.toolRate,b.textRate,b.reasoningRate,b.toolRate],[2,null,2,0,4,3]);
  assert.equal(a.providerOutput,37);assert.equal(b.providerOutput,null);
  assert.equal(a.running,true);assert.equal(b.running,false);
  assert.equal(a.samples.reduce((sum,value)=>sum+(value??0),0),4);
  assert.equal(b.samples.reduce((sum,value)=>sum+(value??0),0),7);
  assert.deepEqual([a.toolPeak,b.toolPeak],[2,3]);
});

test('非整秒中途加入时不把已遗漏的部分秒当成完整观测',()=>{
  const f=fixture();
  f.setTime(100500);
  f.chunk({type:'text-delta',index:0,text:'abcd'});
  f.setTime(101000);
  assert.equal(f.row().rate,null);
  f.chunk({type:'text-delta',index:0,text:'abcdefgh'});
  f.setTime(102000);
  assert.equal(f.row().rate,2);
  assert.equal(f.row().samples.at(-2),null);
});

test('正文、思考、工具分桶，已观测三类之和等于合计，终局块与重复帧不重计',()=>{
  const f=fixture();f.start();
  f.chunk({type:'text-delta',index:0,text:'abcdefgh'});
  f.chunk({type:'reasoning-delta',index:1,text:'中文测试'});
  f.chunk({type:'reasoning-delta',index:1,text:'重复'},'a',{index:1});
  f.chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'abcd'});
  f.chunk({type:'block-end',index:0,block:{type:'text',text:'abcdefgh'}});
  f.chunk({type:'block-end',index:1,block:{type:'reasoning',text:'中文测试'}});
  f.chunk({type:'block-end',index:2,block:{type:'tool-call',name:'tool',arguments:'abcd'}});
  f.chunk({type:'usage',usage:{outputTokens:999,reasoningTokens:500}});
  f.setTime(101000);
  let row=f.row();
  assert.equal(f.monitor.snapshot().version,2);
  assert.deepEqual([row.textRate,row.reasoningRate,row.toolRate,row.rate],[2,4,2,8]);
  assert.deepEqual([row.textPeak,row.reasoningPeak,row.toolPeak,row.peak],[2,4,2,8]);
  assert.equal(row.reasoningState,'observed');
  assert.equal(row.reasoningSamples.filter(value=>value===null).length,59);
  f.setTime(102000);
  f.chunk({type:'text-delta',index:3,text:'正文'});
  f.chunk({type:'reasoning-delta',index:4,text:'思考'});
  f.chunk({type:'tool-call-delta',index:5,name:'run',argumentsDelta:'{}'});
  f.setTime(103000);
  row=f.row();
  for(let index=0;index<row.samples.length;index++){
    const values=[row.textSamples[index],row.reasoningSamples[index],row.toolSamples[index]];
    if(values.every(value=>value!==null))assert.equal(values.reduce((sum,value)=>sum+value,0),row.samples[index]);
  }
  assert.equal(row.providerOutput,999);
});

test('纯工具增量独立统计，不推断思考可观测；终局块与 usage 不回填',()=>{
  const f=fixture();f.start();
  f.chunk({type:'block-start',index:0,blockType:'tool-call'});
  f.chunk({type:'tool-call-delta',index:0,name:'工具',argumentsDelta:'abcd'});
  f.chunk({type:'tool-call-delta',index:0,name:'工具',argumentsDelta:'efgh'});
  f.chunk({type:'block-end',index:0,block:{type:'tool-call',name:'工具',arguments:'abcdefgh'}});
  f.chunk({type:'block-end',index:1,block:{type:'tool-call',name:'未观测',arguments:'不回填'}});
  f.chunk({type:'usage',usage:{outputTokens:900,reasoningTokens:800}});
  f.monitor.frame(f.agent,{type:'end',attemptId:'a',outcome:{kind:'committed'}});
  f.setTime(101000);
  let row=f.row();
  assert.deepEqual([row.rate,row.toolRate,row.toolPeak,row.attemptEstimate],[4,4,4,4]);
  assert.equal(row.textRate,0);assert.equal(row.reasoningRate,null);
  assert.equal(row.reasoningState,'unobserved');
  assert.ok(row.reasoningSamples.every(value=>value===null));
  assert.equal(row.providerOutput,900);
  f.setTime(102000);
  row=f.row();
  assert.deepEqual([row.rate,row.toolRate,row.toolPeak],[0,0,4]);
});

test('未传回思考时保持未观测，reasoningTokens 不回填曲线',()=>{
  const f=fixture();f.start();
  f.chunk({type:'text-delta',index:0,text:'abcd'});
  f.chunk({type:'usage',usage:{outputTokens:900,reasoningTokens:800}});
  f.setTime(101000);
  const row=f.row();
  assert.equal(row.textRate,1);assert.equal(row.reasoningRate,null);
  assert.equal(row.reasoningState,'unobserved');
  assert.ok(row.reasoningSamples.every(value=>value===null));
  assert.equal(row.rate,1);assert.equal(row.providerOutput,900);
  assert.deepEqual([row.toolRate,row.toolPeak],[0,0]);
});

test('首次思考不回填先前秒；已观测尝试的无增量秒为零，结束后停止推断',()=>{
  const f=fixture();f.start();
  f.setTime(101000);f.monitor.tick();
  f.chunk({type:'reasoning-delta',index:0,text:'思考'});
  assert.equal(f.row().reasoningRate,null);
  assert.equal(f.row().reasoningState,'pending');
  f.setTime(102000);
  assert.equal(f.row().reasoningRate,2);
  assert.equal(f.row().reasoningSamples.at(-2),null);
  f.setTime(103000);
  assert.equal(f.row().reasoningRate,0);
  f.setTime(103500);
  f.monitor.frame(f.agent,{type:'end',attemptId:'a',outcome:{kind:'committed'}});
  f.setTime(104000);f.monitor.tick();
  assert.equal(f.row().reasoningRate,0);
  f.setTime(105000);f.monitor.tick();
  assert.equal(f.row().reasoningRate,null);
  assert.equal(f.row().reasoningState,'unobserved');
  assert.equal(f.row().reasoningSamples.at(-4),2);
});

test('新尝试或替换 Agent 不继承思考可观测性，旧历史仍保留',()=>{
  const f=fixture();f.start();f.chunk({type:'reasoning-delta',index:0,text:'中文'});
  f.setTime(101000);f.monitor.tick();f.start('b');
  f.chunk({type:'text-delta',index:0,text:'abcd'},'b');
  f.setTime(102000);
  assert.equal(f.row().reasoningRate,null);
  assert.equal(f.row().reasoningSamples.at(-2),2);
  f.chunk({type:'reasoning-delta',index:0,text:'推理'},'b');
  f.setTime(103000);f.monitor.tick();
  const replacement={id:f.agent.id,status:'running'};
  f.monitor.attach(replacement);
  f.monitor.frame(replacement,{type:'start',attemptId:'new',revision:1});
  f.setTime(104000);f.monitor.tick();
  assert.equal(f.row().reasoningRate,null);
  assert.equal(f.row().reasoningPeak,2);
});

test('三类均尊重未知部分秒、暂停缺口和滚动存储上限',()=>{
  const f=fixture();f.setTime(100500);
  f.chunk({type:'reasoning-delta',index:0,text:'中文'});
  f.chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'abcd'});
  f.setTime(101000);
  assert.deepEqual([f.row().textRate,f.row().reasoningRate,f.row().toolRate],[null,null,null]);
  f.setTime(110000);
  assert.deepEqual([f.row().textRate,f.row().reasoningRate,f.row().toolRate],[null,null,null]);
  f.chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'abcd'});
  f.setTime(111000);f.monitor.tick();
  assert.equal(f.row().toolRate,null);
  for(let second=111;second<250;second++){
    f.setTime(second*1000);f.monitor.tick();
    f.chunk({type:'text-delta',index:0,text:'abcd'});
    f.chunk({type:'reasoning-delta',index:1,text:'中文'});
    f.chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'abcd'});
  }
  const internal=f.monitor.rows.get(f.agent.id),row=f.row();
  assert.ok(internal.buckets.size<=63);assert.ok(internal.reasoningKnown.size<=63);
  assert.deepEqual([row.textSamples.length,row.reasoningSamples.length,row.toolSamples.length],[60,60,60]);
  assert.deepEqual([row.textRate,row.reasoningRate,row.toolRate,row.rate],[1,2,1,4]);
  assert.equal(row.toolPeak,1);
});

test('工具保留最近六十个完整秒，旧峰值随窗口滚出且底层桶及时清理',()=>{
  const f=fixture();f.start();
  f.chunk({type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcdefghijkl'});
  f.setTime(101000);
  let snapshot=f.monitor.snapshot(),row=snapshot.rows[0];
  assert.deepEqual([snapshot.start,snapshot.end,row.toolSamples.at(-1),row.toolPeak],[41,100,4,4]);
  for(let second=102;second<=160;second++){
    f.setTime(second*1000);f.monitor.tick();
  }
  snapshot=f.monitor.snapshot();row=snapshot.rows[0];
  assert.deepEqual([snapshot.start,snapshot.end,row.toolSamples[0],row.toolRate,row.toolPeak],[100,159,4,0,4]);
  f.chunk({type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcd'});
  f.setTime(161000);
  snapshot=f.monitor.snapshot();row=snapshot.rows[0];
  assert.deepEqual([snapshot.start,snapshot.end,row.toolRate,row.toolPeak],[101,160,1,1]);
  assert.equal(row.toolSamples.filter(value=>value===null).length,0);
  for(let second=162;second<=164;second++){
    f.setTime(second*1000);f.monitor.tick();
  }
  assert.ok(!f.monitor.rows.get(f.agent.id).buckets.has(100));
});

test('恰好整秒结束不标记下一秒，同秒重试只保留真实已观测思考',()=>{
  const f=fixture();f.start();f.chunk({type:'reasoning-delta',index:0,text:'中文'});
  f.setTime(101000);
  f.monitor.frame(f.agent,{type:'end',attemptId:'a',outcome:{kind:'committed'}});
  f.start('b');f.chunk({type:'text-delta',index:0,text:'abcd'},'b');
  f.setTime(102000);
  assert.equal(f.row().reasoningRate,null);
  assert.equal(f.row().reasoningSamples.at(-2),2);
  f.chunk({type:'reasoning-delta',index:0,text:'推理'},'b');
  f.setTime(102500);f.start('c');
  f.chunk({type:'text-delta',index:0,text:'abcd'},'c');
  f.setTime(103000);
  assert.equal(f.row().reasoningRate,2);
  f.setTime(104000);f.monitor.tick();
  assert.equal(f.row().reasoningRate,null);
});

test('不会驱逐运行中的 Agent，闲置条目可被回收',()=>{
  const f=fixture({maxSessions:2});f.start();
  f.monitor.attach({id:'b',status:'idle'});
  f.monitor.attach({id:'c',status:'running'});
  assert.equal(f.monitor.rows.size,2);
  assert.ok(f.monitor.rows.has('session-a'));
  assert.ok(!f.monitor.rows.has('b'));
  assert.equal(f.monitor.attach({id:'d',status:'running'}),undefined);
});
