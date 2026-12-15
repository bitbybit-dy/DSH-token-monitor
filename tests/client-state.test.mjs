import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const client=readFileSync(new URL('../client.js',import.meta.url),'utf8');
const source=client.slice(client.indexOf('    const storageKey ='),client.indexOf('\n    return {\n      inject:'));
// 仅执行独立数据协调器和计时调度函数，不构造 React、DOM 或替代页面。
const load=(globals={})=>runInNewContext(source+'\n({readLayout,createMonitorState,persistLayout,startMonitorFeed,createDockCoordinator,openMonitorDock,createEmbedRegistry,changePlacement})',{AbortController,...globals});
const {createMonitorState,createDockCoordinator,startMonitorFeed,openMonitorDock,createEmbedRegistry,changePlacement}=load();
const initial=()=>({position:{x:120,y:80},collapsed:true,mode:'single',placement:'floating'});
const state=()=>createMonitorState(initial(),()=>{});
const view=(sessionId,id,paneId,visible=true,revision=0)=>({sessionId,panel:{id:paneId,isFloating:false},tab:{id,visible,navigation:{revision}}});
const settle=async()=>{await Promise.resolve();await Promise.resolve();};

function platform(){
  let serial=0,now=0,hidden=false,visible;
  const timeouts=new Map(),intervals=new Map();
  return {
    timeouts,intervals,
    now:()=>now,isHidden:()=>hidden,
    setTimeout(fn,ms){const id=++serial;timeouts.set(id,{fn,ms});return id;},
    clearTimeout(id){timeouts.delete(id);},
    setInterval(fn,ms){const id=++serial;intervals.set(id,{fn,ms});return id;},
    clearInterval(id){intervals.delete(id);},
    onVisible(fn){visible=fn;return()=>{visible=undefined;};},
    advance(ms){now+=ms;},
    runTimeout(ms){const entry=[...timeouts].find(([,task])=>task.ms===ms);assert.ok(entry,`缺少 ${ms}ms 调度`);timeouts.delete(entry[0]);entry[1].fn();},
    visibility(value){hidden=value;visible?.();},
    get hasVisibleListener(){return !!visible;},
  };
}
function connection(){
  let generation={},listener;
  const calls=[];
  return {
    calls,
    generation:{getSnapshot:()=>generation,subscribe(fn){listener=fn;return()=>{listener=undefined;};}},
    rpc:{call(channel,endpoint,payload,signal){
      assert.equal(channel,'/api');assert.equal(endpoint,'token-monitor/snapshot');
      return new Promise((resolve,reject)=>{calls.push({signal,resolve,reject});signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});});
    }},
    change(value){generation=value;listener?.();},
    get hasSubscriber(){return !!listener;},
  };
}

test('旧布局升级仍默认悬浮及全部；只保存通用筛选，不保存会话 id 或快照',()=>{
  let encoded='{"x":20,"y":30,"collapsed":true,"mode":"single"}';
  const api=load({localStorage:{getItem:()=>encoded,setItem(_key,value){encoded=value;}}});
  const layout=api.readLayout();
  assert.equal(layout.placement,'floating');assert.equal(layout.collapsed,true);assert.equal(layout.mode,'single');
  assert.equal(layout.filter,'all');
  const store=api.createMonitorState(layout,api.persistLayout);
  store.patch({snapshot:{private:'not stored'}});store.set('filter','session-a');store.set('placement','sidebar');
  const saved=JSON.parse(encoded);
  assert.deepEqual(saved,{x:20,y:30,collapsed:true,mode:'single',placement:'sidebar',filter:'all'});
  assert.equal(api.readLayout().placement,'sidebar');
  assert.equal(store.getSnapshot().filter,'session-a');
  encoded='{"placement":"invalid"}';assert.equal(api.readLayout().placement,'floating');
  encoded='null';assert.equal(api.readLayout().placement,'floating');
});

