import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { TokenMonitor } from '../core.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(resolve(root,path),'utf8');
const manifest=JSON.parse(read('package.json'));
const client=read('client.js');
const helpers=client.slice(client.indexOf('    const storageKey ='),client.indexOf('\n    return {\n      inject:'));
const card=client.slice(client.indexOf('const card=row=>'),client.indexOf('if(collapsed&&floating)'));
const dictionarySource=client.slice(client.indexOf('    const dictionaries ='),client.indexOf('    const css ='));
// 只运行纯数据、数值路径和存储解码函数，不加载模块，不构造 React、DOM 或替代页面。
const {retainInRunning,chartPeak,chartScale,chartOverRange,graphPaths,zeroFilledGraphPath,toolAreaPath,metricText}=runInNewContext(helpers+'\n({retainInRunning,chartPeak,chartScale,chartOverRange,graphPaths,zeroFilledGraphPath,toolAreaPath,metricText})');
const dictionaries=runInNewContext(dictionarySource+'\ndictionaries');
const modes=['single','triple'];

function solidPath(mode,totalPath,textPath){
  // 执行源码中的纯路径选择表达式，不执行组件或模拟渲染。
  const expression=card.match(/h\('path',\{d:([^,]+),stroke:'var\(--dsw-alias-chart-messages\)'/)[1];
  return runInNewContext(expression,{triple:mode==='triple',totalPath,textPath});
}

test('bundle 清单包含运行入口、patch、双语元信息与自包含图标',()=>{
  assert.equal(manifest.type,'module');
  assert.equal(manifest.engines.dsh,'^0.3.0-rc.1');
  assert.equal(manifest.version,read('VERSION').trim());
  for(const key of ['.','./client','./icon']){
    assert.ok(existsSync(resolve(root,manifest.exports[key])));
    assert.ok(manifest.files.includes(manifest.exports[key].replace('./','')));
  }
  assert.ok(existsSync(resolve(root,manifest.dsh.bundle.patch)));
  assert.ok(manifest.files.includes('core.js'));
  assert.equal(manifest.dsh.client.platform,'web');
  assert.equal(manifest.dsh.client.immediately,true);
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'));
  for(const locale of ['zh','en']){
    const {meta}=JSON.parse(read(`locale/${locale}.json`));
    assert.ok(meta.title.length>0);assert.ok(meta.description.length>0);
  }
  const icon=read('icon.svg');
  assert.match(icon,/viewBox="0 0 36 36"/);
  assert.doesNotMatch(icon,/<(?:script|style|text|image|foreignObject)\b|(?:href|onload)=/i);
  const patch=read(manifest.dsh.bundle.patch);
  assert.ok(patch.includes(`name: '${manifest.name}'`));
});

test('Client 只引用基线 React，经公开 overlay slot 注册',()=>{
  const imports=[...client.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map(match=>match[1]);
  assert.deepEqual(imports,['react']);
  assert.ok(client.includes("ctx.slots.inject('shell.overlay'"));
  assert.ok(client.includes("name:'shell.overlay'"));
  assert.doesNotMatch(client,/document\.body\.(?:append|insert)|ReactDOM|#[0-9a-f]{3,8}\b/i);
});

test('每卡独立纵轴，单/三共享合计峰值，图框右上标上限',()=>{
  assert.match(client,/\.tm-chart-scale\{[^}]*text-align:right;/);
  assert.match(client,/\.tm-cumulative,\.tm-chart-scale\{font-size:10px;line-height:1\.5;font-variant-numeric:tabular-nums;color:var\(--dsw-alias-label-secondary\)/);
  for(const label of ["scaleMax: '纵轴上限'","scaleMax: 'Y-axis maximum'","scale: '每卡独立刻度'","scale: 'Independent scale per card'"])assert.ok(client.includes(label));
  assert.match(card,/className:'tm-chart-scale'[\s\S]*?h\('span',\{className:'tm-scale-value',title:[^\n]*\},scale\+' tokens\/s'\)\),\s*h\('svg'/);
  assert.ok(card.includes('const scale=chartScale(row);'));
  assert.ok(card.includes("t('peak')+' '+number(chartPeak(row))"));
  assert.doesNotMatch(client,/rows\.flatMap|共用纵轴|Shared Y scale/);
  const row={peak:620,textPeak:31,reasoningPeak:41,toolPeak:548};
  const other={peak:7,textPeak:4,reasoningPeak:2,toolPeak:1};
  for(const mode of modes){
    assert.equal(chartScale(row,mode),800);
    assert.equal(chartScale(other,mode),10);
    assert.equal(chartScale(row,mode),800); // 其它会话不影响本卡；两种模式均按合计。
    assert.equal(chartPeak(row,mode),620);
    assert.equal(chartScale({peak:20.25,textPeak:20,reasoningPeak:0,toolPeak:0.25},mode),30);
  }
});

test('真实混合/纯工具快照拆成独立三通道，切换只改变实线口径而不清历史或跳轴',()=>{
  for(const toolsOnly of [false,true]){
    let now=100000;
    const monitor=new TokenMonitor({now:()=>now});
    const agent={id:toolsOnly?'tools-only':'mixed',status:'running'};
    monitor.attach(agent);monitor.frame(agent,{type:'start',attemptId:'a'});
    let index=0;
    const chunk=value=>monitor.frame(agent,{type:'chunk',attemptId:'a',index:index++,time:now,chunk:value});
    if(!toolsOnly){
      chunk({type:'text-delta',index:0,text:'abcdefgh'}); // 正文 2。
      chunk({type:'reasoning-delta',index:1,text:'中文测试'}); // 思考 4。
    }
    chunk({type:'tool-call-delta',index:2,name:'tool',argumentsDelta:'a'.repeat(96)}); // 工具 25。
    now=101000;
    const snapshot=monitor.snapshot(),row=snapshot.rows[0],original=structuredClone(row);
    assert.equal(snapshot.version,2);
    assert.equal(row.rate,toolsOnly?25:31);
    assert.equal(row.textRate,toolsOnly?0:2);
    assert.equal(row.reasoningRate,toolsOnly?null:4);
    assert.equal(row.toolRate,25);assert.equal(row.toolPeak,25);
    if(!toolsOnly)assert.equal(row.rate,row.textRate+row.reasoningRate+row.toolRate);
    else{
      assert.equal(row.reasoningState,'unobserved');
      assert.ok(row.reasoningSamples.every(value=>value===null));
      assert.equal(row.rate,row.toolRate); // 纯工具仍有合计和工具面积，不冒充正文。
    }
    for(let index=0;index<60;index++){
      const values=[row.textSamples[index],row.reasoningSamples[index],row.toolSamples[index]];
      if(values.every(value=>value!==null))assert.equal(values.reduce((sum,value)=>sum+value,0),row.samples[index]);
    }
    const scale=chartScale(row),totalPath=graphPaths(row.samples,scale),textPath=zeroFilledGraphPath(row.textSamples,scale);
    assert.notEqual(totalPath,textPath);
    assert.notEqual(toolAreaPath(row.toolSamples,scale),'');
    for(const mode of modes){
      assert.equal(chartPeak(row,mode),row.peak);
      assert.equal(chartScale(row,mode),toolsOnly?30:40);
      assert.equal(solidPath(mode,totalPath,textPath),mode==='single'?totalPath:textPath);
      zeroFilledGraphPath(row.reasoningSamples,scale);toolAreaPath(row.toolSamples,scale);
      assert.deepEqual(row,original);
    }
  }
  assert.ok(card.includes("triple?h(React.Fragment,null,metric('textRate',row.textRate,'text'),metric('reasoningRate',row.reasoningRate,'reasoning'),metric('toolRate',row.toolRate??null,'tool')):metric('total',row.rate)"));
  assert.equal((card.match(/metric\('total',row\.rate\)/g)||[]).length,1);
  assert.doesNotMatch(card,/chart(?:Scale|Peak|OverRange)\(row,mode\)/);
});

test('固定16档按合计峰值向上选档：精确边界不升级，超过2000仍封顶',()=>{
  const steps=[10,20,30,40,50,60,80,100,200,300,400,500,600,800,1000,2000];
  const row=peak=>({peak,textPeak:peak/3,reasoningPeak:peak/3,toolPeak:peak/3});
  for(const mode of modes){
    assert.equal(chartScale(row(0),mode),10);assert.equal(chartOverRange(row(0),mode),false);
    for(const [index,step] of steps.entries()){
      assert.equal(chartScale(row(step-0.25),mode),step);
      assert.equal(chartScale(row(step),mode),step);
      assert.equal(chartScale(row(step+0.25),mode),steps[index+1]??2000);
      assert.equal(chartOverRange(row(step),mode),false);
    }
    for(const peak of [2000.25,2500,1000000]){
      assert.equal(chartScale(row(peak),mode),2000);assert.equal(chartOverRange(row(peak),mode),true);
    }
  }
});

test('超量程依据合计历史，即使三个分项未超限也提示且不截断数字或原样本',()=>{
  const row={peak:3000,textPeak:1000,reasoningPeak:900,toolPeak:1100,rate:12,textRate:3,reasoningRate:4,toolRate:5};
  assert.ok([row.textPeak,row.reasoningPeak,row.toolPeak].every(value=>value<=2000));
  for(const mode of modes){
    assert.equal(chartOverRange(row,mode),true); // 当前回落不清除合计历史超限提示。
    assert.equal(chartScale(row,mode),2000);
  }
  row.peak=2000;assert.equal(chartOverRange(row),false);
  row.peak=2000.25;assert.equal(chartOverRange(row),true);
  row.textRate=2500;row.reasoningRate=3000;row.toolRate=3500;row.rate=9000;
  const original={...row};
  const samples=Array(60).fill(null);samples[0]=2000;samples[1]=3000;samples[3]=1000;
  const originalSamples=[...samples];
  assert.equal(graphPaths(samples,2000),'M0.00,2.00 L4.07,2.00 M12.20,37.00 h0.01 ');
  toolAreaPath(samples,2000);
  assert.deepEqual(samples,originalSamples);
  for(const mode of modes){chartScale(row,mode);chartOverRange(row,mode);}
  assert.deepEqual(row,original);
  assert.equal(metricText(row.rate,false),'≈ 9000.0');assert.equal(metricText(row.toolRate,false),'≈ 3500.0');
  assert.ok(card.includes('const overRange=chartOverRange(row);'));
  assert.ok(card.includes("const rangeHelp=overRange?', '+t('overRangeHelp'):'';"));
  assert.ok(card.includes("overRange?h('span',{className:'tm-range-warning',title:t('overRangeHelp')},t('overRange')):null"));
  assert.ok(card.includes('number(chartPeak(row))+rangeHelp'));
  assert.equal(dictionaries.zh.overRange,'合计超量程');assert.equal(dictionaries.en.overRange,'Total over range');
  assert.match(dictionaries.zh.overRangeHelp,/合计峰值超过 2000.*三通道各自可能未超限/);
  assert.match(dictionaries.en.overRangeHelp,/total peak.*exceeds 2000.*individual channels are within range/i);
  assert.match(client,/\.tm-chart-scale\{[^}]*display:flex;[^}]*justify-content:flex-end;[^}]*min-width:0/);
  assert.match(client,/\.tm-range-warning\{[^}]*min-width:0;[^}]*overflow:hidden;[^}]*text-overflow:ellipsis;[^}]*color:var\(--dsw-alias-label-primary\)/);
});

