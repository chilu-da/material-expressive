import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../storage.js',import.meta.url),'utf8');
function setup(initial={}) {
  const storage=new Map(Object.entries(initial));
  const context=vm.createContext({structuredClone,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  const journal=vm.runInContext(code+'\nJournal',context);
  return {journal,storage};
}
const entry={id:'one',shop:'Test',area:'',day:'2026-12-22',order:'',category:'coffee',note:'',image:'',favorite:false};
test('valid dates and invalid rollover',()=>{const {journal}=setup();assert.equal(journal.validDay('2024-02-29'),true);assert.equal(journal.validDay('2025-02-29'),false);});
test('backup validates data and unique IDs',()=>{const {journal}=setup();assert.equal(journal.readBackup({version:2,entries:[entry]}).entries.length,1);assert.throws(()=>journal.readBackup({version:2,entries:[entry,entry]}));assert.throws(()=>journal.readBackup({version:2,entries:[{...entry,image:'https://example.test/x.png'}]}));});
test('legacy migration and local persistence',async()=>{const {journal,storage}=setup({'material-expressive-posts-v1':JSON.stringify({version:1,profile:{},posts:[{id:'x',text:'Coffee',created:'2026-01-01T12:00:00',saved:true}]})});const old=await journal.init();assert.equal(old.entries[0].shop,'Coffee');assert.equal(old.entries[0].favorite,true);const result=await journal.write(old,state=>state.entries.push(entry));assert.equal(result.entries.length,2);assert.equal(JSON.parse(storage.get('cafe-journal-v2')).entries.length,2);});
