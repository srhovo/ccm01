// Focused, local UI handoff only. No live website or actual ledger.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const orders=require('./orders-fixture.cjs');
const engine=process.env.BROWSER||'chromium';
const root=path.resolve(__dirname,'..');
const origin='https://ccm01.test';
const failures=[];

async function open(browser,target,width,height) {
    const page=await browser.newPage({
        viewport:{width,height},locale:'zh-CN',timezoneId:'Asia/Shanghai',
        isMobile:true,hasTouch:true,reducedMotion:'reduce'
    });
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>failures.push(e.message));
    // Let WebKit resolve locally created PNG object URLs natively.
    await page.route(/^https?:/,route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin&&/^\/(?:index\.html|boss\.html|[\w.-]+\.webmanifest|assets\/[\w.-]+)$/.test(url.pathname)){
            return route.fulfill({path:path.join(root,url.pathname.slice(1))});
        }
        failures.push('Unexpected request '+url.origin);
        return route.abort();
    });
    await page.goto(origin+'/'+target);
    await page.evaluate(()=>document.fonts.ready);
    return page;
}

async function fits(page) {
    const errors=await page.evaluate(()=>{
        const result=[];
        const doc=document.documentElement;
        if(doc.scrollWidth>doc.clientWidth+1)result.push('page overflow');
        const scope=[...document.querySelectorAll('dialog[open]')].at(-1)||document;
        for(const el of scope.querySelectorAll('button,summary,input[type=radio],.button')) {
            if(!el.offsetHeight||!el.offsetWidth||el.closest('[hidden]')||!el.getClientRects().length)continue;
            const name=el.id||el.textContent.trim().slice(0,30);
            if(el.offsetHeight<44||el.offsetWidth<44)result.push(name+' target '+el.offsetWidth+' × '+el.offsetHeight);
            if(el.scrollWidth>el.clientWidth+4&&getComputedStyle(el).overflowX==='visible')result.push(name+' overflow');
        }
        return result;
    });
    assert.deepEqual(errors,[]);
}

async function manager(browser) {
    const p=await open(browser,'index.html',390,844);
    await p.waitForFunction(()=>window.app?.desk);
    const tap=selector=>p.locator(selector).first().tap();
    // Known public fixture has two valid owners and a similarly named third.
    await p.evaluate(async()=>{
        for(const name of ['嘟嘟','小1','小10'])await app.manager.addBoss(name,'🈚️',500,'',{rate:880});
        app.directory.select('小10');
    });
    await tap('#format-text');
    await p.locator('#operation-project').evaluate((el,raw)=>{
        const data=new DataTransfer();
        data.setData('text/plain',raw);
        el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    },orders);
    await p.waitForFunction(()=>app.manager.batch?.orders.length===2);
    const balances=()=>p.evaluate(()=>['嘟嘟','小1','小10'].map(n=>app.manager.bosses[n].remaining));
    assert.deepEqual(await balances(),[500,500,500]);
    await tap('#fast-all');
    await tap('#debit-all');
    assert.equal(await p.locator('.batch-preview').count(),2);
    assert.match(await p.locator('#choice-detail').textContent(),/¥290\.40/);
    await tap('#chosen');
    await p.waitForFunction(()=>app.manager.batch?.receipts.length===2);
    assert.deepEqual(await balances(),[368,341.6,500]);
    assert.deepEqual(await p.evaluate(()=>app.manager.batch.receipts.map(x=>x.receipt.balance)),['368.00','341.60']);
    await tap('#work-modal [data-close]');
    await tap('[data-go=bills]');
    await p.locator('#club-journal .journal-line').first().waitFor();
    await p.locator('#club-journal .journal-line').filter({hasText:'158.40'}).tap();
    await p.locator('#slip-image img').waitFor({state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#slip-image img')?.naturalWidth>0);
    await p.locator('#slip-image img').waitFor();
    assert.match(await p.locator('#slip-text').textContent(),/¥341\.60/);
    await tap('#slip-modal [data-close]');
    await tap('[data-go=entry]');
    await tap('#entry-kinds [value=gift]');
    await tap('#price-tool');
    assert.ok(await p.locator('#no-discount').isChecked());
    assert.ok(await p.locator('#no-discount').isDisabled());
    await p.fill('#price-name','星光礼盒');
    await p.fill('#price-base','25.20');
    await p.fill('#price-qty','2');
    await tap('#price-apply');
    assert.equal(await p.locator('#operation-amount').inputValue(),'50.40');
    await tap('#copy-and-consume-btn');
    await tap('#choice-no');
    assert.deepEqual(await balances(),[368,341.6,500]);
    await p.close();
}

async function reader(browser) {
    const p=await open(browser,'boss.html#demo',320,690);
    const tap=selector=>p.locator(selector).first().tap();
    await p.locator('#my-journal .journal-line').first().waitFor();
    assert.equal(await p.evaluate(()=>typeof window.app),'undefined');
    assert.equal(await p.locator('#reader-balance').textContent(),'¥341.60');
    await fits(p);
    await tap('#my-journal-modes [value=income]');
    assert.match(await p.locator('#my-journal .journal-rows').textContent(),/充值撤销/);
    await tap('#my-journal-modes [value=expense]');
    assert.match(await p.locator('#my-journal .journal-rows').textContent(),/礼物退款/);
    await tap('#my-journal .journal-line');
    await p.locator('#slip-image img').waitFor({state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#slip-image img')?.naturalWidth>0);
    await p.locator('#slip-image img').waitFor();
    await tap('#slip-look');
    await tap('#page-skins [data-wear=bell]');
    await tap('#slip-skins [data-wear=sky]');
    await tap('#save-look');
    await p.locator('#slip-image img').waitFor({state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#slip-image img')?.naturalWidth>0);
    await p.locator('#slip-image img').waitFor();
    const text=()=>p.locator('#slip-text').textContent();
    assert.match(await text(),/¥158\.40/);
    assert.match(await text(),/¥341\.60/);
    await tap('#slip-share');
    await p.locator('#slip-image img').waitFor({state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#slip-image img')?.naturalWidth>0);
    await p.locator('#slip-image img').waitFor();
    assert.doesNotMatch(await text(),/小栗|DEMO-1012|余额|陪玩/);
    await tap('#slip-modal [data-close]');
    await p.addStyleTag({content:'html{font-size:200%!important}'});
    await fits(p);
    assert.ok(await p.locator('#reader-balance').evaluate(el=>el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+1));
    await p.close();
}

(async()=>{
    const launcher={chromium,webkit}[engine];
    assert(launcher,'BROWSER must be chromium or webkit');
    const browser=await launcher.launch({headless:true,executablePath:process.env.BROWSER_BIN||undefined});
    try {
        if(process.env.ONLY!=='reader')await manager(browser);
        if(process.env.ONLY!=='manager')await reader(browser);
        assert.deepEqual(failures,[]);
        console.log(engine+' · CCM01 local interface checks passed');
    } finally {
        await browser.close();
    }
})().catch(error=>{console.error(error);process.exitCode=1;});