test('卡片移除独占高度的重复单位行，保留图表刻度单位',()=>{
  assert.doesNotMatch(client,/tm-units/);
  assert.ok(card.includes("title:t('scaleMax')+': '+scale+' tokens/s'+rangeHelp"));
  assert.match(card,/h\('span',\{className:'tm-scale-value',title:[^\n]*\},scale\+' tokens\/s'\)/);
  assert.ok(card.includes("t('scaleMax')+' '+scale+' tokens/s, '"));
});

test('状态只显示在图表顶部左侧，和上限共享字号，窄栏截断并保留完整提示',()=>{
  assert.ok(card.includes('const phase=t(row.status);'));
  assert.match(card,/h\('div',\{className:'tm-chart-scale'\},\s*h\('span',\{className:'tm-phase',title:phase\},phase\),[\s\S]*?className:'tm-scale-value'/);
  assert.equal((card.match(/className:'tm-phase'/g)||[]).length,1);
  // 状态使用刻度和超量程警告剩下的宽度，避免和告警一起按比例压缩。
  assert.match(client,/\.tm-phase\{flex:1 1 0;min-width:0;text-align:left;[^}]*color:var\(--dsw-alias-label-tertiary\);[^}]*overflow:hidden;[^}]*text-overflow:ellipsis;[^}]*white-space:nowrap/);
  assert.doesNotMatch(client.match(/\.tm-phase\{[^}]*\}/)[0],/font-size/);
  assert.match(client,/\.tm-scale-value\{flex:none\}/);
});

