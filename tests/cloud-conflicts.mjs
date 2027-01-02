import {createDB,client,newKey,random,put} from './d1-local.mjs';
import assert from 'node:assert/strict';
const db=createDB(),a=client(db),b=client(db),r=client(db,'reader');
const key=newKey(),config={clubName:'虚拟对账'};
await a.send('create',{key,config,synthetic:true});
await b.send('login',{key});
const op=random();
const records=Array.from({length:420},(_,seq)=>({id:1,seq,record:{type:'消费',project:'历史项目',
    before:920-seq,after:919-seq,amount:1,timestamp:'2026/05/05 10:00:00'}}));
const card={id:1,card:{name:'甲',totalRecharge:920,remaining:500,count:420}};
const seed={op,version:1,change:{type:'seed',config,count:1,records:420,parts:2}};
await a.send('stage',{op,version:1,part:0,items:[card,...records.slice(0,200)]});
await a.send('commit',seed,422);
assert.equal((await a.send('head')).rows.length,0);
await a.send('stage',{op,version:1,part:1,items:records.slice(200)});
await a.send('commit',seed);
const p=await r.send('request',{code:(await a.send('invite',{aid:1})).code});
await a.send('decision',{aid:1,id:p.id,approve:true});
await r.send('status',{id:p.id});
const first=await r.send('statement');
const {etag}=first;
const read=[...first.entries];
while(read.length<first.count){
    const next=await r.send('statement',{etag,after:read.length});
    assert(next.entries.length);
    read.push(...next.entries);
}
assert.equal(read.length,420);
assert.equal(new Set(read.map(x=>x.key)).size,420);
function gift(){
    const change=put(1,500,25,'礼物',{pricing:{unit:1250,quantity:200,rate:1000}});
    change.old.count=420;
    change.old.totalRecharge=change.boss.totalRecharge=920;
    return {op:random(),version:2,change};
}
const task=gift();
const responses=await Promise.all([a.send('commit',task),b.send('commit',task)]);
assert.equal(responses.filter(x=>x.duplicate).length,1);
await a.send('commit',gift(),409);
await r.send('statement',{etag,after:200},409);
const copy=gift();
copy.version=3;
copy.change.old.count++;
copy.change.old.remaining=copy.change.record.before=475;
copy.change.boss.remaining=copy.change.record.after=450;
await a.send('commit',copy,412);
assert.equal((await r.send('statement')).balance,47500);
copy.change.confirmRepeat=true;
await b.send('commit',copy);
assert.equal((await r.send('statement')).balance,45000);
const page=await r.send('statement',{after:420});
assert.deepEqual(page.entries.map(e=>[e.kind,e.delta]),[['gift',-2500],['gift',-2500]]);
assert.equal((await a.send('audit')).changes.length,3);
async function change(type,amount,before,after,total,original=null,expected=200){
    const {head,rows}=await a.send('head');
    const next=put(1,before,amount,type,{original,reason:'测试更正'});
    next.old=rows[0];
    next.boss={...rows[0],remaining:after,totalRecharge:total};
    next.record.after=after;
    await a.send('commit',{op:random(),version:head.version,change:next},expected);
}
await change('礼物退款',25,450,475,920,420);
await change('礼物退款',1,475,476,920,420,422);
await change('充值',20,475,495,940);
await change('充值撤销',19,495,476,921,423,422);
await change('充值撤销',20,495,475,920,423);
await change('余额调整',0.01,475,474.99,920);
const revised=await r.send('statement',{after:422});
assert.equal((await r.send('statement')).balance,47499);
assert.deepEqual(revised.entries.map(e=>e.delta),[2500,2000,-2000,-1]);
assert.equal(revised.entries[0].original,page.entries[0].key);
assert.equal(revised.entries[2].original,revised.entries[1].key);
console.log('PASS correction links, full recharge reversal, gift refund ceiling and one-fen adjustment');
console.log('PASS interrupted seed rollback, 420 paginated rows, racing sessions, gift pricing and same-amount challenge');