test('单/三布局沿用原存储键，旧 single 保留，dual/非法/缺失迁移 triple 并可持久化往返',()=>{
  for(const [stored,expected] of [['single','single'],['triple','triple'],['dual','triple'],['invalid','triple'],[null,'triple'],[undefined,'triple']]){
    let encoded=JSON.stringify({x:20,y:30,collapsed:true,mode:stored,placement:'sidebar',filter:'running'});
    const keys=[];
    const api=load({localStorage:{getItem(key){keys.push(key);return encoded;},setItem(key,value){keys.push(key);encoded=value;}}});
    const layout=api.readLayout();
    assert.equal(layout.mode,expected);assert.equal(layout.position.x,20);assert.equal(layout.position.y,30);
    assert.equal(layout.collapsed,true);assert.equal(layout.placement,'sidebar');assert.equal(layout.filter,'running');
    const store=api.createMonitorState(layout,api.persistLayout);
    store.set('mode',expected==='single'?'triple':'single');
    assert.equal(JSON.parse(encoded).mode,expected==='single'?'triple':'single');
    assert.equal(api.readLayout().mode,expected==='single'?'triple':'single');
    store.set('mode',expected);
    assert.equal(api.readLayout().mode,expected);
    assert.deepEqual(JSON.parse(encoded),{x:20,y:30,collapsed:true,mode:expected,placement:'sidebar',filter:'running'});
    assert.ok(keys.every(key=>key==='dsh.token-monitor.layout.v1'));
  }
  for(const encoded of ['{}','null','[]','true','broken JSON']){
    assert.equal(load({localStorage:{getItem:()=>encoded}}).readLayout().mode,'triple');
  }
  const blocked=load({localStorage:{getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}}});
  const store=blocked.createMonitorState(blocked.readLayout(),blocked.persistLayout);
  assert.equal(store.getSnapshot().mode,'triple');
  assert.doesNotThrow(()=>store.set('mode','single'));assert.equal(store.getSnapshot().mode,'single');
  assert.doesNotThrow(()=>store.set('mode','triple'));assert.equal(store.getSnapshot().mode,'triple');
});

test('运行中偏好立即落盘，状态重建和初始化位置写入后仍恢复',()=>{
  let encoded='{}';
  const api=load({localStorage:{getItem:()=>encoded,setItem(_key,value){encoded=value;}}});
  const store=api.createMonitorState(api.readLayout(),api.persistLayout);
  store.set('filter','running');
  assert.equal(JSON.parse(encoded).filter,'running');
  const restored=api.createMonitorState(api.readLayout(),api.persistLayout);
  assert.equal(restored.getSnapshot().filter,'running');
  restored.set('position',{x:12,y:80});
  assert.equal(JSON.parse(encoded).filter,'running');
  assert.equal(api.createMonitorState(api.readLayout(),api.persistLayout).getSnapshot().filter,'running');
  restored.set('filter','all');
  assert.equal(JSON.parse(encoded).filter,'all');
  assert.equal(api.createMonitorState(api.readLayout(),api.persistLayout).getSnapshot().filter,'all');
});

test('具体会话只留内存，切模式折叠停靠不覆盖最近的通用偏好',()=>{
  let encoded='{"filter":"running"}';
  const api=load({localStorage:{getItem:()=>encoded,setItem(_key,value){encoded=value;}}});
  const store=api.createMonitorState(api.readLayout(),api.persistLayout);
  store.set('filter','PRIVATE_SESSION_ID');
  for(const [key,value] of [['mode','single'],['collapsed',true],['placement','sidebar'],['position',{x:80,y:120}]])store.set(key,value);
  assert.equal(store.getSnapshot().filter,'PRIVATE_SESSION_ID');
  assert.equal(JSON.parse(encoded).filter,'running');
  assert.ok(!encoded.includes('PRIVATE_SESSION_ID'));
  const restored=api.createMonitorState(api.readLayout(),api.persistLayout);
  assert.equal(restored.getSnapshot().filter,'running');
  restored.set('filter','all');restored.set('filter','another-session');
  assert.equal(JSON.parse(encoded).filter,'all');
});

test('筛选缺失、非法或损坏时安全默认全部，存储受限不影响内存选择',()=>{
  for(const encoded of ['{}','null','[]','true','broken JSON','{"filter":"session-a"}','{"filter":null}','{"filter":0}']){
    const api=load({localStorage:{getItem:()=>encoded}});
    assert.equal(api.readLayout().filter,'all');
    assert.equal(api.createMonitorState(api.readLayout(),()=>{}).getSnapshot().filter,'all');
  }
  assert.equal(createMonitorState({...initial(),filter:'session-a'},()=>{}).getSnapshot().filter,'all');
  const api=load({localStorage:{getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}}});
  const store=api.createMonitorState(api.readLayout(),api.persistLayout);
  assert.doesNotThrow(()=>store.set('filter','running'));
  store.set('mode','single');store.set('position',{x:10,y:20});
  assert.equal(store.getSnapshot().filter,'running');
});

