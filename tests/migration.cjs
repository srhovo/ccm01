// Both inputs are built here, never read a user's ledger or receipt.
const {run,assert,original}=require('./helpers.cjs');
const {readFile}=require('node:fs/promises');
const orders=require('./orders-fixture.cjs');

run(async open=>{
    const old=await open(original());
    const {text,paid}=await old.evaluate(async raw=>{
        const m=app.manager;
        for(const n of ['嘟嘟','小1','小10'])await m.addBoss(n,'无',500);
        await app.work.ledger.add(readOrders(raw,m));
        await app.work.ledger.debit(null,m.batch);
        return {text:await m.exportData(),paid:m.batch.receipts.map(x=>x.receipt.balance)};
    },orders);
    assert.deepEqual(paid,['368','342']);
    const source=JSON.parse(text);
    assert.deepEqual(Object.keys(source).sort(),['app','bosses','config','exportTime','schemaVersion']);
    assert.deepEqual(Object.values(source.bosses).map(b=>b.remaining),[368,341.6,500]);

    await old.click('#edit-ticket');
    await old.fill('#design-name','旧版春日');
    await old.click('#template-toggle');
    await old.click('[data-art=background]');
    const picture=await old.evaluate(()=>{
        const cv=document.createElement('canvas');
        cv.width=cv.height=512;
        const ctx=cv.getContext('2d');
        ctx.fillStyle='#efaa6b';ctx.fillRect(0,0,512,512);
        return cv.toDataURL().split(',')[1];
    });
    await old.setInputFiles('#print-photo',{name:'sample.png',mimeType:'image/png',buffer:Buffer.from(picture,'base64')});
    await old.waitForFunction(()=>app.studio.draft?.art?.photo&&!app.studio.busy);
    const [file]=await Promise.all([old.waitForEvent('download'),old.click('#export-design')]);
    const buffer=await readFile(await file.path());
    const scheme=JSON.parse(buffer);
    assert.match(scheme.art.photo,/^data:image\/jpeg;base64,/);
    assert(!text.includes('旧版春日')&&!buffer.includes('嘟嘟'));

    // Feed the untouched legacy JSON through the compiled Worker's staging and reader path.
    const {createDB,client,newKey,random}=await import('./d1-local.mjs');
    const db=createDB(),owner=client(db),reader=client(db,'reader');
    const op=random(),version=1,items=[];
    await owner.send('create',{key:newKey(),config:source.config,synthetic:true});
    for(const [i,{records,...card}] of Object.values(source.bosses).entries()){
        const id=i+1;
        items.push({id,card:{...card,count:records.length,lastRecord:records.at(-1)}});
        records.forEach((record,seq)=>items.push({id,seq,record}));
    }
    await owner.send('stage',{op,version,part:0,items});
    await owner.send('commit',{op,version,change:{type:'seed',config:source.config,parts:1,count:3,records:2}});
    const online=await owner.send('head');
    assert.deepEqual(online.rows.map(b=>b.remaining),[368,341.6,500]);
    const invite=await owner.send('invite',{aid:2});
    const claim=await reader.send('request',{code:invite.code});
    await owner.send('decision',{aid:2,id:claim.id,approve:true});
    await reader.send('status',{id:claim.id});
    const page=await reader.send('statement',{aid:3});
    assert.deepEqual([page.balance,page.name,page.count,page.entries[0].delta,page.entries[0].after],[34160,'小1',1,-15840,34160]);
    assert.doesNotMatch(JSON.stringify(page),/嘟嘟|小10|coHolder|privateNote/);
    const p=await open();
    const data=await p.evaluate(async text=>{
        const m=app.manager;
        await m.addBoss('原账户','无',12.36);
        const check=m.validateImportPayload(text,true);
        if(!await m.importData(text))throw Error(m.lastImportError);
        const current=await m.exportData();
        const record=JSON.parse(current);
        const bad=JSON.parse(current);
        bad.bosses['小1'].remaining=341.601;
        if(await m.importData(JSON.stringify(bad))||await m.exportData()!==current)throw Error('invalid amount accepted');
        const at=()=>makeReceipt({boss:m.bosses['小1'],clubName:m.config.clubName,mode:'sale',
            projectText:'虚构项目',amountInput:'158.4',now:new Date()}).balance;
        const exact=at();
        $('legacy-rounding').checked=true;
        const rounded=at();
        $('legacy-rounding').checked=false;
        return {check,record,exact,rounded,empty:!m.batch,schemes:app.studio.state.items.length};
    },text);
    assert.equal(data.check.balance,'¥1209.60');
    assert.deepEqual([data.empty,data.schemes,data.exact,data.rounded],[true,0,'341.60','342']);
    for(const [name,row] of Object.entries(source.bosses)){
        const migrated=data.record.bosses[name];
        for(const key of ['records','remaining','totalRecharge','notes','coHolder'])assert.deepEqual(migrated[key],row[key]);
    }
    await p.click('#edit-ticket');
    await p.setInputFiles('#design-file',{name:'scheme.json',mimeType:'application/json',buffer});
    await p.waitForFunction(()=>$('design-name').value==='旧版春日'&&!app.studio.busy);
    await p.click('#save-design');
    await p.waitForFunction(()=>app.studio.current?.name==='旧版春日');
    await p.reload();
    await p.evaluate(()=>app.ready);
    const saved=await p.evaluate(async()=>{
        const m=app.manager,s=app.studio.current;
        const blob=await new Promise(resolve=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.readAsDataURL(s.art.photo);});
        const before=await m.store.beforeImport(m.head.version);
        const balance=m.bosses['小1'].remaining;
        if(!await m.importData(before))throw Error(m.lastImportError);
        return [blob,balance,m.bosses['原账户'].remaining,Object.keys(m.bosses),s.text,app.studio.current.name];
    });
    assert.deepEqual(saved,[scheme.art.photo,341.6,12.36,['原账户'],scheme.text,'旧版春日']);
    console.log('PASS legacy split, rounded receipts, fen, separate design & JPEG restore, bad precision and checkpoint');
});
