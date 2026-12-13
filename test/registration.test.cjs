const test=require('node:test');
const assert=require('node:assert/strict');
const {validateRegistration,registerAccount}=require('../registration.cjs');
const valid={username:'listener_unique',password:'a-new-password',confirmPassword:'a-new-password',accepted:true,remember:true};
test('rejects invalid names, mismatches and missing consent before any network attempt',async()=>{
  for(const extra of [{username:'  name'},{username:'áéí'},{username:'x'.repeat(31)},{password:''},{confirmPassword:'wrong'},{accepted:false}]) {
    let staged=false;
    await assert.rejects(registerAccount({...valid,...extra},{stage:async()=>{staged=true;}}));
    assert.equal(staged,false);
  }
  assert.equal(validateRegistration({...valid,username:'x'}).username,'x');
  assert.equal(validateRegistration({...valid,username:'x'.repeat(30)}).username.length,30);
});
test('persists only after authenticated status, without claiming a newly allocated name',async()=>{
  const events=[];let attempts=0;
  const result=await registerAccount(valid,{
    stage:async()=>events.push('stage'),connect:async()=>events.push('connect'),
    status:async()=>({isLoggedIn:++attempts===2}),wait:async()=>{},
    commit:async()=>events.push('commit'),rollback:async()=>events.push('rollback')
  });
  assert.deepEqual(events,['stage','connect','commit']);
  assert.deepEqual(result,{username:valid.username,connected:true});
});
test('unconfirmed authentication restores previous account and never commits',async()=>{
  const events=[];
  await assert.rejects(registerAccount(valid,{
    stage:async()=>events.push('stage'),connect:async()=>{},status:async()=>({isLoggedIn:false}),wait:async()=>{},
    commit:async()=>events.push('commit'),rollback:async()=>events.push('rollback')
  }),/no confirmó/);
  assert.deepEqual(events,['stage','rollback']);
});
test('engine failure during staging still restores the old session',async()=>{
  let restored=false;
  await assert.rejects(registerAccount(valid,{stage:async()=>{throw Error('engine failed');},rollback:async()=>{restored=true;}}),/engine failed/);
  assert.equal(restored,true);
});
