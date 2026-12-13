const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
test('repeating a previously empty search starts a fresh network request',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../ui/app.js'),'utf8');
  const start=source.indexOf('async function search(query)');
  const end=source.indexOf('\nasync function refreshResults',start);
  const calls=[];
  const state={status:{isLoggedIn:true},busy:false,searches:[{id:'old-empty',searchText:'julio',isComplete:true}],responses:[]};
  const context=vm.createContext({state,api:async(action,payload)=>{if(action==='stopSearch')return null;calls.push({action,payload});return {id:'new-'+calls.length,isComplete:false};},showView:()=>{},toast:()=>{},renderStatus:()=>{},$:()=>({value:''}),saveHistory:()=>{},renderResults:()=>{},refreshResults:async()=>{}});
  vm.runInContext(source.slice(start,end),context);
  await vm.runInContext("search('julio')",context);
  assert.equal(calls.length,1);
  assert.equal(state.searchId,'new-1');
  assert.equal(state.searchComplete,false);
  await vm.runInContext("search('julio')",context);
  assert.equal(calls.length,2);
  assert.equal(state.searchId,'new-2');
});
function refreshContext(state,api){
  const source=fs.readFileSync(path.join(__dirname,'../ui/app.js'),'utf8');
  const start=source.indexOf('async function refreshResults(');
  const end=source.indexOf('\nasync function refreshStatus',start);
  const context=vm.createContext({state,api,renderResults:()=>{}});
  vm.runInContext(source.slice(start,end),context);
  return context;
}
test('keeps polling when completion arrives before the result payload',async()=>{
  const state={searchId:'one',responses:[],searchStartedAt:Date.now(),settings:{}};
  let calls=0;
  const context=refreshContext(state,async()=>++calls===1?{isComplete:true,responseCount:1,fileCount:3,responses:[]}:{isComplete:true,responseCount:1,fileCount:3,responses:[{username:'peer',files:[{filename:'track.mp3'}]}]});
  await vm.runInContext('refreshResults()',context);
  assert.equal(state.searchComplete,false);
  await vm.runInContext('refreshResults()',context);
  assert.equal(state.searchComplete,true);
  assert.equal(state.responses.length,1);
});
test('closes long-running response collection and fetches the final payload',async()=>{
  const state={searchId:'one',responses:[],searchStartedAt:Date.now()-13000,settings:{}};
  const actions=[];
  const context=refreshContext(state,async action=>{actions.push(action);return action==='results'?{isComplete:false,responseCount:5,fileCount:80,responses:[]}:null;});
  await vm.runInContext('refreshResults()',context);
  assert.deepEqual(actions,['results','stopSearch']);
  assert.equal(state.searchComplete,false);
  assert.equal(state.engineFiles,80);
});
test('a failed old request cannot stop or erase a newer search',async()=>{
  const state={searchId:'old',responses:[],settings:{}};
  let reject;
  const context=refreshContext(state,()=>new Promise((_resolve,r)=>{reject=r;}));
  const pending=vm.runInContext('refreshResults()',context);
  state.searchId='new';state.searchComplete=false;state.responses=[{username:'new-peer'}];
  reject(Error('old timeout'));await pending;
  assert.equal(state.searchComplete,false);
  assert.equal(state.responses[0].username,'new-peer');
});
