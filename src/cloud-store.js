const randomCode=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const bookSetting='ccm01.selectedBook';
const selectedBook=()=>{try{return onlineBuild&&localStorage.getItem(bookSetting)||'';}catch{return '';}};
const viewerSite='https://ccm01-boss.ovosrh.workers.dev/';
function changeBook(book){
    if(book)localStorage.setItem(bookSetting,book);
    else localStorage.removeItem(bookSetting);
    location.replace('/');
}
function checkLedgerPrecision(raw){
    const ok=v=>v===undefined||v===null||Number.isSafeInteger(Math.round(Number(v)*100))&&Math.round(Number(v)*100)/100===Number(v);
    for(const b of Object.values(raw.bosses||{})){
        if(![b.remaining,b.totalRecharge].every(ok)||!Array.isArray(b.records||[])||
            (b.records||[]).some(r=>![r.amount,r.before,r.after].every(ok)))throw new Error('旧数据中有超过两位小数的金额，请先核对，未自动舍入。');
    }
}
// Only one unresolved write per book in this storage partition. The D1 version
// and operation key are the authority across tabs, profiles and devices.
class CloudStore {
    constructor(book){this.book=book;this.remote=true;}
    async call(path,data={}){
        if(this.book!==selectedBook())throw new Error('登录账户已切换，请重新打开。');
        try{return await cloudCall(path,{...data,book:this.book});}
        catch(e){
            if(e.status===401&&this.app)this.lock();
            throw e;
        }
    }
    lock(){
        if(this.locked)return;
        this.locked=true;
        document.body.replaceChildren();
        document.body.innerHTML='<main class="frame panel stack"><h1>此设备已退出</h1><p>账目已隐藏。重新登录后，可查看尚未核对的请求。</p><button class="primary">重新打开</button></main>';
        document.querySelector('button').onclick=()=>location.reload();
    }
    async outbox(kind='get',value=null){
        if(!this.db)this.db=await new Promise((resolve,reject)=>{
            const r=indexedDB.open('srhovo.ccm01.requests',1);
            r.onupgradeneeded=()=>r.result.createObjectStore('pending');
            r.onerror=()=>reject(new Error('此浏览器无法保存防重请求，请检查存储权限。'));
            r.onsuccess=()=>resolve(r.result);
        });
        return transaction(this.db,['pending'],kind==='get'?'readonly':'readwrite',(s,read,done)=>{
            read(s.pending.get(this.book),old=>{
                if(kind==='add'){
                    if(old)throw new Error('有一笔请求的结果待核对，请先点顶部「待核对」。');
                    s.pending.add(value,this.book);
                }else if(kind==='ack'&&old?.op===value)s.pending.delete(this.book);
                done(old);
            });
        });
    }
    async load(){
        const bosses=Object.create(null);
        let head,batch,after=0;
        do{
            const res=await this.call('head',{after,version:head?.version});
            if(!head){head=res.head;batch=res.batch;}
            if(!res.rows.length&&after<head.bossCount)throw inconsistent();
            for(const row of res.rows){validateRow(row);if(row.id!==++after||Object.hasOwn(bosses,row.name))throw inconsistent();bosses[row.name]=row;}
        }while(after<head.bossCount);
        if(after!==head.bossCount||Object.values(bosses).reduce((n,r)=>n+r.count,0)!==head.recordCount)throw inconsistent();
        return {bosses,head,batch};
    }
    async history(version,row,start,end){
        const out=[];
        while(start<end){
            const {rows}=await this.call('records',{aid:row.id,start,end,version});
            if(!rows.length)throw inconsistent();
            out.push(...rows);start+=rows.length;
        }
        return out;
    }
    async snapshot(version,rows){
        const result=Object.create(null);
        for(let i=0;i<rows.length;i+=5){
            const subset=rows.slice(i,i+5);
            const data=await Promise.all(subset.map(b=>this.history(version,b,0,b.count)));
            subset.forEach(({id,position,count,last,...b},j)=>{result[b.name]={...b,records:data[j]};});
        }
        return result;
    }
    async stage(version,op,{config,bosses}){
        const all=Object.values(bosses);
        if(!all.length)throw new Error('请用包含测试账户的账本备份。');
        const payload={parts:0,records:0,count:all.length,type:'seed',config};
        let items=[],bytes=0;
        const flush=async()=>{
            if(!items.length)return;
            showValue('storage-state','正在暂存第 '+(payload.parts+1)+' 段，核对后统一写入…');
            await this.call('stage',{op,version,part:payload.parts++,items});
            items=[];bytes=0;
        };
        const add=async x=>{
            const n=new TextEncoder().encode(JSON.stringify(x)).byteLength;
            if(n>600000)throw new Error('单条记录过大，未导入。请检查备份。');
            if(bytes+n>600000||items.length>=320)await flush();
            items.push(x);bytes+=n;
        };
        for(const [i,{records,...card}] of all.entries()){
            const id=i+1;
            await add({id,card:{...card,count:records.length,lastRecord:records.at(-1)}});
            for(const [seq,record] of records.entries())await add({id,seq,record});
            payload.records+=records.length;
        }
        await flush();return payload;
    }
    async write(version,change){
        if(this.stale)throw conflict();
        const op=randomCode(16);
        if(change.type==='replace')change=await this.stage(version,op,change);
        if(['delete','restore'].includes(change.type))throw new Error('在线账本请使用归档和恢复。');
        const request={version,op,change};
        await this.outbox('add',request);
        this.pending=request;
        return this.submit(request);
    }
    async submit(request){
        let state;
        try{state=await this.call('commit',request);}
        catch(e){
            if(e.status===412&&!request.change.confirmRepeat){
                if(confirm(e.message+'\n只有确实需要再记一笔时，才点确定。')){
                    // Same immutable operation key. If the acknowledgment is lost,
                    // the result endpoint checks that key before any retry.
                    return this.submit({...request,change:{...request.change,confirmRepeat:true}});
                }
                await this.outbox('ack',request.op);this.pending=null;this.indicator();
                throw new Error('已取消本次重复操作，余额没有变化。');
            }
            if([400,403,404,409,412,413,422].includes(e.status)){
                await this.outbox('ack',request.op);this.pending=null;
                if(e.status===409)this.stale=true;
                this.indicator();throw e;
            }
            this.indicator();
            throw new Error('尚未确认入账。请求已留在本机，请联网后点顶部「待核对」，不要重新扣款。');
        }
        await this.outbox('ack',request.op);
        this.pending=null;
        if(state.duplicate||request.change.type==='seed')return this.load();
        return state;
    }
    indicator(){
        const label=this.pending?'待核对':this.stale?'有更新':!navigator.onLine?'离线 · 暂存':'在线 · '+this.book.slice(0,6);
        if($('online-state')){
            showValue('online-state',label);
            $('online-access').classList.toggle('needs-check',!!(this.stale||this.pending));
        }
    }
    async resolve(){
        const req=await this.outbox();
        if(!req){this.pending=null;this.indicator();return this.sync(true);}
        const {version,current,action:outcome}=await this.call('result',{op:req.op});
        if(version||current!==req.version){
            await this.outbox('ack',req.op);this.pending=null;
            this.stale=true;this.indicator();
            if(outcome==='abandon')return confirmSheet('已放弃，未入账','<p>服务器已阻止这笔请求再次入账。重新载入会清空本页输入。</p>','重新载入',()=>this.reload());
            confirmSheet(version?'已入账，请勿再扣':'未入账，账本已有新记录',
                '<p>'+(version?'服务器已确认第 '+version+' 版。请在账单里查看原记录。':'旧版本的请求已停止，请核对后重新输入。')+'</p><p>重新载入后将清除本页未保存的输入。</p>',
                '重新载入',()=>this.reload());return;
        }
        const c=req.change,r=c.record;
        const summary=r?kv('老板',c.boss.name)+kv(r.type,yuan(asFen(r.amount))):
            c.type==='batch'?kv('分单扣款',c.debits.length+' 位老板')+c.debits.map(d=>kv(d.old.name,yuan(asFen(d.record.amount)))).join(''):
            kv('类型',({seed:'导入备份',config:'更新设置',put:'编辑资料'})[c.type]);
        confirmSheet('核对待发请求',summary+'<p>服务器暂未确认这笔请求。继续将使用同一个请求编号，成功后重新载入账本并清除本页输入。</p><button class="danger" id="abandon-write">放弃并阻止这笔请求入账</button>',
            '按原请求重试',async()=>{await this.submit(req);this.reload();});
        action('abandon-write',async()=>{
            if(!confirm('确定放弃？服务器将阻止尚未入账的请求继续提交。'))return;
            $('chosen').disabled=true;
            try{
                await this.call('commit',{op:req.op,version:req.version,change:{type:'abandon'}});
                closeDialog();await this.resolve();
            }catch(e){
                if(e.status===409){closeDialog();return this.resolve();}
                throw e;
            }finally{$('chosen').disabled=false;}
        });
    }
    reload(){
        this.app.dispatch.discardAll();this.app.dispatch.clear();location.reload();
    }
    async sync(force=false){
        const a=this.app,m=a.manager;
        if(m.busy||this.syncing||this.locked||document.hidden&&!force)return;
        this.syncing=true;
        try{
            if(this.pending&&force)return;
            const version=m.head.version;
            const status=await this.call('head',{poll:true});
            if(m.busy||m.head.version!==version)return;
            if(status.version===version){this.stale=false;if(force)notify('已是最新账本');return;}
            this.stale=true;this.indicator();
            const active=()=>a.dispatch.hasDraft()||a.dispatch.drafts.size||a.studio.draft||dialogs.length||this.pending;
            if(active()){
                if(force)confirmSheet('重新载入最新账本？','<p>本页未保存的输入和编辑会被清除。已提交记录和已保存的批次不受影响。</p>','重新载入',()=>this.reload());
                return;
            }
            const state=await this.load();
            if(m.busy||active()||m.head.version!==version)return;
            const b=a.dispatch.current();
            m.accept(state);this.stale=false;
            const next=b&&Object.values(m.bosses).find(x=>x.id===b.id&&!x.prefs.archived);
            m.currentBoss=next?.name||null;
            $('co-holder').value=next?.coHolder||'🈚️';
            a.renderClub();a.directory.refresh();a.saved();a.live.select();
            if(a.desk.nav.current==='bills')await a.accounts.readAll();
            if(force)notify('已同步最新账本');
        }finally{this.syncing=false;this.indicator();}
    }
    async attach(app){
        this.app=app;
        this.pending=await this.outbox();
        this.indicator();
        const poll=()=>this.sync().catch(()=>{if($('online-state')&&!this.pending)showValue('online-state','同步中断');});
        window.addEventListener('offline',()=>this.indicator());
        window.addEventListener('online',poll);
        document.addEventListener('visibilitychange',poll);
        window.addEventListener('pageshow',e=>{if(e.persisted)poll();});
        setInterval(poll,30000);
        if(this.pending)notify('有一笔待核对请求，请先点顶部「待核对」。',true);
    }
}