test('共享状态切换不丢筛选、模式、坐标、折叠或当前快照',()=>{
  const store=state();let notifications=0;
  const stop=store.subscribe(()=>notifications++);
  const snapshot={version:2,rows:[{id:'a'}]};
  store.set('filter','a');store.patch({snapshot});
  const docks=createDockCoordinator(store),token={};
  docks.update(token,view('s','tab1','pane1'));
  docks.claim(token);
  for(let index=0;index<10;index++){
    store.set('placement','floating');docks.claim(token);
    const current=store.getSnapshot();
    assert.equal(current.filter,'a');assert.equal(current.snapshot,snapshot);assert.equal(current.mode,'single');
    assert.equal(current.position.x,120);assert.equal(current.collapsed,true);
  }
  assert.ok(notifications>0);stop();const count=notifications;
  store.patch({health:'connected'});assert.equal(notifications,count);
});

test('停靠切换到内嵌后记忆位置，只关闭指定标签并取消原停靠意图',()=>{
  let encoded='{"x":20,"y":30,"collapsed":true,"mode":"single","filter":"running"}';
  const {readLayout,persistLayout}=load({localStorage:{getItem:()=>encoded,setItem(_key,value){encoded=value;}}});
  const store=createMonitorState(readLayout(),persistLayout);
  const docks=createDockCoordinator(store),token={};
  const snapshot={version:2,rows:[{id:'a'}]};
  const pending={sessionId:'s',tabId:'monitor'};
  docks.update(token,view('s','monitor','pane'));
  docks.request(pending);
  store.patch({snapshot,dockRequest:pending,dockFocusRequest:pending,navigationError:'dockFailed'});
  store.set('filter','a');
  let closed=0;
  const notifications=[];
  store.subscribe(()=>notifications.push(store.getSnapshot().placement));
  changePlacement(store,docks,'embedded',()=>{closed++;assert.equal(store.getSnapshot().placement,'embedded');});
  assert.equal(closed,1);
  assert.deepEqual(notifications,['embedded']);
  assert.equal(readLayout().placement,'embedded');
  assert.equal(readLayout().filter,'running');
  assert.equal(store.getSnapshot().snapshot,snapshot);
  assert.equal(store.getSnapshot().filter,'a');
  for(const key of ['activeDock','dockRequest','dockFocusRequest','navigationError'])assert.equal(store.getSnapshot()[key],null);
  changePlacement(store,docks,'floating');
  assert.equal(readLayout().placement,'floating');
  assert.equal(store.getSnapshot().position.x,20);
  assert.equal(store.getSnapshot().collapsed,true);
  assert.equal(store.getSnapshot().mode,'single');
  assert.equal(store.getSnapshot().placementFocus,2);
  assert.equal(closed,1);
});

test('嵌入位置只认选中会话的单一实例，卸载后可转交或提示找回',()=>{
  const embeds=createEmbedRegistry(),a={},duplicate={},b={};
  let changes=0;
  const stop=embeds.subscribe(()=>changes++);
  const removeA=embeds.mount('a',a),removeDuplicate=embeds.mount('a',duplicate),removeB=embeds.mount('b',b);
  assert.equal(embeds.owner('a'),a);assert.equal(embeds.owner('b'),b);
  assert.equal(embeds.owner(undefined),undefined);
  removeA();assert.equal(embeds.owner('a'),duplicate);
  removeDuplicate();assert.equal(embeds.owner('a'),undefined);
  assert.equal(changes,5);stop();removeB();assert.equal(changes,5);
});

