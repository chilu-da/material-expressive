import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const savedRecord = { id:'existing', shop:'既存の記録', area:'', day:'2026-12-25',
  order:'', category:'coffee', note:'元のメモ', image:'', favorite:true, sample:false };

// Use the actual composer submit listener and navigate() with a tiny isolated
// DOM/storage double. No real browser storage or existing user data is touched.
class Node {
  constructor(tagName) {
    this.tagName=tagName; this.children=[]; this.listeners={}; this.attributes={};
    this.name='';this.type='';this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.open=false;
  }
  append(...children){this.children.push(...children)}
  replaceChildren(...children){this.children=children}
  setAttribute(name,value){this.attributes[name]=String(value)}
  removeAttribute(name){delete this.attributes[name]}
  addEventListener(type,callback){(this.listeners[type] ||= []).push(callback)}
  focus(){}
  querySelectorAll(){return []}
  find(f){
    if(f(this))return this;
    for(const child of this.children) if(child instanceof Node){const found=child.find(f);if(found)return found}
  }
  querySelector(){return new Node('button')}
  showModal(){this.open=true}
  close(){this.open=false;for(const l of this.listeners.close||[])l()}
  get elements(){
    const checked=this.find(n=>n.name==='category'&&n.checked);
    return {category:{value:checked?.value}};
  }
}
function setup(origin, options={}) {
  const nodes=new Map();
  const document={querySelector:sel=>{if(!nodes.has(sel))nodes.set(sel,new Node(sel));return nodes.get(sel)},
    querySelectorAll:()=>[],createElement:tag=>new Node(tag),body:new Node('body')};
  let hash='#home';
  const location={get hash(){return hash},set hash(v){hash=v.startsWith('#')?v:'#'+v}};
  const window={scrollY:0,scrollTo(x,y){this.scrollY=y},listeners:{},addEventListener(name,fn){this.listeners[name]=fn}};
  const Journal={
    init:()=>new Promise(()=>{}),
    dayKey:()=> '2026-12-26', validDay:()=>true, newId:()=> 'new-entry',
    async write(fallback,change){if(options.fail)throw Error('mock save failure');const next=structuredClone(fallback);change(next);return next}
  };
  const ctx=vm.createContext({document,window,location,Journal,matchMedia:()=>({matches:true}),setTimeout,clearTimeout});
  const run=code=>vm.runInContext(code,ctx);
  run(source);
  ctx.testData={version:2,entries:[structuredClone(savedRecord)]};
  ctx.testRoute=origin;
  ctx.testValues={filter:options.filter||'coffee',sort:options.sort||'oldest',query:options.query||'',scroll:options.scroll??320};
  run(`
    state=testData; render=()=>{}; renderEntries=()=>{}; openDetail=id=>{globalThis.detailId=id};
    route=testRoute; location.hash=testRoute; filter=testValues.filter;query=testValues.query;sort=testValues.sort;
    window.scrollY=testValues.scroll;
    routeStates.set('home',{filter:'sweets',query:'',sort:'oldest',scroll:999});
  `);
  const snapshot=()=>JSON.parse(run('JSON.stringify({route,filter,query,sort,scroll:window.scrollY,entries:state.entries})'));
  async function submit(edit=false) {
    run(edit?'openComposer(state.entries[0])':'openComposer()');
    const form=nodes.get('#sheet').find(n=>n.tagName==='form');
    form.find(n=>n.name==='shop').value=edit?'編集後の記録':'新規の記録';
    await form.listeners.submit[0]({preventDefault(){}});
    // The browser dispatches hashchange asynchronously after the save handler.
    if(location.hash !== '#'+run('route')) window.listeners.hashchange();
  }
  function goto(route){location.hash=route;window.listeners.hashchange()}
  return {snapshot,submit,goto};
}
test('new save from search resets home while retaining search filter, text, sort and scroll',async()=>{
  const app=setup('search',{query:'トースト'});
  await app.submit();
  let home=app.snapshot();
  assert.deepEqual([home.route,home.filter,home.query,home.sort,home.scroll],['home','all','','newest',0]);
  assert.equal(home.entries[0].shop,'新規の記録');
  assert.equal(home.entries.length,2);
  app.goto('search');
  const search=app.snapshot();
  assert.deepEqual([search.route,search.filter,search.query,search.sort,search.scroll],['search','coffee','トースト','oldest',320]);
  assert.equal(search.entries.length,2);
});
test('new save from favourites keeps its category, sort and scroll, does not favourite the new entry',async()=>{
  const app=setup('keep',{filter:'sweets',scroll:407});
  await app.submit();
  assert.equal(app.snapshot().entries[0].favorite,false);
  app.goto('keep');
  const kept=app.snapshot();
  assert.deepEqual([kept.route,kept.filter,kept.query,kept.sort,kept.scroll],['keep','sweets','','oldest',407]);
  assert.equal(kept.entries.find(e=>e.id==='existing').favorite,true);
});
test('new save from home still clears its own current filter, sort and scroll',async()=>{
  const app=setup('home',{filter:'sweets',scroll:407});
  await app.submit();
  const home=app.snapshot();
  assert.deepEqual([home.route,home.filter,home.query,home.sort,home.scroll],['home','all','','newest',0]);
  assert.equal(home.entries[0].shop,'新規の記録');
});
test('editing an existing record preserves the originating state and favourite',async()=>{
  const app=setup('search',{query:'トースト'});
  await app.submit(true);
  const current=app.snapshot();
  assert.deepEqual([current.route,current.filter,current.query,current.sort,current.scroll],['search','coffee','トースト','oldest',320]);
  assert.equal(current.entries.length,1);
  assert.equal(current.entries[0].shop,'編集後の記録');
  assert.equal(current.entries[0].favorite,true);
});
test('failed save leaves the originating screen and records unchanged',async()=>{
  const app=setup('search',{query:'トースト',fail:true});
  const before=app.snapshot();
  await app.submit();
  assert.deepEqual(app.snapshot(),before);
});
