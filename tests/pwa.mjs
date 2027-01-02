// Install the candidate over disposable HTTPS. Inspect this profile's cache only.
import {createRequire} from 'node:module';
import {localServers} from './loopback.mjs';
import {createDB,hosts} from './d1-local.mjs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
let browser;
const stop=await localServers(createDB(),()=>false);
try{
    // Only trust the ephemeral loopback certificate, including in service worker contexts.
    browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,
        args:['--ignore-certificate-errors-spki-list='+stop.testPin]});
    for(const role of ['manager','reader']){
        const p=await browser.newPage({viewport:{width:390,height:844}});
        p.setDefaultTimeout(10000);
        p.on('pageerror',e=>console.error(e.message));
        await p.goto(hosts[role]+(role==='reader'?'/#demo':'/'));
        await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
        if(role==='manager'){
            await p.evaluate(async()=>{
                await app.ready;
                await app.manager.addBoss('离线测试','无',25.22);
            });
        }else await p.locator('#reader-balance').waitFor();
        const paths=await p.evaluate(async()=>{
            await fetch('/api/statement',{method:'POST',headers:{'Content-Type':'application/json','X-CCM':'1'},body:'{}'});
            const keys=await caches.keys();
            return Promise.all(keys.map(async key=>(await (await caches.open(key)).keys()).map(req=>new URL(req.url).pathname)));
        });
        assert.equal(paths.length,1);
        assert.equal(paths[0].length,5);
        for(const path of paths[0])assert.match(path,/^\/(app\.webmanifest|assets\/(reader|desk)-(touch|icon|large)\.png)?$/);
        await p.context().setOffline(true);
        await p.reload();
        if(role==='manager'){
            assert.equal(await p.evaluate(async()=>{await app.ready;return app.manager.bosses['离线测试'].remaining;}),25.22);
        }else {
            await p.locator('#reader-balance').waitFor();
            assert.equal(await p.innerText('#reader-balance'),'¥341.60');
        }
        assert.equal(await p.evaluate(async()=>{try{await cloudCall('statement');return true;}catch{return false;}}),false);
        await p.close();
        console.log('PASS',role,'static shell, offline local/demo restart and no cached API');
    }
}finally{stop();await browser?.close();}