test('内嵌不被已恢复的右栏抢占，用户重新打开右栏才改变位置',()=>{
  const store=state(),token={},docks=createDockCoordinator(store,()=>2);
  changePlacement(store,docks,'embedded');
  docks.update(token,view('s','monitor','p',true,2));
  docks.update(token,view('s','monitor','p',false,2));
  docks.update(token,view('s','monitor','p',true,2));
  assert.equal(store.getSnapshot().placement,'embedded');
  docks.update(token,view('s','monitor','p',true,3));
  assert.equal(store.getSnapshot().placement,'sidebar');
  assert.equal(store.getSnapshot().activeDock,token);
});

test('恢复或后台正文挂载不夺走浮窗；新导航和显式切换才取得显示权',()=>{
  const store=state(),docks=createDockCoordinator(store,(session,id)=>session==='s'&&id==='old'?3:0);
  const old={},fresh={};
  docks.update(old,view('s','old','p1',true,3)); // 插件重载前已存在的 occurrence。
  assert.equal(store.getSnapshot().placement,'floating');
  docks.update(fresh,view('s','new','p2',false,1));
  assert.equal(store.getSnapshot().placement,'floating');
  docks.update(fresh,view('s','new','p2',true,2));
  assert.equal(store.getSnapshot().placement,'sidebar');assert.equal(store.getSnapshot().activeDock,fresh);
  store.set('placement','floating');docks.update(fresh,view('s','new','p2',true,2));
  assert.equal(store.getSnapshot().placement,'floating');
});

test('恢复标签首次显式导航和重载后的revision递增都可取得显示权',()=>{
  const store=state(),docks=createDockCoordinator(store,(_session,id)=>id==='old'?4:0);
  const restored={},reloaded={};
  docks.update(restored,view('s','restored','p1',true,1));
  assert.equal(store.getSnapshot().placement,'sidebar');assert.equal(store.getSnapshot().activeDock,restored);
  store.set('placement','floating');
  docks.update(reloaded,view('s','old','p2',true,4));
  assert.equal(store.getSnapshot().placement,'floating');
  docks.update(reloaded,view('s','old','p2',true,5));
  assert.equal(store.getSnapshot().placement,'sidebar');assert.equal(store.getSnapshot().activeDock,reloaded);
});

test('原生引导和菜单导航接管正文并请求焦点，恢复标签不抢焦点',()=>{
  const store=state(),docks=createDockCoordinator(store),token={};
  docks.update(token,view('s','monitor','p1',true,0));
  assert.equal(store.getSnapshot().placement,'floating');
  assert.equal(store.getSnapshot().dockFocusRequest,undefined);
  store.patch({navigationError:'dockFailed'});
  docks.update(token,view('s','monitor','p1',true,1));
  assert.equal(store.getSnapshot().activeDock,token);
  assert.equal(store.getSnapshot().dockFocusRequest.sessionId,'s');
  assert.equal(store.getSnapshot().dockFocusRequest.tabId,'monitor');
  assert.equal(store.getSnapshot().navigationError,null);
  store.patch({dockFocusRequest:null});
  docks.update(token,view('s','monitor','p1',false,1));
  docks.update(token,view('s','monitor','p1',true,1));
  assert.equal(store.getSnapshot().dockFocusRequest,null);
});

test('原生导航不覆盖显式停靠目标和合并后的焦点请求',()=>{
  const store=state(),docks=createDockCoordinator(store),old={},survivor={};
  const target={sessionId:'s',tabId:'survivor'};
  docks.request(target);store.patch({dockRequest:target,dockFocusRequest:target});
  docks.update(old,view('s','old','floating',true,1));
  assert.equal(store.getSnapshot().dockRequest,target);
  assert.equal(store.getSnapshot().dockFocusRequest,target);
  docks.update(survivor,view('s','survivor','dock',true,1));
  assert.equal(store.getSnapshot().activeDock,survivor);
  assert.equal(store.getSnapshot().dockRequest,target);
  assert.equal(store.getSnapshot().dockFocusRequest,target);
  docks.update(old,view('s','old','floating',true,2));
  assert.equal(store.getSnapshot().dockFocusRequest,target);
});

