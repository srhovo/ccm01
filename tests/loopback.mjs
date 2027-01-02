// Disposable HTTPS pair. Exercise real host-only cookies, not route cookie emulation.
import {mkdtempSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:https';
import {X509Certificate,createHash} from 'node:crypto';
import {once} from 'node:events';
import {hosts,invoke,root} from './d1-local.mjs';

export async function localServers(db,hooks){
    const dir=mkdtempSync(join(tmpdir(),'ccm01-https-'));
    const key=join(dir,'key'),cert=join(dir,'cert');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1',
        '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'ignore'});
    const tls={key:readFileSync(key),cert:readFileSync(cert)};
    unlinkSync(cert);unlinkSync(key);rmdirSync(dir);
    const servers=[];
    for(const role of ['manager','reader']){
        const folder=join(root,'.beta',role);
        const policy=JSON.parse(readFileSync(join(root,'.beta',role+'.json')));
        const server=createServer(tls,async(req,res)=>{
            try{
                const url=new URL(req.url,hosts[role]);
                if(url.pathname.startsWith('/api/')){
                    const list=[];for await(const part of req)list.push(part);
                    const call=url.pathname.slice(5);
                    if(hooks('before',call))return res.destroy();
                    const reply=await invoke(new Request(url,{method:req.method,headers:req.headers,body:Buffer.concat(list)}),db,role);
                    // A bare socket close may be transparently replayed by Chromium.
                    // Corrupt the acknowledgment after commit so *both* engines must reconcile.
                    if(hooks('after',call)){
                        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
                        return res.end('{');
                    }
                    res.writeHead(reply.status,Object.fromEntries(reply.headers));
                    return res.end(await reply.text());
                }
                const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
                if(!/^(index\.html|sw\.js|app\.webmanifest|assets\/[\w-]+\.(png|woff2))$/.test(file)){res.writeHead(404);return res.end();}
                const mime=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('woff2')?'font/woff2':file.endsWith('png')?'image/png':'application/manifest+json';
                res.writeHead(200,{...policy,'Content-Type':mime});res.end(readFileSync(join(folder,file)));
            }catch(e){console.error('loopback error',e.message);res.destroy();}
        });
        server.listen(0,'127.0.0.1');await once(server,'listening');
        hosts[role]='https://'+(role==='reader'?'127.0.0.1':'localhost')+':'+server.address().port;
        servers.push(server);
    }
    const stop=()=>servers.forEach(server=>{server.closeAllConnections();server.close();});
    const spki=new X509Certificate(tls.cert).publicKey.export({format:'der',type:'spki'});
    stop.testPin=createHash('sha256').update(spki).digest('base64');
    return stop;
}