test('三模式只列正文/思考/工具三个数字，单模式和折叠胶囊仍显示合计',()=>{
  const branch=card.match(/triple\?h\(React\.Fragment,null,([^\n]+)\):metric\('total',row\.rate\)/)[1];
  assert.equal((branch.match(/metric\(/g)||[]).length,3);
  assert.doesNotMatch(branch,/metric\('total'/);
  for(const channel of ['textRate','reasoningRate','toolRate'])assert.ok(branch.includes(`metric('${channel}'`));
  assert.doesNotMatch(card,/className:'tm-cardfoot'[^\n]*t\('(?:total|peak)'\)/);
  assert.ok(card.includes(":metric('total',row.rate)"));
  assert.ok(card.includes("row.outcome==='abandoned'?h('div',{className:'tm-cardfoot'},t('abandoned'))"));
  const pill=client.slice(client.indexOf('if(collapsed&&floating)'),client.indexOf("className:'tm-panel'+(docked?"));
  assert.ok(pill.includes("t('active')+' · '+t('total')"));
  assert.ok(pill.includes("stale?'—':'≈ '+number(total)"));
  assert.doesNotMatch(pill,/metric\(|triple\?/);
});

test('三曲线在每条速率前只显示带千分位的累计数，旧 Host 缺字段时不伪造零',()=>{
  const format=runInNewContext(helpers+'\ncumulativeText');
  assert.equal(format(1234567.25),'1,234,567');
  assert.equal(format(0),'0');
  for(const missing of [undefined,null,Infinity,NaN,-1,'1000'])assert.equal(format(missing),null);
  assert.match(card,/const count=channel==='total'\?null:cumulativeText\(row\.cumulative\?\.\[channel\]\);/);
  assert.match(card,/className:'tm-channel-values'\},\s*count===null\?null:h\('span',\{className:'tm-cumulative',title:t\('cumulativeLabel'\)\+': '\+count\},count\),\s*h\('span',\{className:'tm-rate'/);
  assert.match(client,/\.tm-channel-values\{[^}]*flex-wrap:wrap/);
  assert.match(client,/\.tm-cumulative\{[^}]*overflow-wrap:anywhere/);
});

test('模型名只在时间轴中间显示，同字号同颜色，窄栏省略且可悬停查看全名',()=>{
  assert.doesNotMatch(client,/tm-cardfoot-(?:usage|meta|model)|providerOutput|noUsage|暂无供应商用量|No provider usage yet/);
  assert.match(card,/h\('div',\{className:'tm-axis'\},\s*h\('span',null,t\('seconds'\)\),\s*row\.model\?h\('span',\{className:'tm-axis-model',title:row\.model\},row\.model\):null,\s*h\('span',\{className:'tm-axis-now'\},t\('now'\)\)\)/);
  assert.match(client,/\.tm-axis\{display:grid;grid-template-columns:[^}]*font-size:9px;color:var\(--dsw-alias-label-tertiary\)/);
  const modelRule=client.match(/\.tm-axis-model\{[^}]*\}/)[0];
  assert.match(modelRule,/grid-column:2;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis/);
  assert.doesNotMatch(modelRule,/font-size|color/);
  assert.match(client,/\.tm-axis-now\{grid-column:3;text-align:right\}/);
});

test('图层从下到上为工具面积、思考虚线、正文实线，使用三种主题色且面积无边线',()=>{
  const area=card.indexOf("triple?h('path',{d:toolPath");
  const solid=card.indexOf("h('path',{d:triple?textPath:totalPath");
  const dashed=card.indexOf("triple?h('path',{d:reasoningPath");
  assert.ok(area>=0&&area<dashed&&dashed<solid);
  assert.match(card,/d:toolPath,fill:'var\(--dsw-alias-chart-tools\)',fillOpacity:0\.3,stroke:'none'/);
  assert.match(card,/d:triple\?textPath:totalPath,stroke:'var\(--dsw-alias-chart-messages\)'[^\n]*strokeLinecap:'round'[^\n]*fill:'none'/);
  assert.match(card,/d:reasoningPath,stroke:'var\(--dsw-alias-link\)'[^\n]*strokeDasharray:'4 3'[^\n]*strokeLinecap:'round'[^\n]*fill:'none'/);
  assert.equal((card.match(/h\('path',\{d:/g)||[]).length,4); // 网格、工具、思考、所选实线，不重复叠画合计。
  assert.match(client,/\.tm-tool \.tm-swatch\{[^}]*border:0;[^}]*background:var\(--dsw-alias-chart-tools\);opacity:\.3/);
  assert.match(client,/\.tm-tool \.tm-rate\{color:var\(--dsw-alias-chart-tools\)/);
  assert.match(client,/\.tm-reasoning \.tm-swatch\{border-top:2px dashed var\(--dsw-alias-link\)/);
  assert.ok(card.includes("title:t(channel+'Help')"));
  assert.ok(card.includes("'aria-hidden':true"));
  assert.ok(client.includes("result.value?.version !== 2"));
});

test('旧 v2 Host 缺工具字段仍为未知：空面积和破折号，不伪造零样本或修改快照',()=>{
  const samplesExpression=card.match(/const toolPath=toolAreaPath\(([^\n]+),scale\);/)[1];
  const rateExpression=card.match(/metric\('toolRate',([^,]+),'tool'\)/)[1];
  assert.equal(samplesExpression,'row.toolSamples??Array(60).fill(null)');
  assert.equal(rateExpression,'row.toolRate??null');
  const row={rate:12,peak:12,textRate:8,textSamples:Array(60).fill(8),samples:Array(60).fill(12),reasoningRate:4,reasoningSamples:Array(60).fill(4)};
  const original=structuredClone(row);
  const fallback=runInNewContext(`(${samplesExpression})`,{row});
  assert.equal(fallback.length,60);assert.ok(fallback.every(value=>value===null));
  assert.equal(toolAreaPath(fallback,chartScale(row)),'');
  assert.equal(metricText(runInNewContext(rateExpression,{row}),false),'—');
  assert.deepEqual(row,original);assert.equal(Object.hasOwn(row,'toolSamples'),false);
  assert.equal(Object.hasOwn(row,'toolRate'),false);
  row.toolRate=0;row.toolSamples=Array(60).fill(0);
  assert.equal(runInNewContext(rateExpression,{row}),0);
  assert.equal(metricText(row.toolRate,false),'≈ 0.0');
  assert.ok([...toolAreaPath(row.toolSamples,20).matchAll(/(-?\d+\.\d+),(-?\d+\.\d+)/g)].every(match=>Number(match[2])===72));
});

test('仅运行中保留历史：只有结束且完整60点严格全零才移除',()=>{
  const samples=Array(60).fill(0);
  assert.equal(retainInRunning({running:true,samples}),true);
  assert.equal(retainInRunning({running:false,samples}),false);
  for(const index of [0,30,59]){
    const history=[...samples];history[index]=0.25;
    assert.equal(retainInRunning({running:false,samples:history}),true);
    history[index]=null;assert.equal(retainInRunning({running:false,samples:history}),true);
  }
  assert.equal(retainInRunning({running:false,samples:[]}),true);
  assert.equal(retainInRunning({running:false,samples:Array(59).fill(0)}),true);
  assert.ok(client.includes("filter==='running'?retainInRunning(row):row.id===filter"));
  assert.ok(client.includes("const live=rows.filter(row=>row.running).length;"));
  assert.ok(client.includes("retained>0?' · '+retained+' '+t('retained'):null"));
  for(const locale of ['zh','en'])assert.ok(dictionaries[locale].retained);
  assert.doesNotMatch(client,/helpId|tm-filterhelp/);
});

test('真实60秒窗口归零才移除，纯工具历史及面积不随模式切换消失',()=>{
  let now=100000;
  const monitor=new TokenMonitor({now:()=>now});
  const agent={id:'history',status:'running'};
  monitor.attach(agent);monitor.frame(agent,{type:'start',attemptId:'a'});
  monitor.frame(agent,{type:'chunk',attemptId:'a',index:0,time:now,chunk:{type:'tool-call-delta',index:0,name:'tool',argumentsDelta:'abcd'}});
  monitor.frame(agent,{type:'end',attemptId:'a',outcome:{kind:'committed'}});monitor.status(agent,'idle');
  let row;
  for(let second=101;second<=161;second++){
    now=second*1000;row=monitor.snapshot().rows[0];
    for(const mode of modes){
      assert.equal(retainInRunning(row),second<=160);
      assert.equal(chartScale(row,mode),10);
    }
    if(second<=160)assert.notEqual(toolAreaPath(row.toolSamples,chartScale(row)),'');
  }
  assert.ok(row.samples.every(value=>value===0));assert.ok(row.toolSamples.every(value=>value===0));
});

test('Host暂停后未知不冒充零，恢复完整60秒观测后再移除',()=>{
  let now=100000;
  const monitor=new TokenMonitor({now:()=>now});monitor.attach({id:'gap',status:'idle'});
  now=105000;
  let row=monitor.snapshot().rows[0];
  assert.ok(row.samples.some(value=>value===null));assert.ok(row.toolSamples.some(value=>value===null));
  assert.equal(retainInRunning(row),true);
  for(let second=106;second<=165;second++){
    now=second*1000;row=monitor.snapshot().rows[0];assert.equal(retainInRunning(row),true);
  }
  now=166000;row=monitor.snapshot().rows[0];assert.equal(retainInRunning(row),false);
});

test('单/三开关名称稳定，旧 single 保留、dual/非法/缺失迁移 triple 并沿用存储键',()=>{
  const layout=value=>runInNewContext(helpers+'\nreadLayout()',{localStorage:{getItem:key=>{assert.equal(key,'dsh.token-monitor.layout.v1');return value;}}});
  const legacy=layout('{"mode":"single","collapsed":true,"x":12,"y":80}');
  assert.equal(legacy.mode,'single');assert.equal(legacy.collapsed,true);
  assert.equal(legacy.position.x,12);assert.equal(legacy.position.y,80);
  for(const value of ['{}','{"mode":"triple"}','{"mode":"dual"}','{"mode":"invalid"}','{"mode":null}','{"mode":0}','null','[]','true','broken JSON',null])assert.equal(layout(value).mode,'triple',String(value));
  const blocked=runInNewContext(helpers+'\nreadLayout()',{localStorage:{getItem(){throw new Error('blocked');}}});
  assert.equal(blocked.mode,'triple');
  for(const phrase of ["role:'switch','aria-checked':triple,'aria-label':t('tripleMode')",
    "onClick:()=>setMode(value=>value==='triple'?'single':'triple')",
    'JSON.stringify({x:position?.x,y:position?.y,collapsed,mode,placement,filter:',
    "t(triple?'modeTriple':'modeSingle')","t(triple?'subtitleTriple':'subtitleSingle')",
    "t(triple?'graph':'graphSingle')","t(triple?'channels':'singleHelp')",":metric('total',row.rate)"])assert.ok(client.includes(phrase),phrase);
  assert.doesNotMatch(client,/subtitleDual:|modeDual:|dualMode:|const dual=/);
  assert.match(client,/\.tm-options\{[^}]*flex-wrap:wrap/);
});

test('纯曲线路径保留未知断口，孤立有效秒也生成可见点',()=>{
  const unknown=Array(60).fill(null);assert.equal(graphPaths(unknown,20),'');
  const isolated=[...unknown];isolated[20]=10;
  assert.equal(graphPaths(isolated,20),'M81.36,37.00 h0.01 ');
  isolated[22]=20;
  const path=graphPaths(isolated,20);
  assert.equal((path.match(/M/g)||[]).length,2);assert.ok(!path.includes(' L'));
  isolated[21]=0;
  assert.equal((graphPaths(isolated,20).match(/M/g)||[]).length,1);
  assert.equal((graphPaths(isolated,20).match(/ L/g)||[]).length,2);
});

test('单曲线合计保留未知断口，正文和思考共用绘图补零逻辑',()=>{
  const samples=Array(60).fill(null);assert.equal(graphPaths(samples,20),'');
  samples[0]=20;assert.equal(graphPaths(samples,20),'M0.00,2.00 h0.01 ');
  samples[1]=0;samples[3]=10;samples[4]=20;
  const original=[...samples],line=graphPaths(samples,20);
  assert.equal(line,'M0.00,2.00 L4.07,72.00 M12.20,37.00 L16.27,2.00 ');
  assert.equal((line.match(/M/g)||[]).length,2);assert.doesNotMatch(line,/[HVCSQTA]/);
  assert.deepEqual(samples,original);
  samples[59]=0;assert.ok(graphPaths(samples,20).endsWith('M240.00,72.00 h0.01 '));
  assert.equal((graphPaths(Array(60).fill(0),20).match(/ L/g)||[]).length,59);
  assert.ok(card.includes('const totalPath=graphPaths(row.samples,scale);'));
  assert.ok(card.includes('const textPath=zeroFilledGraphPath(row.textSamples,scale);'));
  assert.ok(card.includes('const reasoningPath=zeroFilledGraphPath(row.reasoningSamples,scale);'));
  assert.ok(!client.includes('stepped'));
});

test('工具面积在未知处拆成独立零轴闭合段，多点只用直线且不堆叠或平滑',()=>{
  const samples=Array(60).fill(null);samples[0]=20;samples[1]=10;samples[3]=5;samples[4]=20;
  const original=[...samples],area=toolAreaPath(Object.freeze(samples),20);
  assert.equal(area,'M0.00,72.00 L0.00,2.00 L4.07,37.00 L4.07,72.00 Z M12.20,72.00 L12.20,54.50 L16.27,2.00 L16.27,72.00 Z ');
  assert.equal((area.match(/M/g)||[]).length,2);assert.equal((area.match(/Z/g)||[]).length,2);
  assert.doesNotMatch(area,/[HVCSQTA]/);assert.deepEqual(samples,original);
  assert.ok(card.includes('toolAreaPath(row.toolSamples??Array(60).fill(null),scale)'));
});

test('孤立工具正样本用 x±0.5 窄面积，边缘夹在0至240且不跨未知秒',()=>{
  for(const [index,expected] of [
    [0,'M0.00,72.00 L0.00,37.00 L0.50,37.00 L0.50,72.00 Z '],
    [20,'M80.86,72.00 L80.86,37.00 L81.86,37.00 L81.86,72.00 Z '],
    [59,'M239.50,72.00 L239.50,37.00 L240.00,37.00 L240.00,72.00 Z '],
  ]){
    const samples=Array(60).fill(null);samples[index]=10;
    assert.equal(toolAreaPath(samples,20),expected);
    samples[index]=0;assert.equal(toolAreaPath(samples,20),'');
  }
  const samples=Array(60).fill(null);samples[20]=10;samples[22]=20;
  const original=[...samples],area=toolAreaPath(samples,20);
  assert.equal((area.match(/M/g)||[]).length,2);assert.equal((area.match(/Z/g)||[]).length,2);
  assert.doesNotMatch(area,/L81\.86,37\.00 L8[89]/);assert.deepEqual(samples,original);
});

test('工具全未知为空、已知零不造高面积，超量程截顶不修改原样本',()=>{
  const unknown=Object.freeze(Array(60).fill(null));assert.equal(toolAreaPath(unknown,20),'');
  const zeros=Object.freeze(Array(60).fill(0)),baseline=toolAreaPath(zeros,20);
  const points=[...baseline.matchAll(/(-?\d+\.\d+),(-?\d+\.\d+)/g)];
  assert.ok(points.length>0);assert.ok(points.every(match=>Number(match[2])===72));
  const samples=Array(60).fill(null);samples[0]=4000;samples[1]=1000;samples[59]=3000;
  const original=[...samples],area=toolAreaPath(Object.freeze(samples),2000);
  assert.equal(area,'M0.00,72.00 L0.00,2.00 L4.07,37.00 L4.07,72.00 Z M239.50,72.00 L239.50,2.00 L240.00,2.00 L240.00,72.00 Z ');
  assert.deepEqual(samples,original);
  assert.ok([...area.matchAll(/(-?\d+\.\d+),(-?\d+\.\d+)/g)].every(match=>Number(match[1])>=0&&Number(match[1])<=240&&Number(match[2])>=2&&Number(match[2])<=72));
});

test('正文和思考未知展示为连续零轴，孤立增量与未知首尾连接且不修改样本',()=>{
  const samples=Array(60).fill(null),baseline=zeroFilledGraphPath(samples,20);
  assert.equal(baseline,graphPaths(Array(60).fill(0),20));
  assert.equal((baseline.match(/M/g)||[]).length,1);assert.equal((baseline.match(/ L/g)||[]).length,59);
  assert.ok(samples.every(value=>value===null));
  samples[20]=10;samples[22]=20;samples[30]=0;
  const original=[...samples],path=zeroFilledGraphPath(samples,20);
  assert.equal(path,graphPaths(samples.map(value=>value===null?0:value),20));
  assert.ok(path.startsWith('M0.00,72.00 '));assert.ok(path.endsWith('L240.00,72.00 '));
  assert.ok(path.includes('L77.29,72.00 L81.36,37.00 L85.42,72.00 L89.49,2.00 L93.56,72.00'));
  assert.equal((path.match(/M/g)||[]).length,1);assert.doesNotMatch(path,/[HVCSQTA]/);
  assert.deepEqual(samples,original);assert.equal((graphPaths(samples,20).match(/M/g)||[]).length,3);
  // 窗口边缘若是真实非零，不另造额外的起落样本；超量程仍按原规则截顶。
  samples[0]=30;samples[59]=10;
  const edges=[...samples];
  assert.ok(zeroFilledGraphPath(samples,20).startsWith('M0.00,2.00 '));
  assert.ok(zeroFilledGraphPath(samples,20).endsWith('L240.00,37.00 '));assert.deepEqual(samples,edges);
});

test('真实思考未知及筛选峰值不受三通道绘图或展示补零影响',()=>{
  let now=100000;
  const monitor=new TokenMonitor({now:()=>now}),agent={id:'zero-visual',status:'running'};
  monitor.attach(agent);monitor.frame(agent,{type:'start',attemptId:'a'});now=101000;
  let row=monitor.snapshot().rows[0];
  assert.equal(row.reasoningRate,null);assert.equal(row.reasoningState,'unobserved');
  assert.ok(row.reasoningSamples.every(value=>value===null));
  assert.notEqual(zeroFilledGraphPath(row.reasoningSamples,chartScale(row,'triple')),'');
  monitor.frame(agent,{type:'chunk',attemptId:'a',index:0,time:now,chunk:{type:'reasoning-delta',index:0,text:'思考'}});
  now=102000;row=monitor.snapshot().rows[0];
  assert.equal(row.reasoningRate,2);assert.equal(row.reasoningPeak,2);assert.ok(row.reasoningSamples.some(value=>value===null));
  monitor.frame(agent,{type:'end',attemptId:'a',outcome:{kind:'committed'}});monitor.status(agent,'idle');
  now=103000;row=monitor.snapshot().rows[0];assert.equal(row.reasoningRate,null);
  const original=structuredClone(row),retained=retainInRunning(row),scale=chartScale(row,'triple');
  zeroFilledGraphPath(row.reasoningSamples,scale);toolAreaPath(row.toolSamples,scale);zeroFilledGraphPath(row.textSamples,scale);
  assert.deepEqual(row,original);assert.equal(retainInRunning(row),retained);assert.equal(chartScale(row,'triple'),scale);
  assert.ok(card.includes("const reasoningUnknown=row.reasoningRate===null&&row.reasoningState==='unobserved'&&row.rate!==null;"));
  assert.ok(card.includes('metricText(value,stale,isReasoning&&reasoningUnknown)'));
  assert.equal(metricText(row.reasoningRate,false,true),'≈ 0.0');assert.equal(row.reasoningRate,null);
});

test('正文和思考的补零口径在双语悬停、无障碍、统计口径和元信息中一致',()=>{
  for(const [locale,zero,otherGap] of [['zh',/未知.*(?:按 0|补零)/,/正文.*(?:合计|留空)/],['en',/unknown.*(?:as zero|zero)/i,/text.*(?:total|gaps)/i]]){
    for(const key of ['accuracy','graph','reasoningNotice','reasoningHelp','channels'])assert.match(dictionaries[locale][key],zero,locale+': '+key);
    assert.match(dictionaries[locale].channels,otherGap);
    assert.match(dictionaries[locale].textHelp,zero);
    assert.match(dictionaries[locale].textHelp,/—/);
    const sharedZero=locale==='zh'?/正文和思考曲线将未知秒按 0 补画/:/Text and reasoning lines display unknown seconds as zero/i;
    for(const key of ['accuracy','graph','channels'])assert.match(dictionaries[locale][key],sharedZero);
    assert.match(JSON.parse(read(`locale/${locale}.json`)).meta.description,sharedZero);
  }
  assert.ok(client.includes("t(triple?'graph':'graphSingle')"));
  assert.ok(client.includes("triple?h('p',null,t('reasoningNotice')):null"));
  assert.ok(card.includes("title:t(channel+'Help')"));
});

test('未知思考以统一零值占位，但过期、不完整及其它通道未知优先显示破折号',()=>{
  assert.equal(metricText(null,false,true),'≈ 0.0');assert.equal(metricText(0,false,false),'≈ 0.0');
  assert.equal(metricText(1.25,false,false),'≈ 1.3');assert.equal(metricText(2500,false,false),'≈ 2500.0');
  assert.equal(metricText(null,false,false),'—');
  for(const unknown of [false,true])for(const value of [null,0,18.5])assert.equal(metricText(value,true,unknown),'—');
  assert.ok(card.includes("row.reasoningRate===null&&row.reasoningState==='unobserved'&&row.rate!==null"));
  assert.ok(card.includes("const isReasoning=channel==='reasoning';"));
  assert.ok(card.includes('metricText(value,stale,isReasoning&&reasoningUnknown)'));
  assert.doesNotMatch(card,/t\('unobserved'\)|tm-unobserved/);
});

test('三类独立通道之和、工具统计边界和共享合计轴在切换、统计口径与双语介绍一致',()=>{
  for(const [locale,labels,sum,tools,sameScale,noStack] of [
    ['zh',/正文.*思考.*工具/,/三个独立通道之和为合计|合计为三个独立通道之和|三者之和为合计/,/工具调用名称和参数.*不含工具返回结果/,/相同.*合计.*刻度|合计峰值.*刻度.*相同/,/不堆叠/],
    ['en',/text.*reasoning.*tool/i,/three independent channels.*(?:sum|total)|sum of three independent channels|They sum to total/i,/tool-call names and arguments, not tool results/i,/same.*total.*scale|total.*same scale/i,/without stacking/i],
  ]){
    const dict=dictionaries[locale];
    for(const key of ['subtitleTriple','modeTriple','graph','reasoningNotice','channels'])assert.match(dict[key],labels,locale+': '+key);
    for(const key of ['totalHelp','graph','reasoningNotice','channels'])assert.match(dict[key],sum,locale+': '+key);
    for(const key of ['totalHelp','singleHelp','channels'])assert.match(dict[key],tools,locale+': '+key);
    assert.match(dict.channels,sameScale);assert.match(dict.channels,noStack);
    const meta=JSON.parse(read(`locale/${locale}.json`)).meta.description;
    assert.match(meta,labels);assert.match(meta,noStack);
    assert.match(meta,locale==='zh'?/三个独立通道之和/:/sum of three independent channels/i);
    assert.match(meta,locale==='zh'?/工具名称和参数.*不含工具返回结果/:/tool-call names\s*\/\s*arguments.*exclude returned results/i);
    assert.match(meta,locale==='zh'?/合计峰值.*不随切换跳轴/:/total peak.*no mode-switch axis jump/i);
    assert.match(dict.scaleHelp,locale==='zh'?/合计峰值/:/total peak/);
    assert.match(dict.textHelp,locale==='zh'?/仅 text-delta.*不含思考、工具调用或工具返回结果/:/text-delta only.*excluding reasoning, tool calls and tool results/i);
    assert.match(dict.toolHelp,locale==='zh'?/不含工具返回结果或工具执行耗时/:/not tool results or tool execution time/i);
  }
  assert.ok(card.includes("t(triple?'graph':'graphSingle')"));
  assert.ok(card.includes("t('peak')+' '+number(chartPeak(row))"));
  assert.ok(client.includes("triple?h('p',null,t('reasoningNotice')):null"));
});

test('三类数字使用同一紧凑字号和行高，不按未知状态切换样式或固定截断行高',()=>{
  assert.match(client,/\.tm-channel\{[^}]*column-gap:3px;row-gap:0;[^}]*align-items:center;[^}]*flex-wrap:wrap;[^}]*margin-top:0;min-height:19\.2px/);
  assert.match(client,/\.tm-channel-label\{[^}]*gap:3px;[^}]*overflow-wrap:anywhere;[^}]*font-size:11px;line-height:1\.2/);
  assert.match(client,/\.tm-rate\{font-size:16px;line-height:1\.2;[^}]*white-space:nowrap;[^}]*font-variant-numeric:tabular-nums/);
  assert.match(client,/\.tm-chart-scale\{margin-top:3px;/);assert.doesNotMatch(client,/tm-unobserved/);
  const channelRule=client.match(/\.tm-channel\{([^}]*)\}/)[1];
  assert.doesNotMatch(channelRule,/(?:^|;)height:|overflow:hidden|flex-wrap:nowrap/);
  assert.ok(client.includes("h('span',{className:'tm-rate','aria-label':!stale&&isReasoning&&reasoningUnknown?t('reasoningZeroHelp'):undefined}"));
});

