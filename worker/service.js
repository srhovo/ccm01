class Service {
    constructor(db,req,env){
        this.db=db;this.req=req;this.env=env;this.reader=env.ROLE==='reader';
        this.time=Date.now();this.now=new Date(this.time).toISOString();
        this.model=new CardData();
    }
    q(sql,...args){return this.db.prepare(sql).bind(...args);}
    async one(...args){return this.q(...args).first();}
    async all(...args){return (await this.q(...args).all()).results;}
    async run(...args){return (await this.q(...args).run()).meta.changes;}
    async limit(group,max){
        const source=await hash(group+':'+(this.req.headers.get('CF-Connecting-IP')||'local'));
        const window=Math.floor(this.time/60000);
        const {n}=await this.one('INSERT INTO throttle(source,window,n) VALUES(?,?,1) ON CONFLICT(source,window) DO UPDATE SET n=n+1 RETURNING n',source,window);
        if(n>max)bad(429,'尝试次数过多，请稍后再试。');
        if(n===1&&group==='init')await this.db.batch([
            this.q('DELETE FROM throttle WHERE window<?',window-120),
            this.q('DELETE FROM staging WHERE expires<?',this.time),
            this.q('DELETE FROM invites WHERE expires<?',this.time),
            this.q('DELETE FROM sessions WHERE expires<?',this.time)
        ]);
    }
    async signIn(a,create){
        await this.limit(create?'init':'login',create?5:15);
        if(!/^CCM1-[0-9a-f]{64}$/.test(a.key))deny();
        const credential=await hash('owner:'+a.key);
        const token=random(32),sid=random(),digest=await hash(token);
        const seconds=86400*14,expires=this.time+seconds*1000;
        const device=this.device();
        const queries=[];
        if(create){
            ensure(a.synthetic===true,'仅限虚构测试数据。');
            const config=configFor(this.model,a.config);
            queries.push(this.q('INSERT INTO books(id,recovery,rev,next,config,updated) VALUES(?,?,1,1,?,?) ON CONFLICT(recovery) DO NOTHING',
                random(),credential,json(config),this.now));
        }
        queries.push(this.q('INSERT INTO sessions(token,sid,book,aid,device,born,expires) SELECT ?,?,id,0,?,?,? FROM books WHERE recovery=?',digest,sid,device,this.time,expires,credential),
            this.q("INSERT INTO access_log SELECT book,sid,'登录',0,? FROM sessions WHERE token=?",this.time,digest),
            this.q('SELECT book FROM sessions WHERE token=?',digest));
        const session=(await this.db.batch(queries)).at(-1).results[0];
        if(!session)deny();
        return answer({book:session.book},200,cookie(token,seconds));
    }
    device(){
        const ua=this.req.headers.get('User-Agent')||'';
        return /iPhone|iPad/.test(ua)?'iPhone 或 iPad':/Android/.test(ua)?'安卓设备':/Macintosh/.test(ua)?'Mac 或 iPad':/Windows/.test(ua)?'Windows 浏览器':'其他浏览器';
    }
    async startInvite(a){
        if(!/^[0-9a-f]{48}$/.test(a.code))bad(410,'请核对完整邀请。');
        await this.limit('claim',15);
        const ticket=await hash('invite:'+a.code);
        const token=random(32),digest=await hash(token);
        const code=crypto.getRandomValues(new Uint32Array(1))[0]%1000000;
        const words=String(code).padStart(6,'0').replace(/^(...)/,'$1 · ');
        const invite=await this.one("UPDATE invites SET state='pending',claimant=?,words=?,device=? WHERE ticket=? AND state='new' AND expires>? RETURNING id,book,expires",
            digest,words,this.device(),ticket,this.time);
        if(!invite)bad(410,'邀请无效、已使用或已过期，请联系派单重新发出。');
        const config=parse((await this.one('SELECT config FROM books WHERE id=?',invite.book)).config);
        return answer({id:invite.id,club:config.clubName,words,expires:invite.expires},200,cookie(token,900));
    }
    async checkInvite(a,cancel){
        const p=await this.one('SELECT * FROM invites WHERE id=? AND claimant=? AND expires>?',a.id,this.token,this.time);
        if(!p)return answer({state:'ended'});
        if(cancel){
            await this.run("DELETE FROM invites WHERE id=? AND claimant=?",a.id,this.token);
            return answer({state:'ended'},200,cookie('',0));
        }
        if(p.state!=='approved')return answer({state:p.state,expires:p.expires});
        const raw=random(32),token=await hash(raw),sid=random(),seconds=86400*30;
        const result=await this.db.batch([
            this.q("INSERT INTO sessions SELECT ?,?,book,aid,device,?,? FROM invites WHERE id=? AND state='approved' AND claimant=? AND expires>?",
                token,sid,this.time,this.time+seconds*1000,a.id,this.token,this.time),
            this.q('DELETE FROM invites WHERE id=? AND claimant=?',a.id,this.token)
        ]);
        if(!result[0].meta.changes)deny();
        return answer({state:'approved'},200,cookie(raw,seconds));
    }
    log(action,aid=0){
        return this.q('INSERT INTO access_log VALUES(?,?,?,?,?)',this.book,this.auth.sid,action,aid,this.time);
    }
    guard(){
        return this.q("INSERT INTO access_log SELECT NULL,'','',0,0 WHERE NOT EXISTS (SELECT 1 FROM sessions WHERE book=? AND token=? AND expires>? AND aid=0)",this.book,this.token,this.time);
    }
    async manage(path,a){
        const id=a.aid??0;
        ensure(int(id));
        const book=this.book;
        if(id&&!await this.one('SELECT 1 FROM cards WHERE book=? AND aid=?',book,id))bad(404,'未找到对应账户。');
        if(path==='devices'){
            const sessions=await this.all('SELECT sid,device,born,expires FROM sessions WHERE book=? AND aid=? AND expires>? ORDER BY born DESC',book,id,this.time);
            const invites=id?await this.all("SELECT id,words,device,expires,state FROM invites WHERE book=? AND aid=? AND expires>?",book,id,this.time):[];
            return answer({sessions,invites,self:this.auth.sid});
        }
        if(path==='invite'&&id){
            await this.limit('issue',30);
            const ticket=random(24),digest=await hash('invite:'+ticket),expires=this.time+600000;
            await this.db.batch([this.guard(),
                this.q('DELETE FROM invites WHERE book=? AND aid=?',book,id),
                this.q("INSERT INTO invites(id,book,aid,ticket,state,expires) VALUES(?,?,?,?,'new',?)",random(),book,id,digest,expires),
                this.log('创建邀请',id)]);
            return answer({code:ticket,expires});
        }
        if(path==='decision'&&id&&validId(a.id)){
            const sql=a.approve?"UPDATE invites SET state='approved' WHERE state='pending' AND book=? AND aid=? AND id=? AND expires>?":
                "DELETE FROM invites WHERE book=? AND aid=? AND id=? AND expires>?";
            const res=await this.db.batch([this.guard(),this.q(sql,book,id,a.id,this.time),
                this.q('INSERT INTO access_log SELECT ?,?,?,?,? WHERE changes()>0',book,this.auth.sid,a.approve?'确认绑定':'撤销邀请',id,this.time)]);
            if(!res[1].meta.changes)bad(410,'申请已失效，请刷新查看。');
            return answer({ok:true});
        }
        if(path==='revoke'&&validId(a.sid)&&a.sid!==this.auth.sid){
            await this.db.batch([this.guard(),this.q('DELETE FROM sessions WHERE book=? AND aid=? AND sid=?',book,id,a.sid),
                this.log('撤销设备',id)]);
            return answer({ok:true});
        }
        if(path==='rotate'){
            ensure(/^CCM1-[0-9a-f]{64}$/.test(a.key));
            await this.db.batch([this.guard(),this.q('UPDATE books SET recovery=? WHERE id=?',await hash('owner:'+a.key),book),
                this.q('DELETE FROM sessions WHERE book=? AND aid=0 AND sid!=?',book,this.auth.sid),this.log('更新登录密钥')]);
            return answer({ok:true});
        }
        if(path==='audit'){
            return answer({changes:await this.all('SELECT rev,stamp,action,summary,substr(sid,1,6) device FROM audit WHERE book=? ORDER BY rev DESC LIMIT 100',book),
                access:await this.all('SELECT stamp,action,aid,substr(sid,1,6) device FROM access_log WHERE book=? ORDER BY stamp DESC LIMIT 100',book)});
        }
        bad(404);
    }
    async handle(path,a){
        this.token=await hash((this.req.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-ccm01=([a-f0-9]{64})(?:;|$)/)?.[1]||'');
        if(this.reader){
            if(path==='request')return this.startInvite(a);
            if(path==='status'||path==='cancel')return this.checkInvite(a,path==='cancel');
        }else if(path==='login'||path==='create')return this.signIn(a,path==='create');
        if(path==='logout'){
            await this.run('DELETE FROM sessions WHERE token=?',this.token);
            return answer({ok:true},200,cookie('',0));
        }
        const s=this.auth=await this.one('SELECT book,aid,sid FROM sessions WHERE token=? AND expires>?',this.token,this.time);
        if(!s||(s.aid>0)!==this.reader)deny();
        this.book=s.book;
        if(this.reader){
            if(path==='statement')return this.statement(a);
            bad(403,'查账端只有本人读取权限。');
        }
        if(s.book!==a.book)deny();
        if(path==='head')return this.head(a);
        if(path==='records')return this.records(a);
        if(path==='commit')return this.commit(a);
        if(path==='stage')return this.stage(a);
        if(path==='result')return answer(await this.one('SELECT b.rev AS current,coalesce(a.rev,0) AS version,a.action FROM books b LEFT JOIN audit a ON a.book=b.id AND a.op=? WHERE b.id=?',a.op,s.book));
        return this.manage(path,a);
    }
    async head(a){
        const b=await this.one('SELECT rev FROM books WHERE id=?',this.book);
        if(a.poll)return answer({version:b.rev});
        if(a.version&&b.rev!==a.version)clash();
        const after=a.after||0;
        ensure(int(after));
        const [info,list]=await this.db.batch([
            this.q(after?'SELECT rev,next FROM books WHERE id=?':'SELECT * FROM books WHERE id=?',this.book),
            this.q('SELECT * FROM cards WHERE book=? AND aid>? ORDER BY aid LIMIT 80',this.book,after)
        ]);
        const infoRow=info.results[0];
        if(infoRow.rev!==b.rev)clash();
        const head=after?null:{config:parse(infoRow.config),next:infoRow.next,version:b.rev,
            bossCount:infoRow.next-1,recordCount:infoRow.n,savedAt:infoRow.updated,deleted:null};
        return answer({head,batch:after?undefined:parse(infoRow.batch),rows:list.results.map(readCard)});
    }
    async records(a){
        const {aid,start,version}=a;
        ensure(int(aid)&&int(start)&&int(version)&&int(a.end)&&a.end>start);
        const [info,events]=await this.db.batch([
            this.q('SELECT rev FROM books WHERE id=?',this.book),
            this.q('SELECT data FROM events WHERE book=? AND aid=? AND seq>=? AND seq<? ORDER BY seq LIMIT 300',this.book,aid,start,a.end)
        ]);
        if(info.results[0].rev!==version)clash();
        return answer({rows:events.results.map(x=>parse(x.data))});
    }
    async statement(a){
        const id=this.auth.aid;
        const after=a.after||0;
        ensure(int(after));
        // A reader can neither choose a book nor discover the number of other accounts.
        const [b,c]=await this.db.batch([
            this.q('SELECT config,updated FROM books WHERE id=?',this.book),
            this.q('SELECT * FROM cards WHERE book=? AND aid=?',this.book,id)
        ]);
        if(!c.results[0])deny();
        const row=readCard(c.results[0]),config=parse(b.results[0].config);
        const signature=await hash(json([this.book,id,row.updatedAt,row.count,config.clubName,config.announcement,config.issuerMessage]));
        if(a.known===signature)return answer({same:true});
        if(a.etag&&signature!==a.etag)clash();
        const records=await this.all('SELECT data,seq FROM events WHERE book=? AND aid=? AND seq>=? AND seq<? ORDER BY seq LIMIT 200',this.book,id,after,row.count);
        const entries=records.map(({seq,data})=>publicEntry({config},row,parse(data),seq));
        const basics=after?{}:{clubId:await hash('issuer:'+this.book),account:id,club:config.clubName,name:row.name,
            discountText:rateLabel(row.prefs.rate),avatar:row.prefs.avatar,benefits:row.prefs.benefits,
            announcement:config.announcement||'',issuerMessage:config.issuerMessage||'',
            balance:fen(row.remaining),total:fen(row.totalRecharge),updatedAt:row.updatedAt};
        return answer({...basics,count:row.count,etag:signature,entries});
    }
    async stage(a){
        ensure(validId(a.op)&&int(a.part)&&a.part<512&&Array.isArray(a.items)&&a.items.length>0&&a.items.length<=400);
        const version=await this.one('SELECT rev,next FROM books WHERE id=?',this.book);
        if(version.rev!==a.version||version.next!==1)clash();
        const lines=[];
        for(const x of a.items){
            ensure(int(x.id)&&x.id>0&&x.id<=50000);
            if(x.card){
                const r=x.card;
                ensure(int(r.count)&&int(fen(r.remaining))&&int(fen(r.totalRecharge)));
                const d=cardFields(this.model,r,null,x.id,x.id,this.now);
                d.createdAt=safeString(r.createdAt,80)?r.createdAt:this.now;
                d.updatedAt=safeString(r.updatedAt,80)&&Number.isFinite(Date.parse(r.updatedAt))?r.updatedAt:this.now;
                d.last=lastEvent(r.lastRecord);
                lines.push({id:x.id,card:d,balance:fen(r.remaining),total:fen(r.totalRecharge),count:r.count});
            }else{
                ensure(int(x.seq)&&x.seq<1000000);
                const r=this.model.normalizeRecord(x.record,true);
                fen(x.record.amount);
                if(x.record.before!==undefined)fen(x.record.before);
                if(x.record.after!==undefined)fen(x.record.after);
                const delta=recordDelta(r),original=r.meta?.original??null;
                ensure(original===null||(int(original)&&original<x.seq));
                if(r.before!=null&&r.after!=null&&entryTypes[r.type]&&r.type!=='信息更新'){
                    const sign=['消费','礼物','充值撤销'].includes(r.type)?-1:1;
                    ensure((r.type==='余额调整'?Math.abs(delta):sign*delta)===fen(r.amount),'导入记录金额与前后余额不符，已停止。');
                }
                lines.push({id:x.id,seq:x.seq,record:r,delta,original});
            }
        }
        const digest=await hash(json(a.items)),data=json(lines);
        ensure(size(data)<900000);
        const res=await this.one('INSERT INTO staging(book,job,part,digest,data,expires) VALUES(?,?,?,?,?,?) ON CONFLICT(book,job,part) DO UPDATE SET expires=excluded.expires WHERE digest=excluded.digest RETURNING part',
            this.book,a.op,a.part,digest,data,this.time+3600000);
        if(!res)clash();
        return answer({part:res.part});
    }
    prepareSeed(a,book,next,writes){
        const change=a.change;
        ensure(book.next===1&&!book.batch&&int(change.count)&&int(change.records)&&int(change.parts)&&change.count>0&&change.parts>0,
            '只允许向空白在线账本导入，请先新建测试账本。');
        next.config=configFor(this.model,change.config);
        next.next=change.count+1;next.n=change.records;
        // A constraint failure aborts the entire D1 batch. Never expose a partial import.
        const source=' FROM staging s, json_each(s.data) j WHERE s.book=? AND s.job=? AND s.part<? AND s.expires>?';
        const where=[this.book,a.op,change.parts,this.time];
        writes.push(
            this.q("INSERT INTO cards SELECT ?,j.value->>'id',j.value->>'$.card.name',j.value->'card',j.value->>'balance',j.value->>'total',j.value->>'count'"+source+" AND json_type(j.value,'$.card')='object'",this.book,...where),
            this.q("INSERT INTO events SELECT ?,j.value->>'id',j.value->>'seq',j.value->'record',j.value->>'delta',j.value->>'original',?"+source+" AND json_type(j.value,'$.record')='object'",this.book,next.rev,...where),
            this.q(`INSERT INTO access_log SELECT NULL,'','',0,0 WHERE
                (SELECT count(*) FROM staging WHERE book=? AND job=? AND part<? AND expires>?)<>?
                OR (SELECT count(*) FROM cards WHERE book=?)<>? OR (SELECT max(aid) FROM cards WHERE book=?)<>?
                OR (SELECT count(*) FROM events WHERE book=?)<>?
                OR EXISTS(SELECT 1 FROM cards c WHERE c.book=? AND
                   (c.count<>(SELECT count(*) FROM events e WHERE e.book=c.book AND e.aid=c.aid)
                   OR c.count-1<>COALESCE((SELECT max(seq) FROM events e WHERE e.book=c.book AND e.aid=c.aid),-1)))`,
                ...where,change.parts,this.book,change.count,this.book,change.count,this.book,change.records,this.book),
            this.q('DELETE FROM staging WHERE book=? AND job=?',this.book,a.op)
        );
        return '迁入 '+change.count+' 位老板、'+change.records+' 条记录';
    }
    async prepareRows(ch,next,items,writes){
        const ids=items.map(x=>x.old?.id??0);
        ensure(new Set(ids).size===ids.length&&ids.every(int));
        if(ch.type==='batch')ensure(ids.every(n=>n>0));
        if(!ids.length)return {rows:[],summary:'分单工作区'};
        const originals=await this.all('SELECT c.*,e.data AS prior FROM cards c LEFT JOIN events e ON e.book=c.book AND e.aid=c.aid AND e.seq=c.count-1 WHERE c.book=? AND c.aid IN (SELECT value FROM json_each(?))',this.book,json(ids));
        const map=new Map(originals.map(r=>[r.aid,readCard(r)]));
        const last=new Map(originals.filter(r=>r.prior).map(r=>[r.aid,parse(r.prior)]));
        const rows=[],events=[],log=[];
        for(const item of items){
            const {record}=item;
            const old=map.get(item.old?.id);
            if(item.old&&(!old||item.old.name!==old.name||item.old.count!==old.count||item.old.remaining!==old.remaining))clash();
            const id=old?.id||next.next++;
            const target=ch.type==='batch'?{...old,remaining:record.after}:item.boss;
            if(!old)ensure(!record&&target.remaining===0&&target.totalRecharge===0,'新卡请从零余额开始，再单独充值。');
            const d=cardFields(this.model,target,old,id,old?.position||id,this.now);
            const count=old?.count||0;
            if(record){
                ensure(d.name===old?.name&&d.prefs.archived===false);
                const e=validateIncoming(record,old,target,next.config,this.now);
                const prior=last.get(id);
                if(!ch.confirmRepeat&&prior&&prior.type===record.type&&prior.amount===record.amount&&
                    ['消费','充值','礼物','消费退款','礼物退款','余额调整'].includes(record.type)&&
                    this.time-Date.parse(prior.meta?.postedAt)<120000&&
                    (e.data.project||'')===(prior.project||'')&&(prior.meta?.original??null)===e.original){
                    bad(412,old.name+' 在两分钟内有同项目、同金额的'+record.type+' '+yuan(fen(record.amount))+'。请核对是否为另一笔。');
                }
                if(e.original!=null){
                    const first=await this.one(`SELECT data,(SELECT COALESCE(sum(abs(delta)),0) FROM events
                        WHERE book=? AND aid=? AND original=?) AS back FROM events WHERE book=? AND aid=? AND seq=?`,
                        this.book,id,e.original,this.book,id,e.original);
                    const origin=first&&parse(first.data);
                    const cap=origin&&fen(origin.amount)-first.back;
                    ensure(origin&&({'充值撤销':'充值','消费退款':'消费','礼物退款':'礼物'})[record.type]===origin.type&&
                        fen(record.amount)<=cap&&(record.type!=='充值撤销'||fen(record.amount)===cap),'退款超过可退金额，或关联的原单不匹配。');
                }
                d.last=lastEvent(e.data);
                events.push({id,seq:count,...e});next.n++;
                log.push('#'+id+' '+record.type+' '+yuan(e.delta,true));
            }else{
                if(old)ensure(fen(old.remaining)===fen(target.remaining)&&fen(old.totalRecharge)===fen(target.totalRecharge),'余额变动必须保留一笔账单。');
                log.push('#'+id+' '+(!old?'开卡':old.prefs.archived!==d.prefs.archived?d.prefs.archived?'归档':'恢复':'更新资料'));
            }
            rows.push({...d,remaining:target.remaining,totalRecharge:target.totalRecharge,count:count+(record?1:0)});
        }
        const encoded=rows.map(({remaining,totalRecharge,count,...data})=>({data,balance:fen(remaining),total:fen(totalRecharge),count}));
        writes.push(this.q(`INSERT INTO cards
            SELECT ?,value->>'$.data.id',value->>'$.data.name',value->'data',value->>'balance',value->>'total',value->>'count'
            FROM json_each(?) WHERE 1 ON CONFLICT(book,aid) DO UPDATE SET name=excluded.name,data=excluded.data,balance=excluded.balance,total=excluded.total,count=excluded.count`,
            this.book,json(encoded)));
        if(events.length)writes.push(this.q(`INSERT INTO events
            SELECT ?,value->>'id',value->>'seq',value->'data',value->>'delta',value->>'original',? FROM json_each(?)`,this.book,next.rev,json(events)));
        return {rows,summary:log.join('，')};
    }
    async commit(a){
        const ch=a.change;
        ensure(validId(a.op)&&int(a.version)&&ch&&['seed','config','put','batch','abandon'].includes(ch.type));
        const digest=await hash(json({version:a.version,change:ch}));
        const repeat=async()=>{
            const existing=await this.one('SELECT digest,rev FROM audit WHERE book=? AND op=?',this.book,a.op);
            if(!existing)return null;
            if(existing.digest!==digest)clash();
            return answer({duplicate:true,version:existing.rev});
        };
        const b=await this.one('SELECT * FROM books WHERE id=?',this.book);
        if(a.version!==b.rev)return await repeat()||clash();
        const next={config:parse(b.config),n:b.n,next:b.next,rev:b.rev+1};
        const writes=[];
        let batch=parse(b.batch),rows=[],summary='更新俱乐部设置';
        if(ch.type==='abandon')summary='已放弃待发请求，未更改余额';
        if(ch.type==='seed')summary=this.prepareSeed(a,b,next,writes);
        if(ch.type==='config')next.config=configFor(this.model,ch.config);
        if(ch.type==='put'||ch.type==='batch'){
            const isBatch=ch.type==='batch';
            if(isBatch){
                ensure(Array.isArray(ch.debits));
                checkTransition(this.model,batch,ch.batch,ch.debits);
                batch=ch.batch?{...ch.batch,revision:next.rev}:null;
            }
            ({rows,summary}=await this.prepareRows(ch,next,isBatch?ch.debits:[ch],writes));
        }
        // The revision CAS, immutable op and every balance, event and receipt
        // are committed together. A revoked writer cannot win the CAS.
        if(ch.confirmRepeat)summary+='（已核对同额记录）';
        const compare=this.q(`INSERT INTO audit(book,op,digest,rev,sid,action,stamp,summary)
              VALUES((SELECT id FROM books WHERE id=? AND rev=? AND EXISTS(
                 SELECT 1 FROM sessions WHERE book=? AND aid=0 AND token=? AND expires>?)),?,?,?,?,?,?,?)`,
            this.book,a.version,this.book,this.token,Date.now(),a.op,digest,next.rev,this.auth.sid,ch.type,this.now,summary);
        const update=this.q('UPDATE books SET rev=?,config=?,batch=?,next=?,n=?,updated=? WHERE id=?',
            next.rev,json(next.config),batch?json(batch):null,next.next,next.n,this.now,this.book);
        try{await this.db.batch([compare,...writes,update]);}
        catch(e){
            const existing=await repeat();if(existing)return existing;
            if(!await this.one('SELECT 1 FROM sessions WHERE token=?',this.token))deny();
            if((await this.one('SELECT rev FROM books WHERE id=?',this.book)).rev!==a.version)clash();
            if(String(e).includes('constraint'))bad(422,'资料重复或导入不完整，整笔操作已撤回。');
            throw e;
        }
        const head={version:next.rev,next:next.next,config:next.config,recordCount:next.n,bossCount:next.next-1,deleted:null,savedAt:this.now};
        return answer({head,...(ch.type==='batch'?{batch,rows}:ch.type==='put'?{row:rows[0]}:{})});
    }
}
async function bodyOf(req){
    const reader=req.body?.getReader();if(!reader)bad(400);
    const decoder=new TextDecoder();
    let count=0,body='';
    while(true){
        const {value,done}=await reader.read();if(done)break;
        if((count+=value.length)>1350000){await reader.cancel();bad(413,'请求过大，请拆成更小的批次。');}
        body+=decoder.decode(value,{stream:true});
    }
    try{const data=parse(body+decoder.decode());if(data&&typeof data==='object'&&!Array.isArray(data))return data;}catch{}
    bad(400);
}
export default {
    async fetch(req,env){
        const url=new URL(req.url);
        try{
            if(url.origin!==env.ORIGIN||!['manager','reader'].includes(env.ROLE))bad(403);
            if(!url.pathname.startsWith('/api/'))return env.ASSETS?env.ASSETS.fetch(req):answer({error:'未找到页面'},404);
            if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('X-CCM')!=='1'||
                req.headers.get('Content-Type')?.split(';')[0]!=='application/json'||url.search)bad(403,'请从测试站点重新打开。');
            const a=await bodyOf(req);
            return await new Service(env.DB,req,env).handle(url.pathname.slice(5),a);
        }catch(e){
            if(Number.isInteger(e.code)&&e.code>=400&&e.code<500)return answer({error:e.message},e.code);
            if(e instanceof TypeError||e instanceof RangeError||/无效|校验|格式|分单数据异常/.test(e.message))return answer({error:'数据格式不正确，未完成操作。'},422);
            // Do not send database details or identifiable information to callers or logs.
            console.error(JSON.stringify({event:'ccm01-service-error',category:String(e.message).includes('D1')?'database':'service'}));
            return answer({error:'服务暂时不可用，请重新核对同步结果。'},503);
        }
    }
};