test('已关闭停靠目标不阻挡新的原生导航；旧 Body 不能重新取得显示权',()=>{
  const store=state(),available=new Set(['s/a','s/closed','s/new']);
  const docks=createDockCoordinator(store,()=>0,target=>available.has(target.sessionId+'/'+target.tabId));
  const a={},closed={},fresh={};
  docks.update(a,view('s','a','p1',true,1));
  const target={sessionId:'s',tabId:'closed'};
  docks.request(target);store.patch({dockRequest:target,dockFocusRequest:target});
  available.delete('s/closed');
  docks.update(fresh,view('s','new','p2',true,1));
  assert.equal(store.getSnapshot().activeDock,fresh);
  assert.equal(store.getSnapshot().dockRequest,null);
  assert.equal(store.getSnapshot().dockFocusRequest.tabId,'new');
  docks.update(closed,view('s','closed','p3',true,3));
  assert.equal(docks.views.has(closed),false);
  assert.equal(store.getSnapshot().activeDock,fresh);
});

test('其它会话的新导航取代旧停靠意图，不把同 id 当作同一个目标',()=>{
  const store=state(),docks=createDockCoordinator(store,()=>0,()=>true),a={},b={};
  docks.update(a,view('s1','same','p1',true,1));
  const target={sessionId:'s1',tabId:'same'};
  docks.request(target);store.patch({dockRequest:target,dockFocusRequest:target});
  // 请求尚未完成时切换会话，目标必须仍按 session + tab 隔离。
  docks.request(target);
  docks.update(b,view('s2','same','p2',true,1));
  assert.equal(store.getSnapshot().activeDock,b);
  assert.equal(store.getSnapshot().dockRequest,null);
  assert.equal(store.getSnapshot().dockFocusRequest.sessionId,'s2');
});

test('已匹配过的延迟停靠目标关闭后，新导航清理旧请求并重新接焦点',()=>{
  const store=state(),available=new Set(['s/old','s/new']);
  const docks=createDockCoordinator(store,()=>0,target=>available.has(target.sessionId+'/'+target.tabId));
  const old={},fresh={},target={sessionId:'s',tabId:'old'};
  docks.update(old,view('s','old','p1',true,0));
  docks.request(target); // choose 已找到旧正文，内部 pending 被消费。
  store.patch({dockRequest:target,dockFocusRequest:target});
  available.delete('s/old');
  docks.update(fresh,view('s','new','p2',true,1));
  assert.equal(store.getSnapshot().activeDock,fresh);
  assert.equal(store.getSnapshot().dockRequest,null);
  assert.equal(store.getSnapshot().dockFocusRequest.tabId,'new');
});

// 使用纯 service port 检查调用顺序与返回值，不模拟宿主 UI 或 DOM。
function sidebarPort(tabs=[],active=null){
  const calls=[];let selected=active,expanded=false;
  return {calls,mounted:{getSnapshot:()=> 's'},tabsIn:()=>tabs,
    isExpanded:()=>expanded,toggleExpanded(){calls.push(['expand']);expanded=!expanded;},
    focus(id){calls.push(['focus',id]);selected=tabs.find(tab=>tab.id===id);},
    dock(id){calls.push(['dock',id]);selected={id:'survivor',kind:'monitor'};},
    openTab(kind){calls.push(['open',kind]);selected={id:'new',kind};},
    active:()=>selected,
  };
}

test('已挂载原生浮动标签合并后使用实际id，不再focus已删除旧页',()=>{
  const sidebar=sidebarPort([{id:'old',kind:'monitor'}]);
  const views=new Map([[{}, {sessionId:'s',tab:{id:'old'},panel:{id:'floating-pane',isFloating:true}}]]);
  const result=openMonitorDock(sidebar,views,'monitor');
  assert.equal(result.sessionId,'s');assert.equal(result.tabId,'survivor');assert.equal(result.deferred,false);
  assert.deepEqual(sidebar.calls,[['expand'],['dock','floating-pane']]);
});

test('未挂载body时聚焦既有标签并延迟停靠，不新建重复页或串会话',()=>{
  const sidebar=sidebarPort([{id:'old',kind:'monitor'}]);
  const views=new Map([[{}, {sessionId:'other',tab:{id:'old'},panel:{id:'wrong-pane',isFloating:true}}]]);
  const result=openMonitorDock(sidebar,views,'monitor');
  assert.equal(result.tabId,'old');assert.equal(result.deferred,true);
  assert.deepEqual(sidebar.calls,[['expand'],['focus','old']]);
});

