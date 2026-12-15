import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';
import { estimateText } from '../core.js';

function fixture({now,loaded=[]}={}){
  const events=new Map(),cleanups=[];
  const projections=new WeakMap();
  let onProjectionChange;
  const project=(session,key,val)=>{
    projections.set(session,{...projections.get(session),[key]:val});
    onProjectionChange(session,[{key,val}]);
  };
  // 只在同步激活时注入聚合器时钟，避免真实整秒边界漂移，不长期替换全局时钟。
  const atNow=run=>{
    const original=Date.now;
    if(now)Date.now=now;
    try{return run();}finally{Date.now=original;}
  };
  let route;
  const agent={id:'host-session',status:'running',session:{id:'host-session',isOwnSeq:()=>true}};
  projections.set(agent.session,{title:'测试标题',subagent:null});
  for(const {agent:{session},values} of loaded)projections.set(session,values);
  const ctx={
    agents:{list:()=>[agent,...loaded.map(entry=>entry.agent)]},
    sessionProjections:{
      getProjections:(session,keys)=>{
        assert.deepEqual([...keys],['title','subagent','modelSelection']);
        return {values:projections.get(session)??{}};
      },
      onEventChanged:listener=>{onProjectionChange=listener;},
    },
    on:(name,listener)=>{events.set(name,listener);},
    effect:effect=>{cleanups.push(effect());},
    connection:{fetch:{register:value=>{
      assert.equal(value.path,'/api/token-monitor/snapshot');
      assert.deepEqual(value.methods,['POST']);
      assert.equal(value.requestBody,'buffered');
      route=value;
      return async()=>{route=null;};
    }}},
  };
  atNow(()=>apply(ctx));
  const raw=(body,contentType='application/json')=>route.fetch(new Request('http://test/api/token-monitor/snapshot',{
    method:'POST',headers:{'content-type':contentType},body:typeof body==='string'?body:JSON.stringify(body),
  }));
  const envelope={type:'client-request',rpcId:'test-rpc',method:'token-monitor/snapshot',payload:{}};
  return {agent,events,project,raw,envelope,call:async()=>{
    const response=await raw(envelope);
    assert.equal(response.status,200);
    const result=await response.json();
    assert.equal(result.type,'server-response');assert.equal(result.rpcId,'test-rpc');
    return result.result;
  },dispose:async()=>{for(const cleanup of cleanups.reverse())await cleanup();},registered:()=>route!==null};
}

test('共享快照路由遵守 Connection envelope 并校验请求',async()=>{
  const f=fixture();
  try{
    assert.equal((await f.raw(f.envelope,'text/plain')).status,415);
    assert.equal((await f.raw('{broken')).status,400);
    for(const body of [null,{}, {...f.envelope,rpcId:3},{...f.envelope,type:'other'},
      {...f.envelope,method:'other'}, {...f.envelope,payload:{unexpected:true}}, {...f.envelope,payload:[]}]){
      assert.equal((await f.raw(body)).status,400);
    }
    const result=await f.call();
    assert.equal(result.ok,true);assert.equal(result.value.version,2);
    assert.equal(result.value.rows[0].title,'测试标题');
  }finally{await f.dispose();}
  assert.equal(f.registered(),false);
});

test('工具字段在首个完整秒前保持未知，完整观测无工具时才为零',async()=>{
  let now=100000;
  const f=fixture({now:()=>now});
  try{
    let result=await f.call(),row=result.value.rows[0];
    assert.equal(result.value.version,2);assert.equal(row.toolRate,null);assert.equal(row.toolPeak,0);
    assert.ok(row.toolSamples.every(value=>value===null));
    now=101000;row=(await f.call()).value.rows[0];
    assert.equal(row.toolRate,0);assert.equal(row.toolSamples.at(-1),0);
    assert.equal(row.toolSamples.filter(value=>value===null).length,59);
    assert.equal(row.reasoningRate,null);assert.equal(row.reasoningState,'unobserved');
  }finally{await f.dispose();}
});

