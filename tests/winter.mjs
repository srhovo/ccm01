// Optional CCM01_SNOW_PACK points to a private file outside the repository.
// No image or credential is ever included in the test tree.
import {createRequire} from 'node:module';
import {localServers} from './loopback.mjs';
import {createDB,hosts,client,newKey,random} from './d1-local.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const db=createDB(),stop=await localServers(db,()=>false);
const engine=process.env.BROWSER||'chromium';
const browser=await createRequire(import.meta.url)('playwright')[engine].launch({executablePath:process.env.BROWSER_BIN||undefined});
const pack=process.env.CCM01_SNOW_PACK,folder=process.env.CCM01_CAPTURE;
const errors=[];
let last;
async function open(role,hash='',width=390){
    const p=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true,locale:'zh-CN',ignoreHTTPSErrors:true,serviceWorkers:'block',reducedMotion:'reduce'});
    p.setDefaultTimeout(10000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused/.test(m.text()))errors.push(m.text().slice(0,160));});
    await p.goto(hosts[role]+hash);last=p;
    return p;
}
const snap=async(p,key,selector)=>{
    if(folder)await (selector?p.locator(selector):p).screenshot({path:join(folder,key+'.png'),animations:'disabled'});
};
async function outfit(p,k,install=false){
    if(install&&pack){
        await p.setInputFiles('#snow-file',pack);
        await p.waitForFunction(()=>document.querySelector('#snow-note').textContent.includes('装好'));
        for(const id of ['page','slip'])assert.equal(await p.locator('#'+id+'-skins [data-wear]:visible').count(),5);
    }
    for(const id of ['page','slip'])await p.click(pack?'#'+id+'-skins [data-wear='+k+']':'#'+id+'-plain');
    await p.click('#save-look');
    await p.locator('#look-modal').waitFor({state:'hidden'});
    if(pack)await p.waitForFunction(()=>document.documentElement.classList.contains('snow-art'));
    await p.evaluate(async()=>{await document.fonts.ready;if(document.documentElement.classList.contains('snow-art'))await decodeAsset(getComputedStyle(document.documentElement).getPropertyValue('--painting').split('"')[1]);});
}
try{
    const m=client(db),config={clubName:'虚拟演练'};
    await m.send('create',{synthetic:true,config,key:newKey()});
    const op=random();
    await m.send('stage',{op,part:0,version:1,items:[{id:1,card:{name:'甲',count:0,remaining:50,totalRecharge:50}}]});
    await m.send('commit',{op,version:1,change:{type:'seed',config,parts:1,count:1,records:0}});
    const b=await open('reader','',320);
    const {code}=await m.send('invite',{aid:1});
    for(const s of ['123456','ABCDE']){
        await b.fill('#invitation',s);await b.tap('#request-bind');
        assert.equal(await b.inputValue('#invitation'),s);
        assert.equal(await b.getAttribute('#invitation','aria-invalid'),'true');
    }
    await b.fill('#invitation',code.toUpperCase().match(/.{1,8}/g).join(' - '));
    await b.tap('#request-bind');await b.locator('#pair-words').waitFor();
    const inv=(await m.send('devices',{aid:1})).invites[0];
    assert.equal(await b.innerText('#pair-words'),inv.words);
    await m.send('decision',{aid:1,id:inv.id,approve:true});
    await b.locator('#reader-balance').waitFor();
    assert.equal(await b.innerText('#reader-balance'),'¥50.00');
    console.log('PASS manual invitation, error feedback, verified automatic entry');
    const p=await open('reader','/#demo');
    const tap=selector=>p.locator(selector).first().tap();
    await p.locator('#reader-balance').waitFor();
    assert.deepEqual(await p.evaluate(()=>['peach','bell','sky'].map(k=>{
        const old=readLook({page:k,slip:k,face:'serif',scale:'130',frame:false});
        return [old.page,old.slip,old.face,old.scale,old.frame];
    })),Array(3).fill(['plain','plain','serif','130',false]));
    await tap('[data-go=mine]');await tap('#my-look');
    assert.equal(await p.locator('#page-skins [data-wear]:visible').count(),0);
    await outfit(p,'plum',true);await tap('[data-go=journal]');
    for(const k of pack?['plum','mallow','mist','fringe','veil']:['plain']){
        if(pack&&k!=='plum'){
            await tap('[data-go=mine]');await tap('#my-look');
            await outfit(p,k);await tap('[data-go=journal]');
        }
        if(folder)await p.locator('#status-bar').waitFor({state:'hidden',timeout:3500}).catch(()=>{});
        if(k==='fringe')assert(await p.evaluate(()=>Math.abs(
            document.querySelector('#hide-balance').getBoundingClientRect().x-
            document.querySelector('#reader-balance').getBoundingClientRect().x)<1));
        await snap(p,k);
        await tap('#my-journal-modes [value=expense]');
        await tap('#my-journal .journal-line');
        await p.locator('#slip-image img').waitFor();
        const text=await p.textContent('#slip-text');
        assert(text.includes('下雪俱乐部')&&!text.includes('交易时间')&&text.includes('¥341.60'));
        assert.match(text.split('\n').at(-1),/\d\d:\d\d$/);
        await snap(p,k+'-ticket','#slip-image img');
        await tap('#slip-share');
        await p.locator('#slip-image img').waitFor();
        assert.doesNotMatch(await p.textContent('#slip-text'),/小栗|DEMO-|余额|陪玩/);
        await tap('#slip-modal [data-close]');
    }
    await p.reload();await p.locator('#reader-balance').waitFor();
    if(pack)await p.waitForFunction(()=>document.documentElement.classList.contains('snow-art'));
    const widths=await p.evaluate(async()=>{
        await roundReady('小栗');const c=document.createElement('canvas').getContext('2d');
        c.font='80px '+slipFont('round');
        return [...'0123456789'].map(n=>c.measureText(n).width);
    });
    assert(Math.max(...widths)-Math.min(...widths)<0.15);
    for(const [width,height] of [[320,568],[844,390],[768,1024],[1280,720]]){
        await p.setViewportSize({width,height});
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
        if(width===320||width===768)await snap(p,'check-'+width);
    }
    console.log('PASS styles, re-open, slip footer, privacy, tabular numbers and four viewports');
    const a=await open('manager');
    await a.evaluate(()=>app.ready);
    await a.click('[data-go=prefs]');await a.click('#pref-look');
    await outfit(a,'plum',true);
    await a.click('[data-go=entry]');
    await a.evaluate(async()=>{
        await app.manager.addBoss('测试者','无',500);
        app.directory.select('测试者');
        app.sharing.setFormat('image');
        app.sharing.setReceipt(makeReceipt({clubName:'下雪俱乐部',boss:{name:'测试者',remaining:341.6,totalRecharge:500,coHolder:'无'},amountInput:'158.4',mode:'consume',projectText:'对局',now:new Date()}));
        await app.sharing.show();
    });
    await a.locator('#picture-preview').waitFor();
    assert.equal(await a.locator('#picture-preview').evaluate(el=>el.naturalWidth),1152);
    await snap(a,'manager','#picture-preview');
    await a.click('#picture-look');
    await outfit(a,'mallow');
    await a.locator('#picture-preview').waitFor();
    assert.equal(await a.evaluate(()=>app.manager.bosses['测试者'].remaining),500);
    assert.deepEqual(errors,[]);
    console.log('PASS live manager picture-template renderer and independent style changes',engine);
} catch(e){
    console.error('errors',errors);
    if(last)await snap(last,'fail');
    throw e;
} finally{await browser.close();stop();}