test('无标签才新开；既有停靠页复用，停靠失败不返回无效目标',()=>{
  const fresh=sidebarPort(),result=openMonitorDock(fresh,new Map(),'monitor');
  assert.equal(result.tabId,'new');assert.equal(result.deferred,false);assert.deepEqual(fresh.calls,[['open','monitor']]);
  const existing=sidebarPort([{id:'old',kind:'monitor'}]);
  const views=new Map([[{}, {sessionId:'s',tab:{id:'old'},panel:{id:'dock-pane',isFloating:false}}]]);
  assert.equal(openMonitorDock(existing,views,'monitor').deferred,false);
  assert.deepEqual(existing.calls,[['expand'],['focus','old']]);
  const bad=sidebarPort([{id:'old',kind:'monitor'}]);bad.dock=()=>{};
  views.values().next().value.panel.isFloating=true;
  assert.throws(()=>openMonitorDock(bad,views,'monitor'),/did not select a monitor/);
});

test('多分栏只有一个正文；显式目标不被另一分栏的候补更新抢走',()=>{
  const store=state(),docks=createDockCoordinator(store),a={},b={};
  docks.update(a,view('s','tab1','p1',true,1));
  assert.equal(store.getSnapshot().activeDock,a);
  docks.request({sessionId:'s',paneId:'p2'});
  docks.update(a,view('s','tab1','p1',true,1));
  docks.update(b,view('s','tab2','p2',true,1));
  assert.equal(store.getSnapshot().activeDock,b);
  docks.update(a,view('s','tab1','p1',true,1));
  assert.equal(store.getSnapshot().activeDock,b);
  docks.claim(a);assert.equal(store.getSnapshot().activeDock,a);
});

test('相同tab id跨会话不串；关闭或隐藏owner立即交接，不自动切悬浮',()=>{
  const store=state(),docks=createDockCoordinator(store),a={},b={};
  docks.update(a,view('s1','tab1','p1'));docks.claim(a);
  docks.update(b,view('s2','tab1','p1',false));
  docks.request({sessionId:'s2',tabId:'tab1'});
  docks.update(b,view('s2','tab1','p1',true));
  assert.equal(store.getSnapshot().activeDock,b);
  docks.update(b,view('s2','tab1','p1',false));
  assert.equal(store.getSnapshot().activeDock,a);
  docks.remove(a);assert.equal(store.getSnapshot().activeDock,null);
  assert.equal(store.getSnapshot().placement,'sidebar');
  docks.update(b,view('s2','tab1','p1',true));
  assert.equal(store.getSnapshot().activeDock,b);
  docks.remove(b);assert.equal(store.getSnapshot().activeDock,null);
  assert.equal(store.getSnapshot().placement,'sidebar');
});

test('清理或取消未完成停靠请求后，不让旧目标覆盖后来的显式选择',()=>{
  const store=state(),docks=createDockCoordinator(store),a={},b={};
  docks.update(a,view('s','a','p1'));docks.claim(a);
  docks.request({sessionId:'s',paneId:'p2'});docks.cancel();store.set('placement','floating');
  docks.update(b,view('s','b','p2'));
  assert.equal(store.getSnapshot().placement,'floating');
  docks.claim(a);docks.clear();assert.equal(docks.views.size,0);
});

