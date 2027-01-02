// Exercise the compiled online entry points in isolated browser profiles.
import {localServers} from './loopback.mjs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createDB,hosts} from './d1-local.mjs';
const require=createRequire(import.meta.url);
const engine=process.env.BROWSER||'chromium';
const forward=process.env.CCM01_DEPLOYED==='1'&&process.env.HTTPS_PROXY&&new URL(process.env.HTTPS_PROXY);
const proxy=forward?{server:forward.origin,username:decodeURIComponent(forward.username),password:decodeURIComponent(forward.password)}:undefined;
const browser=await require('playwright')[engine].launch({proxy,executablePath:process.env.BROWSER_BIN||undefined});
const db=createDB(),errors=[];
const live=process.env.CCM01_DEPLOYED==='1';
const site=live?{manager:'https://ccm01-beta.ovosrh.workers.dev',reader:'https://ccm01-boss.ovosrh.workers.dev'}:hosts;
let last,drop='',requests=0;
const folder=process.env.CCM01_CAPTURE;
const stop=live?()=>{}:await localServers(db,(stage,call)=>{
    if(call!=='commit')return false;
    if(stage==='after')requests++;
    if(drop===stage){drop='';return true;}
    return false;
});
async function snap(p,name){
    if(folder)await p.screenshot({path:join(folder,name+'.png'),animations:'disabled'});
}
async function open(role,fragment='',width=390){
    const p=await browser.newPage({viewport:{width,height:844},locale:'zh-CN',timezoneId:'Asia/Shanghai',hasTouch:true,isMobile:true,
        reducedMotion:'reduce',ignoreHTTPSErrors:!live,serviceWorkers:'block'});
    last=p;p.setDefaultTimeout(live?35000:5000);
    p.on('pageerror',err=>errors.push(err.message));
    p.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused/.test(m.text()))errors.push(m.text().slice(0,120));});
    if(live&&process.env.NODE_USE_ENV_PROXY==='1'){
        // The isolated browser does not use the host CA bundle. Forward only the two
        // exact beta origins through Node's verified system proxy, leaving cookies to Chrome.
        await p.route('**/*',async route=>{
            const request=route.request(),u=new URL(request.url());
            if(u.origin!==site[role])return route.abort();
            const headers=await request.allHeaders();
            for(const k of ['host','connection','content-length','accept-encoding'])delete headers[k];
            try{
                const result=await fetch(u,{headers,method:request.method(),body:request.postDataBuffer()||undefined,
                    redirect:'error',signal:AbortSignal.timeout(30000)});
                const response=Object.fromEntries(result.headers);
                for(const k of ['content-length','connection','transfer-encoding','content-encoding'])delete response[k];
                if(result.status>=400)console.log('remote',u.pathname,result.status);
                await route.fulfill({status:result.status,headers:response,body:Buffer.from(await result.arrayBuffer())});
            }catch(e){console.log('relay',u.pathname,e.name);await route.abort();}
        });
    }
    await p.goto(site[role]+'/'+fragment);
    return p;
}
const tap=async(p,sel)=>{last=p;await p.locator(sel).first().tap();};
const ready=p=>p.waitForFunction(()=>window.app?.manager?.store?.remote&&window.app?.desk);
const balance=(p,n)=>p.waitForFunction(n=>app.manager.bosses['雪团甲']?.remaining===n&&!app.manager.busy,n);
const account='[data-boss="雪团甲"]';
const bossName='雪团甲';
try{
    const m=await open('manager');
    await tap(m,'#online-access');await tap(m,'#cloud-create');
    const key=await m.inputValue('#new-key');
    await m.check('#kept-key');await tap(m,'#activate-key');await ready(m);
    console.log('pass: open independent account');
    const raw={schemaVersion:1,config:{clubName:'虚构联调社'},bosses:{}};
    for(const name of [bossName,'雪团乙','雪团甲1'])raw.bosses[name]={name,remaining:500,totalRecharge:500,
        notes:'不应展示的私密备注',coHolder:'内部联系人',prefs:{rate:880},records:[{type:'充值',before:0,after:500,amount:500,note:'私人备注',timestamp:'2026/02/01 09:12:00'}]};
    await tap(m,'#online-access');await tap(m,'#cloud-body summary');await tap(m,'#owner-import');
    await m.fill('#import-data',JSON.stringify(raw));
    await tap(m,'#confirm-import-btn');await m.check('#test-only');await tap(m,'#chosen');
    await balance(m,500);
    const b=await open('manager','',360);
    await tap(b,'#online-access');await b.fill('#cloud-key',key);await tap(b,'#cloud-login');await ready(b);await balance(b,500);
    console.log('pass: migrate once, second profile sees seeded balance');
    await tap(m,'[data-go=bosses]');await tap(m,account+' .select-boss');await tap(m,'#detail-invite');await tap(m,'#issue-invite');
    const invite=new URL(await m.inputValue('#share-link'));
    assert.equal(invite.origin,'https://ccm01-boss.ovosrh.workers.dev');
    const manual=process.env.CCM01_MANUAL==='1';
    const r=await open('reader',manual?'':invite.hash,320);
    if(manual)await r.fill('#invitation',await m.inputValue('#share-code'));
    assert(!r.url().includes('#invite='));
    await tap(r,'#request-bind');await r.locator('#pair-words').waitFor();
    const words=await r.innerText('#pair-words');
    await tap(m,'#see-claims');await m.locator('#approve-0').waitFor();
    assert((await m.innerText('#cloud-body')).includes(words));
    await tap(m,'#approve-0');await tap(m,'#chosen');
    await m.locator('#choice-modal').waitFor({state:'hidden'});
    if(!manual&&await r.isVisible('#poll-bind'))await tap(r,'#poll-bind');
    await r.locator('#reader-balance').waitFor();
    assert.equal(await r.innerText('#reader-balance'),'¥500.00');
    console.log('pass: approved reader sees restricted account');
    await tap(m,'#cloud-modal [data-close]');await tap(m,'#account-modal [data-close]');
    await tap(m,account+' .remember-boss');
    await tap(m,'#format-text');
    await tap(m,'#price-tool');await m.fill('#price-name','陪玩');await m.fill('#price-base','90');await m.fill('#price-qty','2');
    await tap(m,'#price-apply');await tap(m,'#copy-and-consume-btn');await tap(m,'#chosen');await balance(m,341.60);
    await tap(r,'#reader-refresh');
    await r.waitForFunction(()=>document.getElementById('reader-balance').textContent==='¥341.60');
    await snap(r,'reader-live');
    await tap(r,'#my-journal .journal-line');await r.locator('#slip-image img').waitFor();
    assert.match(await r.innerText('#slip-text'),/158\.40/);
    assert.doesNotMatch(await r.innerText('body'),/内部联系人|私人备注|雪团甲1|雪团乙/);
    await tap(r,'#slip-modal [data-close]');
    await b.evaluate(()=>app.manager.store.sync(true));await balance(b,341.60);
    await tap(b,'[data-go=bills]');await tap(b,'#club-journal .journal-line');
    await tap(b,'#slip-ops button.danger');await b.fill('#adjust-value','20');await b.fill('#adjust-reason','虚构联调差价');
    await tap(b,'#chosen');await balance(b,361.60);
    await tap(r,'#reader-refresh');
    await r.waitForFunction(()=>document.getElementById('reader-balance').textContent==='¥361.60');
    assert.match(await r.innerText('#my-journal'),/部分退款/);
    await snap(r,'reader-updates');
    console.log('pass: consumer price and signed refund follow two writers on same account');
    await m.evaluate(()=>app.manager.store.sync(true));await balance(m,361.60);
    if(!live){
        await tap(m,'#entry-kinds [value=deposit]');await m.fill('#operation-amount','10.30');
        await tap(m,'#recharge-btn');drop='after';const before=requests;await tap(m,'#chosen');
        await m.waitForFunction(()=>document.getElementById('online-state').textContent==='待核对');
        await tap(m,'#online-access');await m.locator('#choice-caption').waitFor();
        assert.match(await m.innerText('#choice-caption'),/已入账/);
        await tap(m,'#chosen');await ready(m);await balance(m,371.90);
        assert.equal(requests,before+1);
        console.log('pass: lost acknowledgment resolved without second debit');
    }
    await tap(m,'[data-go=bosses]');await tap(m,account+' .select-boss');await tap(m,'#detail-invite');
    await tap(m,'#revoke-0');await tap(m,'#chosen');await m.locator('#choice-modal').waitFor({state:'hidden'});
    await tap(r,'#reader-refresh');await r.locator('#reader-welcome').waitFor();
    assert.doesNotMatch(await r.innerText('body'),/雪团甲|虚构联调社|361.60/);
    console.log('pass: active reader revoked, view cleared');
    if(!live){
        await tap(m,'#cloud-modal [data-close]');await tap(m,'#account-modal [data-close]');
        await tap(m,'[data-go=entry]');
        const orders=require('./orders-fixture.cjs').replace('嘟嘟',bossName).replace('小1','雪团乙');
        await m.locator('#operation-project').evaluate((el,raw)=>{
            const data=new DataTransfer();data.setData('text/plain',raw);
            el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
        },orders);
        await m.waitForFunction(()=>app.manager.batch?.orders.length===2);
        await tap(m,'#fast-all');await tap(m,'#debit-all');await tap(m,'#chosen');
        await m.waitForFunction(()=>app.manager.batch?.receipts.length===2);
        const result=await m.evaluate(()=>Object.values(app.manager.bosses).map(r=>r.remaining));
        assert.deepEqual(result,[239.9,341.6,500]);
        await b.reload();await ready(b);
        assert.equal(await b.evaluate(()=>app.manager.batch.receipts.length),2);
        console.log('pass: two-person settlement and receipts synchronized');
    }else{
        for(const page of [b,m])await page.evaluate(()=>cloudCall('logout'));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,live?'ccm01-beta':'local worker',requests,'local commits');
} catch(e){
    if(last&&!last.isClosed()){
        console.error('Status',await last.evaluate(()=>['status-bar','startup-message','choice-error','bind-info','online-error'].map(id=>document.getElementById(id)?.textContent)).catch(()=>[]),errors);
    }
    throw e;
}finally{stop();await browser.close();}
