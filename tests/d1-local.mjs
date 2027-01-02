import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import handler from '../.beta/worker.mjs';
export const root=fileURLToPath(new URL('../',import.meta.url));
export const hosts={manager:'https://manage.ccm01.test',reader:'https://read.ccm01.test'};
export function createDB(){
    const sqlite=new DatabaseSync(':memory:');
    sqlite.exec(readFileSync(join(root,'worker/schema.sql'),'utf8'));
    const db={
        sqlite,
        prepare(sql){
            const stmt=sqlite.prepare(sql);
            return {bind(...args){
                return {
                    first(){return stmt.get(...args)||null;},
                    all(){return {results:stmt.all(...args)};},
                    run(){return {meta:stmt.run(...args)};},
                    exec(){
                        const results=stmt.all(...args);
                        return {results,meta:sqlite.prepare('select changes() as changes').get()};
                    }
                };
            }};
        },
        async batch(rows){
            sqlite.exec('BEGIN');
            try{
                const result=rows.map(x=>x.exec());
                sqlite.exec('COMMIT');return result;
            }catch(e){sqlite.exec('ROLLBACK');throw e;}
        }
    };
    return db;
}
export function invoke(req,DB,role){
    return handler.fetch(req,{DB,ROLE:role,ORIGIN:hosts[role]});
}
export function client(db,role='manager'){
    let cookie='',book='';
    return {
        get book(){return book;},
        async send(path,data={},status=200,origin=hosts[role]){
            const url=hosts[role]+'/api/'+path;
            const res=await invoke(new Request(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-CCM':'1',Cookie:cookie},
                body:JSON.stringify({book,...data})}),db,role);
            const reply=await res.json();
            if(res.status!==status)throw Error(path+' expected '+status+' got '+res.status+' '+reply.error);
            if(res.headers.has('Set-Cookie'))cookie=res.headers.get('Set-Cookie').split(';')[0];
            if(reply.book)book=reply.book;
            return reply;
        }
    };
}
export const random=()=>crypto.randomUUID().replaceAll('-','');
export const newKey=()=>'CCM1-'+random()+random();
export function put(id,remaining,amount,type='消费',extra={}){
    const after=remaining+amount*(['消费','礼物','充值撤销'].includes(type)?-1:1);
    const old={id,name:'甲',totalRecharge:500,count:0,remaining};
    return {type:'put',old,boss:{...old,remaining:after},record:{project:'对局',timestamp:'2026/09/01 00:00:00',type,before:remaining,after,amount,meta:extra}};
}