test('待决 poller 在单/三和展示位置反复切换后仍唯一串行，完成后才排下一秒',async()=>{
  const store=state(),env=platform(),conn=connection();
  const stop=startMonitorFeed(conn,store,env);
  assert.equal(conn.calls.length,1);assert.equal(env.intervals.size,1);
  const toggle=(callIndex)=>{
    const {snapshot,freshAt,health}=store.getSnapshot();
    for(let index=0;index<10;index++){
      const mode=index%2?'single':'triple';
      store.set('placement',index%2?'sidebar':'floating');store.set('mode',mode);
      assert.equal(store.getSnapshot().mode,mode);
      assert.equal(store.getSnapshot().snapshot,snapshot);
      assert.equal(store.getSnapshot().freshAt,freshAt);
      assert.equal(store.getSnapshot().health,health);
      assert.equal(conn.calls.length,callIndex+1);
      assert.equal(conn.calls[callIndex].signal.aborted,false);
      assert.equal(env.intervals.size,1);assert.equal(env.timeouts.size,1);
    }
  };
  toggle(0);
  env.visibility(false);assert.equal(conn.calls.length,1);
  const snapshot={version:2,rows:[{id:'history',samples:[4,7,10],textSamples:[1,2,3],reasoningSamples:[null,1,2],toolSamples:[3,4,5],rate:10,textRate:3,reasoningRate:2,toolRate:5,toolPeak:5}]};
  const original=structuredClone(snapshot);
  env.advance(50);conn.calls[0].resolve({ok:true,value:snapshot});await settle();
  assert.equal(store.getSnapshot().health,'connected');assert.equal(store.getSnapshot().freshAt,50);
  assert.equal(env.timeouts.size,1);env.runTimeout(1000);assert.equal(conn.calls.length,2);
  toggle(1);assert.equal(store.getSnapshot().snapshot,snapshot);
  assert.deepEqual(store.getSnapshot().snapshot,original);
  stop();await settle();
  assert.equal(conn.calls[1].signal.aborted,true);assert.equal(env.timeouts.size,0);assert.equal(env.intervals.size,0);
  assert.equal(conn.hasSubscriber,false);assert.equal(env.hasVisibleListener,false);
});

test('旧 v2 快照缺工具字段照常接收，三模式切换不回填零或改动原始思考未知',async()=>{
  const store=state(),env=platform(),conn=connection();
  const snapshot={version:2,rows:[{id:'old-host',rate:4,peak:4,samples:Array(60).fill(4),textRate:4,textSamples:Array(60).fill(4),reasoningRate:null,reasoningSamples:Array(60).fill(null),reasoningState:'unobserved'}]};
  const original=structuredClone(snapshot),stop=startMonitorFeed(conn,store,env);
  conn.calls[0].resolve({ok:true,value:snapshot});await settle();
  assert.equal(store.getSnapshot().health,'connected');assert.equal(store.getSnapshot().snapshot,snapshot);
  for(const mode of ['triple','single','triple']){
    store.set('mode',mode);assert.equal(store.getSnapshot().snapshot,snapshot);
    const row=store.getSnapshot().snapshot.rows[0];
    assert.equal(Object.hasOwn(row,'toolSamples'),false);assert.equal(Object.hasOwn(row,'toolRate'),false);
    assert.equal(Object.hasOwn(row,'toolPeak'),false);assert.equal(row.reasoningRate,null);
    assert.ok(row.reasoningSamples.every(value=>value===null));
  }
  assert.deepEqual(snapshot,original);assert.equal(conn.calls.length,1);assert.equal(env.timeouts.size,1);
  stop();assert.equal(env.timeouts.size,0);assert.equal(env.intervals.size,0);
});

test('采样刷新、会话结束至零运行、断连恢复及展示切换均不改运行中筛选',async()=>{
  const store=state(),env=platform(),conn=connection();store.set('filter','running');
  const stop=startMonitorFeed(conn,store,env);
  const snapshots=[{version:2,rows:[{id:'a',running:true}]},{version:2,rows:[{id:'a',running:false,samples:Array(60).fill(0)}]},{version:2,rows:[]}];
  for(let index=0;index<snapshots.length;index++){
    conn.calls[index].resolve({ok:true,value:snapshots[index]});await settle();
    assert.equal(store.getSnapshot().filter,'running');
    store.set('placement',['sidebar','embedded','floating'][index]);
    assert.equal(store.getSnapshot().filter,'running');
    env.runTimeout(1000);
  }
  conn.change(undefined);await settle();assert.equal(store.getSnapshot().filter,'running');
  conn.change({});env.runTimeout(1000);
  conn.calls.at(-1).resolve({ok:true,value:snapshots[0]});await settle();
  assert.equal(store.getSnapshot().filter,'running');
  stop();assert.equal(env.timeouts.size,0);
});