test('真实 Host envelope 三通道聚合和工具名去重；终局块与工具结果不重计且不泄原文',async()=>{
  let now=100000;
  const f=fixture({now:()=>now});
  const text='PRIVATE_HOST_TEXT',reasoning='PRIVATE_HOST_REASONING',name='PRIVATE_HOST_TOOL_NAME';
  const firstArgs='PRIVATE_HOST_ARGS_A',secondArgs='PRIVATE_HOST_ARGS_B',toolResult='PRIVATE_HOST_TOOL_RESULT';
  let index=0;
  const emit=chunk=>f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'chunk',attemptId:'tool-attempt',revision:index+2,index:index++,time:now,chunk}});
  try{
    f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'start',attemptId:'tool-attempt',revision:1}});
    emit({type:'text-delta',index:0,text});emit({type:'reasoning-delta',index:1,text:reasoning});
    emit({type:'tool-call-delta',index:2,name,argumentsDelta:firstArgs});
    emit({type:'tool-call-delta',index:2,name,argumentsDelta:secondArgs});
    // 终局完整块只用于关闭跟踪；原文结果不是模型输出的工具参数。
    emit({type:'block-end',index:2,block:{type:'tool-call',name,arguments:firstArgs+secondArgs}});
    emit({type:'tool-result',index:2,result:toolResult});
    emit({type:'usage',usage:{outputTokens:999,reasoningTokens:888}});
    f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'end',attemptId:'tool-attempt',revision:index+2,index:index++,outcome:{kind:'committed'}}});
    now=101000;
    const result=await f.call(),row=result.value.rows[0];
    const expectedText=estimateText(text),expectedReasoning=estimateText(reasoning),expectedTool=estimateText(name+firstArgs+secondArgs);
    assert.equal(result.value.version,2);
    assert.deepEqual([row.textRate,row.reasoningRate,row.toolRate,row.rate],[expectedText,expectedReasoning,expectedTool,expectedText+expectedReasoning+expectedTool]);
    assert.deepEqual([row.textPeak,row.reasoningPeak,row.toolPeak,row.peak],[expectedText,expectedReasoning,expectedTool,row.rate]);
    assert.equal(row.attemptEstimate,row.rate);assert.equal(row.providerOutput,999);
    assert.deepEqual(row.cumulative,{text:expectedText,reasoning:expectedReasoning,tool:expectedTool});
    for(const key of ['samples','textSamples','reasoningSamples','toolSamples']){
      assert.equal(row[key].length,60);assert.equal(row[key].filter(value=>value===null).length,59);
    }
    assert.equal(row.samples.at(-1),row.textSamples.at(-1)+row.reasoningSamples.at(-1)+row.toolSamples.at(-1));
    const encoded=JSON.stringify(result);
    for(const marker of [text,reasoning,name,firstArgs,secondArgs,toolResult])assert.ok(!encoded.includes(marker),marker);
    now=102000;
    const next=(await f.call()).value.rows[0];
    assert.equal(next.toolRate,0);assert.equal(next.toolPeak,expectedTool);assert.equal(next.toolSamples.at(-2),expectedTool);
    assert.equal(next.reasoningRate,null);assert.equal(next.reasoningState,'unobserved');
  }finally{await f.dispose();}
});

function childAgent(id,firstOwnSeq=0){
  return {id,status:'running',session:{id,isOwnSeq:seq=>seq>=firstOwnSeq}};
}

const identity=(label,seq)=>({mode:'continuable',label,seq});

async function displayedTitle(f,agent){
  return (await f.call()).value.rows.find(row=>row.id===agent.id)?.title;
}

test('已加载子智能体优先显示任务描述，会话标题变化和卸载不覆盖',async()=>{
  const child=childAgent('child-already-loaded');
  const label='任务甲';
  const f=fixture({loaded:[{agent:child,values:{title:'委派正文开头',subagent:identity(label,0)}}]});
  try {
    assert.equal(await displayedTitle(f,child),label);
    f.project(child.session,'title','更新后的会话标题');
    assert.equal(await displayedTitle(f,child),label);
    f.events.get('agent/disposed')({agent:child});
    assert.equal(await displayedTitle(f,child),label);
  } finally { await f.dispose(); }
});