test('未知数字占位零的统计口径、悬停、无障碍与双语介绍说明一致',()=>{
  for(const [locale,placeholder,zero] of [['zh',/≈ 0\.0.*占位|占位.*≈ 0\.0/,/不代表实测/],['en',/≈ 0\.0.*placeholder/i,/not (?:a )?measured zero|neither is measured zero/i]]){
    for(const key of ['reasoningNotice','reasoningHelp','reasoningZeroHelp','channels'])assert.match(dictionaries[locale][key],placeholder,locale+': '+key);
    for(const key of ['reasoningNotice','reasoningHelp','reasoningZeroHelp'])assert.match(dictionaries[locale][key],zero,locale+': '+key);
    assert.match(JSON.parse(read(`locale/${locale}.json`)).meta.description,placeholder);
  }
});

test('说明移至底部统计口径，默认折叠且无悬空无障碍引用',()=>{
  for(const phrase of ['可见思考接收速率（估算）','Visible reasoning receive rate (estimated)',
    '速率为上一完整秒，图为最近 60 秒历史；累计值截至最后一次快照','Rates show the last complete second. Charts show 60 seconds of history. Cumulative values are as of the last snapshot',
    '未观测不代表没有内部推理','Unobserved does not mean no internal reasoning',
    '0 仅表示该秒未收到思考增量','zero means no reasoning delta arrived that second',
    '不是模型内部真实 tokens/s','not true internal model tokens/s','正文和思考曲线将未知秒按 0 补画','Text and reasoning lines display unknown seconds as zero'])assert.ok(client.includes(phrase),phrase);
  assert.doesNotMatch(client,/阶梯|dashed steps/);
  const footerStart=client.indexOf("h('footer',{className:'tm-footer'}");
  assert.ok(footerStart>0);
  const beforeFooter=client.slice(0,footerStart),footer=client.slice(footerStart);
  assert.ok(footer.includes("h('details',null,h('summary',null,t('details'))"));
  for(const key of ['timeHelp','reasoningHelp','scaleHelp','runningHelp','filterHelp']){
    assert.ok(footer.includes("h('p',null,t('"+key+"'))"),key);
    assert.ok(!beforeFooter.includes("h('p',null,t('"+key+"'))"),key+' 不应常驻');
  }
  assert.ok(footer.includes("h('p',null,t(triple?'channels':'singleHelp'))"));
  assert.ok(footer.includes("triple?h('p',null,t('reasoningNotice')):null"));
  assert.doesNotMatch(client,/tm-measurehelp|tm-filterhelp|measureHelpId|helpId/);
  assert.doesNotMatch(client.slice(client.indexOf('        function Monitor(')),/aria-describedby/);
  assert.ok(!beforeFooter.includes("t('scale')"));
  assert.match(client,/className:'tm-body'\},\s*visible.length/);
  assert.match(client,/\.tm-channel-label\{[^}]*max-width:100%;[^}]*overflow-wrap:anywhere/);
  assert.match(client,/\.tm-swatch\{[^}]*flex-shrink:0/);assert.doesNotMatch(client,/aria-live/);
});
