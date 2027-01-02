// Build the shared validation kernel and two disjoint static roots. No deployment credentials.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(join(root,p),'utf8');
const slice=(file,left,right)=>{
    const code=read('src/'+file+'.js');
    const start=code.indexOf(left),end=right?code.indexOf(right,start+1):code.length;
    if(start<0||end<start)throw new Error(file+' boundaries');
    return code.slice(start,end);
};
const out=join(root,'.beta');
mkdirSync(out,{recursive:true});
const common=[
    slice('data','class CardData'),slice('accounts','const entryTypes','function avatarHTML'),
    slice('journal','const asFen','function earlierDay'),slice('dispatch','function priceFor','const entryNames'),
    slice('batch','function checkBatch','function batchGroups'),slice('order-reader','function isGiftOrder','function orderLabel'),
    read('worker/kernel.js'),read('worker/service.js')
].join('\n');
writeFileSync(join(out,'worker.mjs'),common);
for(const role of ['manager','reader']){
    const reader=role==='reader',dir=join(out,role);
    mkdirSync(join(dir,'assets'),{recursive:true});
    const name=reader?'我的账单':'记账扣卡';
    const prefix=reader?'reader':'desk';
    for(const tag of ['touch','icon']){
        const path='assets/'+prefix+'-'+tag+'.png';
        copyFileSync(join(root,path),join(dir,path));
    }
    for(let i=0;i<8;i++){
        const path='assets/round-'+i+'.woff2';
        copyFileSync(join(root,path),join(dir,path));
    }
    const html=read(reader?'boss.html':'index.html').replace('<html lang="zh-CN"','<html data-online="1" lang="zh-CN"')
        .replace('</head>', '<link rel="manifest" href="/app.webmanifest">\n</head>');
    writeFileSync(join(dir,'index.html'),html);
    writeFileSync(join(dir,'app.webmanifest'),JSON.stringify({id:'/',name:'CCM01 · '+name,short_name:name,
        display:'standalone',start_url:'/',scope:'/',lang:'zh-CN',theme_color:'#fff9f5',background_color:'#fff9f5',
        icons:[{src:'/assets/'+prefix+'-icon.png',sizes:'192x192',type:'image/png'},
            {src:'/assets/'+prefix+'-large.png',sizes:'512x512',type:'image/png'}]}));
    copyFileSync(join(root,'assets/'+prefix+'-large.png'),join(dir,'assets/'+prefix+'-large.png'));
    copyFileSync(join(root,'assets/OFL-Maiyuan.txt'),join(dir,'OFL.txt'));
    const hash=(v,enc='hex')=>createHash('sha256').update(v).digest(enc);
    const stamp=hash(html+read('worker/offline.js')).slice(0,16);
    const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
    const csp="default-src 'none'; script-src 'sha256-"+hash(script,'base64')+"'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'";
    const headers={
        'Content-Security-Policy':csp,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'X-Frame-Options':'DENY','Cache-Control':'no-cache','X-Robots-Tag':'noindex, nofollow, noarchive',
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
    };
    writeFileSync(join(out,role+'.json'),JSON.stringify(headers));
    writeFileSync(join(dir,'_headers'),'/*\n'+Object.entries(headers).map(([k,v])=>'  '+k+': '+v).join('\n')+'\n');
    writeFileSync(join(dir,'sw.js'),read('worker/offline.js').replace('@STAMP@',stamp).replaceAll('@PREFIX@',prefix));
    console.log(role,stamp);
}