test('启动后的任务描述可更新显示；继承描述和空描述不抢占会话标题',async()=>{
  const child=childAgent('child-fork',5);
  const f=fixture();
  try {
    f.project(child.session,'title','继承的会话标题');
    f.project(child.session,'subagent',identity('祖先的任务名',4));
    assert.equal(await displayedTitle(f,child),undefined); // 光有投影不是已加载 Agent。
    f.events.get('agent/created')({agent:child});
    assert.equal(await displayedTitle(f,child),'继承的会话标题');
    f.project(child.session,'subagent',identity('   ',5));
    assert.equal(await displayedTitle(f,child),'继承的会话标题');
    f.project(child.session,'subagent',identity('自己的任务名',6));
    assert.equal(await displayedTitle(f,child),'自己的任务名');
    f.project(child.session,'title','子会话自动标题');
    assert.equal(await displayedTitle(f,child),'自己的任务名');
    assert.equal(await displayedTitle(f,f.agent),'测试标题');
  } finally { await f.dispose(); }
});

const selection=(last,next=last)=>({
  lastUsed:last===null?null:{provider:'test-provider',model:last},
  next:next===null?null:{provider:'test-provider',model:next},
});

async function displayedModel(f,agent){
  const row=(await f.call()).value.rows.find(row=>row.id===agent.id);
  return row.model;
}

test('卡片取各会话最近请求的模型；下次选择不提前显示，未请求时留空',async()=>{
  const child=childAgent('child-model');
  const f=fixture({loaded:[{agent:child,values:{subagent:identity('任务乙',0),modelSelection:selection('model-child','model-future')}}]});
  try {
    assert.equal(await displayedModel(f,f.agent),null);
    assert.equal(await displayedModel(f,child),'model-child');
    f.project(f.agent.session,'modelSelection',selection(null,'model-initial'));
    assert.equal(await displayedModel(f,f.agent),null);
    f.project(f.agent.session,'modelSelection',selection('model-initial'));
    assert.equal(await displayedModel(f,f.agent),'model-initial');
    f.project(f.agent.session,'modelSelection',selection('model-initial','model-next'));
    assert.equal(await displayedModel(f,f.agent),'model-initial');
    f.project(f.agent.session,'modelSelection',selection('model-next'));
    assert.equal(await displayedModel(f,f.agent),'model-next');
    assert.equal(await displayedModel(f,child),'model-child');
    assert.equal(await displayedTitle(f,child),'任务乙');
    assert.ok(!JSON.stringify(await f.call()).includes('test-provider'));
  } finally { await f.dispose(); }
});

test('卸载保留上次模型；恢复同一 id 后使用新会话的数据并忽略旧实例事件',async()=>{
  const f=fixture();
  try {
    f.project(f.agent.session,'modelSelection',selection('model-before-dispose'));
    f.events.get('agent/disposed')({agent:f.agent});
    assert.equal(await displayedModel(f,f.agent),'model-before-dispose');
    const resumed=childAgent(f.agent.id);
    f.project(resumed.session,'modelSelection',selection('model-resumed'));
    f.events.get('agent/created')({agent:resumed});
    f.project(f.agent.session,'modelSelection',selection('stale-model'));
    assert.equal(await displayedModel(f,resumed),'model-resumed');
  } finally { await f.dispose(); }
});

test('事件转发、title 更新和 unloaded；快照不包含原始输出',async()=>{
  const f=fixture();
  try{
    f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'start',attemptId:'a',revision:1}});
    f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'chunk',attemptId:'a',index:0,revision:2,time:Date.now(),chunk:{type:'text-delta',index:0,text:'PRIVATE_OUTPUT_MARKER'}}});
    f.events.get('agent/assistant-stream')({agent:f.agent,frame:{type:'chunk',attemptId:'a',index:1,revision:3,time:Date.now(),chunk:{type:'reasoning-delta',index:1,text:'PRIVATE_REASONING_MARKER'}}});
    f.project(f.agent.session,'title','新标题');
    const result=await f.call();
    assert.equal(result.value.rows[0].title,'新标题');
    assert.ok(!JSON.stringify(result).includes('PRIVATE_OUTPUT_MARKER'));
    assert.ok(!JSON.stringify(result).includes('PRIVATE_REASONING_MARKER'));
    assert.equal(result.value.rows[0].textSamples.length,60);
    assert.equal(result.value.rows[0].reasoningSamples.length,60);
    assert.equal(result.value.rows[0].toolSamples.length,60);
    assert.equal(typeof result.value.rows[0].toolPeak,'number');
    f.events.get('agent/disposed')({agent:f.agent});
    assert.equal((await f.call()).value.rows[0].status,'unloaded');
  }finally{await f.dispose();}
});
