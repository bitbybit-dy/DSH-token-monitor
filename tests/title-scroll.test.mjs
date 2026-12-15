import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const client=readFileSync(new URL('../client.js',import.meta.url),'utf8');
const source=client.slice(client.indexOf('    function titleScrollPlan('),client.indexOf('    function graphPaths('));
// 仅运行数值计划与测量/动画端口，不初始化 React、不构造 DOM，也不替代真实页面验收。
const {titleScrollPlan,startTitleScroll}=runInNewContext(source+'\n({titleScrollPlan,startTitleScroll})');

function fixture({width=200,textWidth=480,hidden=false,reduced=false}={}) {
  const dimensions={width,textWidth},flags={hidden,reduced},listeners={},animations=[];
  let state,stops=0;
  const listen=(key,listener)=>{listeners[key]=listener;return()=>{delete listeners[key];stops++;};};
  const controller=startTitleScroll({
    measure:()=>dimensions,isHidden:()=>flags.hidden,isReduced:()=>flags.reduced,
    animate(keyframes,options){
      const animation={keyframes,options,cancelled:0,paused:0,played:0,
        cancel(){this.cancelled++;},pause(){this.paused++;},play(){this.played++;}};
      animations.push(animation);return animation;
    },
    onState:value=>{state=value;},onResize:listener=>listen('resize',listener),
    onReduced:listener=>listen('reduced',listener),onVisible:listener=>listen('visible',listener),
  });
  return {dimensions,flags,listeners,animations,controller,get state(){return state;},get stops(){return stops;}};
}

test('标题计划：只滚动溢出文本，起止各3秒、等速左移后直接重置',()=>{
  for(const [width,text] of [[200,200],[200,100],[0,500],[-1,500],[NaN,500],[100,Infinity]])assert.equal(titleScrollPlan(width,text),null);
  const plan=titleScrollPlan(200,480);
  assert.equal(plan.options.duration,16000);
  assert.equal(plan.options.iterations,Infinity);
  assert.equal(plan.options.easing,'linear');
  const [start,move,end,hold]=plan.keyframes;
  assert.equal(start.transform,'translateX(0px)');assert.equal(start.offset,0);
  assert.equal(move.transform,start.transform);assert.equal(move.offset*plan.options.duration,3000);
  assert.equal(end.transform,'translateX(-280px)');
  assert.equal((end.offset-move.offset)*plan.options.duration,10000);
  assert.equal((hold.offset-end.offset)*plan.options.duration,3000);
  assert.equal(hold.transform,end.transform);assert.equal(hold.offset,1);
  assert.equal(titleScrollPlan(200,200.2).keyframes[2].transform,'translateX(-1px)');
});

test('短标题不滚；长标题使用完整视口，不为已移除按钮预留宽度',()=>{
  const f=fixture({width:200,textWidth:200});
  assert.equal(f.animations.length,0);assert.equal(f.state.scrolling,false);
  f.dimensions.textWidth=480;f.listeners.resize();
  assert.equal(f.animations.length,1);
  assert.equal(f.animations[0].keyframes[2].transform,'translateX(-280px)');
  assert.equal(f.state.scrolling,true);
  f.controller.dispose();
});

test('重复测量不重启动画，尺寸或字体宽度改变才重新规划；缩为短标题即取消',()=>{
  const f=fixture();
  const first=f.animations[0];
  for(let count=0;count<60;count++)f.listeners.resize();
  assert.equal(f.animations.length,1);assert.equal(first.cancelled,0);
  f.dimensions.width=240;f.listeners.resize();
  assert.equal(first.cancelled,1);assert.equal(f.animations.length,2);
  assert.equal(f.animations[1].keyframes[2].transform,'translateX(-240px)');
  f.dimensions.textWidth=500;f.listeners.resize();
  assert.equal(f.animations.length,3);
  f.dimensions.width=600;f.listeners.resize();
  assert.equal(f.animations[2].cancelled,1);assert.equal(f.state.scrolling,false);
  f.controller.dispose();
});

test('只保留后台自动暂停；恢复页面继续，后台resize新动画保持暂停',()=>{
  const f=fixture();
  const first=f.animations[0];
  assert.equal(first.played,1);
  assert.equal('toggle' in f.controller,false);
  assert.equal('paused' in f.state,false);
  f.flags.hidden=true;f.listeners.visible();assert.equal(first.paused,1);
  f.dimensions.width=210;f.listeners.resize();
  const second=f.animations[1];assert.equal(second.paused,1);assert.equal(second.played,0);
  f.flags.hidden=false;f.listeners.visible();assert.equal(second.played,1);
  f.flags.hidden=true;f.listeners.visible();assert.equal(second.paused,2);
  f.flags.hidden=false;f.listeners.visible();assert.equal(second.played,2);
  f.controller.dispose();
});

test('减少动态时不创建动画，偏好变更取消并可恢复；后台初始不播放',()=>{
  const f=fixture({reduced:true,hidden:true});
  assert.equal(f.animations.length,0);assert.equal(f.state.scrolling,false);
  f.flags.reduced=false;f.listeners.reduced();
  assert.equal(f.animations.length,1);assert.equal(f.animations[0].paused,1);assert.equal(f.animations[0].played,0);
  f.flags.hidden=false;f.listeners.visible();assert.equal(f.animations[0].played,1);
  f.flags.reduced=true;f.listeners.reduced();assert.equal(f.animations[0].cancelled,1);assert.equal(f.state.scrolling,false);
  f.controller.dispose();
});

test('卸载清理全部订阅和动画，迟到测量不产生新资源',()=>{
  const f=fixture(),resize=f.listeners.resize,first=f.animations[0];
  f.controller.dispose();
  assert.equal(f.stops,3);assert.equal(Object.keys(f.listeners).length,0);assert.equal(first.cancelled,1);
  f.dimensions.width=100;resize();
  assert.equal(f.animations.length,1);
});

test('标题组件保持稳定类型、完整文本与tooltip，不再创建暂停播放按钮',()=>{
  const start=client.indexOf('function ScrollingTitle('),monitor=client.indexOf('function Monitor(');
  assert.ok(start>0&&start<monitor);
  const component=client.slice(start,monitor);
  assert.ok(component.includes('},[text]);'));
  assert.ok(component.includes("'aria-hidden':true},text"));
  assert.ok(component.includes("title:tooltip,'data-scrolling':scrolling"));
  assert.doesNotMatch(component,/h\('button'|controller|paused|aria-pressed/);
  assert.doesNotMatch(client,/tm-name-toggle|pauseTitle|resumeTitle|width-22/);
  assert.ok(component.includes('observer.observe(element);observer.observe(measureElement)'));
  assert.ok(component.includes('observer.disconnect()'));
  assert.ok(component.includes("reduced.removeEventListener('change',listener)"));
  assert.ok(component.includes("document.removeEventListener('visibilitychange',listener)"));
  assert.ok(client.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(client.includes("h(ScrollingTitle,{text:title,tooltip:(row.title||t('unnamed'))+'\\n'+row.id})"));
});
