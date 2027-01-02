// Local adapter for the UI. No profile code is included in the reader.
const entryTypes={消费:'sale',礼物:'gift',充值:'deposit',余额调整:'adjust',消费退款:'refund',礼物退款:'refund',充值撤销:'cancel',信息更新:'info'};
function accountPrefs(raw){
    return {
        tier:String(raw?.tier||'').slice(0,24),
        benefits:String(raw?.benefits||'').slice(0,360),
        avatar:validPhoto(raw?.avatar)&&raw.avatar.length<=90000?raw.avatar:'',
        pin:raw?.pin===true,archived:raw?.archived===true,
        rate:Number.isInteger(raw?.rate)&&raw.rate>0&&raw.rate<=1000?raw.rate:1000
    };
}
function rateLabel(rate=1000){return rate&&rate<1000?(rate/100)+' 折':'原价';}
function amountUnits(raw,places=2){
    const value=String(raw??'').trim();
    if(!/^\d+(?:\.\d+)?$/.test(value)||value.length>20)return null;
    const [w,part='']=value.split('.');
    if(part.length>places)return null;
    const result=Number(w+part.padEnd(places,'0'));
    return Number.isSafeInteger(result)&&result>0&&result<=1e14?result:null;
}
function rateUnits(raw){
    if(!String(raw||'').trim())return 1000;
    const rate=amountUnits(raw);
    if(!rate||rate>1000)throw new Error('请输入大于 0 且不超过 10 的折扣，例如 8.8');
    return rate;
}
function orderParts(orders) {
    return orders.map(o=>({
        label:[o.peiwanNames.join('、'),o.duration,o.projectType].filter(Boolean).join(' · '),
        gift:isGiftOrder(o),amount:asFen(o.amount)
    }));
}
function auditShape(meta){
    if(!meta||typeof meta!=='object')return undefined;
    const str=(k,limit)=>typeof meta[k]==='string'?meta[k].slice(0,limit):'';
    return {
        at:str('at',40),name:str('name',80),club:str('club',120),issuerMessage:str('issuerMessage',160),
        original:Number.isSafeInteger(meta.original)&&meta.original>=0?meta.original:null,
        originalPrice:Number.isSafeInteger(meta.originalPrice)&&meta.originalPrice>0?meta.originalPrice:null,
        parts:Array.isArray(meta.parts)?meta.parts.filter(r=>typeof r?.label==='string'&&Number.isSafeInteger(r.amount)&&r.amount>0)
            .map(r=>({label:r.label.slice(0,500),gift:r.gift===true,amount:r.amount})):[],
        pricing:meta.pricing?{unit:meta.pricing.unit,quantity:meta.pricing.quantity,rate:meta.pricing.rate}:undefined,
        byOrder:meta.byOrder===true,discountText:str('discountText',32),reason:str('reason',500),
        postedAt:str('postedAt',40),details:str('details',2000)
    };
}
function receiptMeta(m,boss,extra={}){
    const now=new Date();
    return auditShape({at:now.toISOString(),postedAt:now.toISOString(),name:boss.name,club:m.config.slipTitle||m.config.clubName,
        issuerMessage:m.config.issuerMessage,...extra});
}
function stampOf(record){
    let date=record.meta?.at?new Date(record.meta.at):null;
    if(!date||!Number.isFinite(date.getTime())){
        const match=String(record.timestamp).match(/^(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?\s*(?:T|,?\s*)?(上午|下午)?\s*(\d{1,2})?[:：]?(\d{2})?[:：]?(\d{2})?/);
        if(!match)return {day:'',time:'',sort:'',rawTime:record.timestamp};
        const [,y,m,d,ampm,hour,min,sec]=match;
        const h=ampm?Number(hour||0)%12+(ampm==='下午'?12:0):Number(hour||0);
        date=new Date(+y,+m-1,+d,h,Number(min||0),Number(sec||0));
        if(date.getFullYear()!==+y||date.getMonth()!==+m-1||date.getDate()!==+d)return {day:'',time:'',sort:'',rawTime:record.timestamp};
        if(!hour)return {day:localDay(date),time:'',sort:date.toISOString()};
    }
    return {day:localDay(date),time:localTime(date),sort:date.toISOString()};
}
function recordDelta(record) {
    if(Number.isFinite(record.after)&&Number.isFinite(record.before))return asFen(record.after)-asFen(record.before);
    if(['消费','礼物','充值撤销'].includes(record.type))return -asFen(record.amount);
    if(['充值','消费退款','礼物退款'].includes(record.type))return asFen(record.amount);
    return null;
}
function lastEvent(record){
    if(!record)return null;
    const {sort}=stampOf(record);
    return {sort,type:record.type,delta:recordDelta(record)};
}
function eventView(m,boss,record,index){
    const keyAt=n=>boss.id+'-'+n;
    const refAt=n=>'A'+String(boss.id).padStart(3,'0')+'-'+String(n+1).padStart(5,'0');
    const kind=Object.hasOwn(entryTypes,record.type)?entryTypes[record.type]:'info';
    const meta=record.meta||{};
    const original=Number.isInteger(meta.original)&&index>meta.original?keyAt(meta.original):null;
    const title=record.project?.trim()||meta.details||'';
    return { key:keyAt(index),ref:refAt(index),account:boss.id,order:index,original,kind,title,
        ...stampOf(record),label:record.type,name:meta.name||boss.name,club:meta.club||m.config.clubName,
        issuerMessage:meta.issuerMessage,delta:recordDelta(record),before:asFen(record.before),after:asFen(record.after),
        parts:meta.parts,originalPrice:meta.originalPrice,discountText:meta.discountText,reason:meta.reason,byOrder:meta.byOrder,
        privateNote:record.note||'',historical:!record.meta };
}
function avatarHTML(boss) {
    return boss.prefs?.avatar?`<img alt="" src="${escapeHTML(boss.prefs.avatar)}">`:escapeHTML(Array.from(boss.name)[0]);
}
function kv(key,value,major=false) {
    return `<div class="kv${major?' total':''}"><span>${escapeHTML(key)}</span><b>${escapeHTML(value)}</b></div>`;
}
function compareAccount(a,b,order,pinFirst,collator) {
    if(pinFirst&&!!a.prefs?.pin!==!!b.prefs?.pin)return a.prefs?.pin?-1:1;
    if(order==='name')return collator.compare(a.name,b.name);
    if(order==='high'||order==='low')return (b.remaining-a.remaining)*(order==='high'?1:-1)||a.position-b.position;
    if(order==='recent')return (b.last?.sort||'').localeCompare(a.last?.sort||'')||a.position-b.position;
    return a.position-b.position;
}
class Accounts {
    constructor(app){
        this.app=app;this.m=app.manager;
        this.all=new Journal($('club-journal'),{heading:'账单明细',manager:true,search:true,summary:true,select:e=>this.openEntry(e)});
        this.one=new Journal($('account-journal'),{heading:'交易记录',select:e=>this.openEntry(e)});
        this.revision=0;
        bind({
            'detail-edit':()=>this.app.directory.edit(this.active().name),
            'detail-entry':()=>this.app.directory.go(this.active().name),
            'detail-invite':()=>accessFor(this.active()),
            'detail-day':()=>this.dateSlip(true),
            'detail-range':()=>this.dateSlip(false),
            'detail-adjust':()=>this.adjust(this.active()),
            'detail-archive':()=>this.archive(this.active()),
            'bill-account':()=>this.app.directory.pick('bills'),
            'bill-reset':()=>{this.all.reset();this.filterAccount(null);}
        });
        on('account-modal','dismiss',()=>{
            this.activeId=null;this.revision++;this.one.set([]);this.one.reset();
        });
        on('profile-summary','click',async e=>{
            if(!e.target.closest('[data-pin]'))return;
            const boss=this.active();
            await this.setPrefs(boss,{pin:!boss.prefs?.pin});
            this.renderSummary();
        });
        document.addEventListener('looksaved',()=>{if(this.active())this.renderSummary();});
    }
    byId(id){return Object.values(this.m.bosses).find(b=>b.id===id);}
    active(){return this.byId(this.activeId);}
    async setPrefs(boss,patch){
        if(!boss||this.m.bosses[boss.name]!==boss)throw conflict();
        const prefs=accountPrefs({...boss.prefs,...patch});
        await this.m.commit({type:'put',old:boss,boss:{...boss,prefs}});
        this.app.directory.refresh();
    }
    async records(boss) {
        const version=this.m.head.version;
        const raw=await this.m.store.history(version,boss,0,boss.count);
        if(this.m.head.version!==version)throw conflict();
        return raw.map((e,i)=>eventView(this.m,boss,e,i));
    }
    // Load statements only on navigation. Directory rows never read the full ledger.
    async readAll(){
        const id=++this.revision;
        const head=this.m.head;
        const b=this.byId(this.scope);
        showValue('bill-account-label',b?b.name:'全部老板');
        if(this.cached?.head===head&&this.cached?.scope===this.scope){
            if(this.all.rows!==this.cached.data)this.all.set(this.cached.data);
            return;
        }
        this.all.wait();
        let rows=[];
        try{
            if(b)rows=await this.records(b);
            else{
                const group=Object.values(this.m.bosses).filter(b=>b.count);
                for(let i=0;i<group.length;i+=12){
                    if(id!==this.revision||this.m.head!==head)return;
                    const records=await Promise.all(group.slice(i,i+12).map(row=>this.records(row)));
                    for(const items of records) for(const item of items)rows.push(item);
                }
            }
            if(id!==this.revision||this.m.head!==head)return;
            const data=connectEvents(rows);
            this.cached={head,scope:this.scope,data};
            this.all.set(data);
        } catch(error) {
            if(id===this.revision){this.all.set([]);reportFailure(error);}
        }
    }
    filterAccount(boss){
        this.scope=boss?.id;
        this.cached=null;
        return this.readAll();
    }
    async show(name) {
        const target=this.m.findBossByName(name);
        if(!target)return;
        this.activeId=target.id;
        this.one.reset();this.one.wait();
        this.renderSummary();
        openDialog('account-modal');
        await this.refresh();
    }
    async refresh(){
        const b=this.active();
        if(!b)return;
        const id=++this.revision;
        this.renderSummary();
        $('detail-range').hidden=true;
        const rows=await this.records(b);
        if(id!==this.revision||b!==this.active())return;
        this.one.set(connectEvents(rows));
        $('detail-range').hidden=!rows.some(r=>r.kind!=='info');
    }
    renderSummary(){
        const b=this.active();if(!b)return;
        const info=b.prefs||{};
        $('profile-summary').innerHTML=`<div class="title"><span class="avatar">${avatarHTML(b)}</span>
          <div><h3>${escapeHTML(b.name)}</h3><small>${shortCode(b.id)} · ${escapeHTML(info.tier||'会员')} · ${rateLabel(info.rate)}</small></div>
          <button data-pin class="text" aria-pressed="${!!info.pin}">${icon('flag')}${info.pin?'取消置顶':'置顶'}</button></div>
          <div class="digest"><div><small>当前余额</small><b class="money">${yuan(asFen(b.remaining))}</b></div>
          <div><small>累计充值</small><b class="money">${yuan(asFen(b.totalRecharge))}</b></div></div>`;
        $('profile-extra').innerHTML=[['共同持卡人',b.coHolder&&b.coHolder!=='🈚️'?b.coHolder:''],['会员权益',info.benefits],['内部备注',b.notes]]
            .filter(pair=>pair[1]).map(pair=>kv(...pair)).join('');
        $('profile-extra').hidden=!$('profile-extra').children.length;
    }
    dateSlip(today) {
        const period=today?dayRange(localDay(),localDay()):this.one.period;
        const b=this.active();
        const rows=this.one.rows.filter(e=>e.kind!=='info'&&inPeriod(e,period));
        if(!b||!rows.length)return notify(today?'今天没有可查看的小票':'这段时间没有符合条件的小票');
        return this.app.slip.range({rows,period,club:this.m.config.clubName,name:b.name,issuerMessage:this.m.config.issuerMessage});
    }
    async openEntry(e){
        const actions=[];
        const origin=e.source||e;
        const b=this.byId(origin.account);
        if(!b)return;
        if(!b.prefs?.archived&&['sale','gift','deposit'].includes(origin.kind)&&
            !origin.historical&&this.refundable(origin)>0&&!e.source){
            actions.push({title:origin.kind==='deposit'?'撤销这笔充值':'办理退款',danger:true,action:()=>this.adjust(b,origin)});
        }
        if(e.privateNote||e.historical){
            actions.push({title:'管理详情',action:()=>{
                this.app.desk.sheet('管理详情',kv('账本编号',shortCode(e.account))+kv('单号',e.ref)+
                kv('变动前',yuan(e.before))+kv('变动后',yuan(e.after))+
                (e.privateNote?kv('内部备注',e.privateNote):'')+
                (e.historical?'<small>导入的历史记录没有完整原始快照。只显示现有记录，不推算折扣。</small>':''));
            }});
        }
        return this.app.slip.open(e,actions);
    }
    refundable(event) {
        return Math.abs(event.delta)-event.updates.reduce((n,item)=>n+Math.abs(item.delta),0);
    }
    adjust(boss,original){
        if(!boss||boss.prefs?.archived)return;
        const cap=original?this.refundable(original):0, cancel=original?.kind==='deposit';
        const title=cancel?'撤销充值':original?'办理退款':'调整余额';
        const direction=original?cancel?-1:1:0;
        const content=kv('老板',boss.name+' · '+shortCode(boss.id))+kv('当前余额',yuan(asFen(boss.remaining)))+
            (original?kv('原单号',original.ref)+kv(cancel?'撤销金额':'最多可退',yuan(cap)):
            '<label>调整方向<select id="adjust-side"><option value="1">增加余额</option><option value="-1">减少余额</option></select></label>')+
            (cancel?'':`<label>金额（元）<input id="adjust-value" inputmode="decimal" placeholder="0.00" value="${cap?(cap/100).toFixed(2):''}"></label>`)+
            '<label>原因<input id="adjust-reason" maxlength="150" placeholder="会在对应账单中显示" required></label><div id="adjust-total"></div>'+
            '<p class="hint">仅调整卡内记录，不会向支付渠道转账。以新记录保留本次变动。</p>';
        const preview=()=>{
            const value=cancel?cap:amountUnits($('adjust-value').value);
            const sign=direction||Number($('adjust-side').value);
            const balance=asFen(boss.remaining)+value*sign;
            const invalid=!value||(original&&value>cap)||balance<0||balance>1e14||(cancel&&value>asFen(boss.totalRecharge));
            $('adjust-total').innerHTML=invalid?'<small class="danger">请核对金额、可退上限和当前余额</small>':kv('变动后余额',yuan(balance),true);
            $('chosen').disabled=!!invalid;
            return invalid?null:{value,sign,balance};
        };
        const head=this.m.head;
        confirmSheet(title,content,'确认'+title,async()=>{
            const next=preview();const reason=$('adjust-reason').value.trim();
            if(!next||!reason)throw new Error('请核对金额并填写原因');
            if(this.m.head!==head||this.m.bosses[boss.name]!==boss)throw conflict();
            const {value,balance}=next;
            const type=cancel?'充值撤销':original?original.kind==='gift'?'礼物退款':'消费退款':'余额调整';
            const updated={...boss,remaining:balance/100,updatedAt:new Date().toISOString()};
            if(cancel)updated.totalRecharge=(asFen(boss.totalRecharge)-value)/100;
            const record={type,amount:value/100,before:boss.remaining,after:updated.remaining,note:reason,
                timestamp:new Date().toLocaleString('zh-CN'),meta:receiptMeta(this.m,boss,{original:original?.order,reason})};
            await this.m.commit({type:'put',old:boss,boss:updated,record});
            closeDialog();
            if($('slip-modal').open)closeDialog();
            this.app.directory.refresh();this.app.live.select();
            if(this.active())await this.refresh();
            else await this.readAll();
            notify('已记录'+type+'，余额 '+yuan(balance));
        },{danger:true});
        $('choice-detail').oninput=preview;
        $('choice-modal').addEventListener('dismiss',()=>{$('choice-detail').oninput=null;},{once:true});
        preview();
    }
    archive(boss) {
        if(!boss)return;
        const m=this.m;
        const current=m.currentBoss===boss.name;
        if(m.batch?.orders?.some(o=>o.accountId===boss.id&&o.paid===null)||(current&&this.app.dispatch.hasDraft())||this.app.dispatch.hasStored(boss.id)){
            return notify('这位老板还有待处理的订单，请先处理或清除相关输入',true);
        }
        confirmSheet('归档老板',kv('姓名',boss.name)+kv('余额',yuan(asFen(boss.remaining)))+
            '<p>归档后不再参与匹配和扣款。账单保留，可在设置里恢复。</p>','确认归档',async()=>{
            await this.setPrefs(boss,{archived:true,pin:false});
            if(current){m.currentBoss=null;$('co-holder').value='🈚️';this.app.directory.refresh();this.app.live.select();}
            closeDialog();closeDialog($('account-modal'));notify('已归档，历史账单保留');
        },{danger:true});
    }
    archived(){
        const rows=Object.values(this.m.bosses).filter(b=>b.prefs?.archived);
        this.app.desk.sheet('归档老板',rows.length?rows.map(b=>`<div class="title"><div><strong>${escapeHTML(b.name)}</strong>
            <small>${shortCode(b.id)} · ${yuan(asFen(b.remaining))}</small></div><button class="lavender" data-unarchive="${b.id}">恢复</button></div>`).join(''):
            blank('暂无归档','归档保留账单和余额'));
        for (const btn of $('desk-content').querySelectorAll('[data-unarchive]'))btn.onclick=handled(async()=>{
            const b=this.byId(Number(btn.dataset.unarchive));
            await this.setPrefs(b,{archived:false});this.archived();notify('已恢复到老板名单');
        });
    }
}