test('后台不请求，恢复立即读取；断连保留最后快照且重连只有一链',async()=>{
  const store=state(),env=platform(),conn=connection();env.visibility(true);
  const stop=startMonitorFeed(conn,store,env);assert.equal(conn.calls.length,0);
  env.runTimeout(1000);assert.equal(conn.calls.length,0);
  env.visibility(false);assert.equal(conn.calls.length,1);
  const snapshot={version:2,rows:[{id:'a'}]};conn.calls[0].resolve({ok:true,value:snapshot});await settle();
  env.runTimeout(1000);conn.change(undefined);await settle();
  assert.equal(store.getSnapshot().health,'disconnected');assert.equal(store.getSnapshot().snapshot,snapshot);
  assert.equal(conn.calls[1].signal.aborted,true);
  conn.change({});env.runTimeout(1000);assert.equal(conn.calls.length,3);
  stop();await settle();assert.equal(env.timeouts.size,0);
});

test('超时或错误协议只标不可用，不清历史、不补零、卸载后无重排',async()=>{
  const store=state(),env=platform(),conn=connection();store.patch({snapshot:{old:true}});
  const stop=startMonitorFeed(conn,store,env);
  env.runTimeout(4000);await settle();
  assert.equal(store.getSnapshot().health,'error');assert.equal(store.getSnapshot().snapshot.old,true);
  env.runTimeout(1000);conn.calls[1].resolve({ok:true,value:{version:1,rows:[]}});await settle();
  assert.equal(store.getSnapshot().health,'error');assert.equal(store.getSnapshot().snapshot.old,true);
  stop();assert.equal(env.timeouts.size,0);
});

test('原生引导卡片统一排版，插件只注册主题波形图标而不再自绘按钮',()=>{
  assert.match(client,/guide:\[\{id:'monitor'[^\n]*icon:MonitorGuideIcon/);
  assert.doesNotMatch(client,/function GuideEntry|name:'sidebar\.right\.tab\.guide\.entry'/);
  const icon=client.slice(client.indexOf('    function MonitorGuideIcon('),client.indexOf('    const dictionaries ='));
  assert.match(icon,/size=22,className/);
  assert.match(icon,/width:size,height:size,className/);
  assert.match(icon,/stroke:'currentColor'/);
  assert.match(icon,/'aria-hidden':true,focusable:'false'/);
  assert.doesNotMatch(icon,/#[0-9a-f]{3,8}\b|style:/i);
});

test('右栏公开注册与专用窄栏样式存在；浮窗观察器仅在悬浮态启用',()=>{
  assert.match(client,/inject: \['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'\]/);
  assert.ok(client.includes("ctx.slots.inject('sidebar.right.pane.tab'"));
  assert.ok(!client.includes("ctx.slots.inject('sidebar.right.tab.guide.entry'"));
  assert.ok(client.includes("key:namespace},DockBody"));
  assert.ok(client.includes("ctx.sidebarRightTabs.register({id:namespace,kind"));
  assert.ok(client.includes("if(!floating||placement!=='floating')return;"));
  assert.match(client,/\.tm-panel\.tm-docked\{[^}]*width:100%;[^}]*height:100%;[^}]*border:0;[^}]*box-shadow:none/);
  assert.match(client,/@container\(min-width:460px\)/);
  assert.match(client,/\.tm-docked \.tm-body\{flex:1;max-height:none\}/);
  assert.equal((client.match(/ctx\.effect\(\(\)=>startMonitorFeed/g)||[]).length,1);
  assert.doesNotMatch(client,/setSnapshot\(|setHealth\(|setFreshAt\(|setClock\(/);
});

test('嵌入通过原生会话区块注册，复用完整监控；面板未挂载时只呈现提示',()=>{
  assert.match(client,/slots\.inject\('conversation\.session\.panel\.section',\(\)=>ctx\.slots\.register\(\{\s*name:'conversation\.session\.panel\.section',id:kind,order:310,label:\(\)=>t\('title'\),\s*\},EmbeddedBody\)/);
  assert.match(client,/const enabled=placement==='embedded'&&mounted===sessionId;/);
  assert.match(client,/\.closest\('\[data-conversation-content\]'\)\?\.dataset\.conversationVariant==='embedded'\)return;/);
  assert.match(client,/if\(owner!==token\)return null;\s*return h\(Monitor,\{embedded:true,dismissOverlay\}\)/);
  assert.match(client,/if\(placement==='embedded'&&!owner\)return h\(EmbedHint,\{mounted\}\)/);
  assert.match(client,/\.tm-panel\.tm-embedded\{position:static;[^}]*box-shadow:none/);
  assert.match(client,/\.tm-embedded \.tm-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
});
