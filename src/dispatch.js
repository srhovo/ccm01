function priceFor(unit,quantity,rate) {
    // Unit is in fen, quantity in hundredths, rate in thousandths.
    if(![unit,quantity,rate].every(v=>Number.isSafeInteger(v)&&v>0)||rate>1000)return null;
    const gross=BigInt(unit)*BigInt(quantity);
    const originalPrice=Number((gross+50n)/100n);
    const final=Number((gross*BigInt(rate)+50000n)/100000n);
    if(!Number.isSafeInteger(originalPrice)||originalPrice>1e14||final<=0||final>1e14)return null;
    return {originalPrice,final,rate,unit,quantity};
}
const entryNames={sale:'消费',deposit:'充值',gift:'礼物'};
class Dispatch {
    constructor(app) {
        this.app=app;this.m=app.manager;this.mode='sale';this.drafts=new Map();
        this.glass=new Glass($('entry-kinds'),[['sale','消费'],['deposit','充值'],['gift','礼物']],'sale',next=>this.switchMode(next));
        this.presets=getSetting('shortcuts',[]);
        if(!Array.isArray(this.presets))this.presets=[];
        this.presets=this.presets.filter(p=>p&&typeof p.name==='string'&&typeof p.unit==='string'&&amountUnits(p.price));
        this.inputIds=['operation-amount','operation-project','vip-note','exchange-coin','entry-time'];
        bind({
            'price-tool':()=>this.price(),
            'price-apply':()=>this.applyPrice(),
            'price-save':()=>this.savePrice(),
            'quick-picks':e=>this.quick(e),
            'price-presets':e=>this.quick(e)
        });
        on('price-modal','input',()=>this.reprice());
        for (const id of this.inputIds) on(id,'input',()=>{
            if(id==='operation-amount'||id==='operation-project')this.math=null;
            this.refresh();
        });
        on('co-holder','input',()=>this.refresh());
        on('entry-time','change',()=>this.app.live.select());
        on('legacy-rounding','change',()=>{
            saveSetting('legacy-rounding',$('legacy-rounding').checked);
            this.app.orders.warn();
            this.refresh();
            if(this.app.sharing.live)this.app.live.select();
            notify('新的模板将'+($('legacy-rounding').checked?'按整元四舍五入':'精确到分'));
        });
        $('legacy-rounding').checked=getSetting('legacy-rounding',false)===true;
        window.addEventListener('beforeunload',e=>{
            if(this.hasDraft()||this.drafts.size){e.preventDefault();e.returnValue='';}
        });
        this.chips();this.refresh();
    }
    current(){return this.m.findBossByName(this.m.currentBoss);}
    hasDraft(){
        return !!(this.m.currentProjects.length||this.inputIds.some(id=>$(id).value.trim())||
            this.current()&&$('co-holder').value!==this.current().coHolder);
    }
    hasStored(id,mode){
        return mode?this.drafts.has(id+'-'+mode):Object.keys(entryNames).some(kind=>this.drafts.has(id+'-'+kind));
    }
    remember(){
        const boss=this.current();
        const key=(boss?.id||0)+'-'+this.mode;
        if(!this.hasDraft()){this.drafts.delete(key);return;}
        this.drafts.set(key,{
            values:this.inputIds.map(id=>$(id).value),projects:this.m.currentProjects,
            holder:$('co-holder').value,math:this.math
        });
    }
    restore(id,mode){
        const key=(id||0)+'-'+mode,d=this.drafts.get(key);
        this.drafts.delete(key);
        this.inputIds.forEach((field,i)=>{$(field).value=d?.values[i]||'';});
        this.m.currentProjects=d?.projects||[];
        this.m.pendingPreview=null;
        this.math=d?.math||null;
        $('co-holder').value=d?.holder??this.current()?.coHolder??'🈚️';
        this.app.orders.render(false,true);
        this.app.orders.pasteVersion++;
        $('entry-more').open=!!(d?.values[2]||d?.values[3]||d?.values[4]||d&&d.holder!==this.current()?.coHolder);
    }
    willSwitch(boss){
        if(!this.current()){
            for (const kind in entryNames){
                const key='0-'+kind;
                if(this.drafts.has(key)){this.drafts.set(boss.id+'-'+kind,this.drafts.get(key));this.drafts.delete(key);}
            }
            return;
        }
        this.remember();this.switching=true;
    }
    switched(boss){
        if(this.switching){this.switching=false;this.restore(boss.id,this.mode);}
    }
    switchMode(next){
        if(next===this.mode)return;
        this.remember();
        this.mode=next;this.restore(this.current()?.id,next);
        this.chips();this.refresh();this.app.live.select();
    }
    discardAll(){
        this.last=null;this.drafts.clear();this.mode='sale';this.math=null;this.glass.select('sale');$('entry-time').value='';
        this.chips();
    }
    clear(){
        this.math=null;$('entry-time').value='';
        $('vip-note').value=$('exchange-coin').value='';
        $('co-holder').value=this.current()?.coHolder||'🈚️';
        this.app.orders.clear();$('entry-more').open=false;this.refresh();
    }
    chips(){
        const html=this.presets.map((p,i)=>p.gift===(this.mode==='gift')?`<button data-quick="${i}">${escapeHTML(p.name)} · ${yuan(amountUnits(p.price))}</button>`:'').filter(Boolean);
        $('quick-picks').innerHTML=html.slice(0,4).join('');
        $('price-presets').innerHTML=html.join('');
        $('price-presets').hidden=!html.length;
    }
    quick(e){
        const target=e.target.closest('[data-quick]');
        if(target)this.price(this.presets[Number(target.dataset.quick)]);
    }
    price(preset=null){
        if(this.m.currentProjects.length||this.mode==='deposit')return;
        const gift=this.mode==='gift';
        const rate=this.current()?.prefs?.rate||1000;
        $('price-name').value=preset?.name??$('operation-project').value;
        $('price-staff').value='';
        $('price-base').value=preset?.price||'';
        $('price-unit').value=preset?.unit||(gift?'份':'小时');
        $('price-qty').value='1';
        $('price-discount').value=rate===1000?'':rate/100;
        $('no-discount').checked=gift||rate===1000;
        $('no-discount').disabled=gift;
        $('staff-field').hidden=gift;
        $('price-discount-field').hidden=gift;
        this.reprice();openDialog('price-modal');
    }
    reprice(){
        const full=$('no-discount').checked||this.mode==='gift';
        $('price-discount').disabled=full;
        let result=null;
        try{
            const rate=full?1000:rateUnits($('price-discount').value);
            const qty=amountUnits($('price-qty').value),price=amountUnits($('price-base').value);
            result=priceFor(price,qty,rate);
            if(result&&['局','份','次','个'].includes($('price-unit').value)&&qty%100)result=null;
        }catch{ /* show the common validation message */ }
        const canName=!!$('price-name').value.trim();
        $('price-apply').disabled=!(result&&canName);
        $('price-save').disabled=!canName||!amountUnits($('price-base').value);
        $('price-math').innerHTML=result?kv('原价',yuan(result.originalPrice))+
            (result.rate<1000?kv(rateLabel(result.rate)+' · 优惠',yuan(result.originalPrice-result.final)):'')+
            kv('实扣金额',yuan(result.final),true):'<small>填入有效单价和数量，金额和时长最多两位小数。局数、份数用整数。</small>';
        return result;
    }
    applyPrice(){
        const result=this.reprice();
        if(!result||this.m.currentProjects.length)return;
        const title=[$('price-name').value.trim(),$('price-qty').value+' '+$('price-unit').value,
            this.mode==='gift'?'':$('price-staff').value.trim()].filter(Boolean).join(' · ');
        $('operation-project').value=title;
        $('operation-amount').value=(result.final/100).toFixed(2);
        this.math={...result,title};
        this.app.orders.warn();this.refresh();this.app.live.select();closeDialog();
    }
    savePrice(){
        const p={name:$('price-name').value.trim(),unit:$('price-unit').value,
            price:$('price-base').value.trim(),gift:this.mode==='gift'};
        if(!p.name||!amountUnits(p.price))return;
        const list=[p,...this.presets.filter(k=>k.name!==p.name||k.gift!==p.gift)];
        if(!saveSetting('shortcuts',list))return notify('本机未能保存常用项目',true);
        this.presets=list;this.chips();notify('已保存到常用项目');
    }
    amount(){
        return this.m.currentProjects.length?asFen(this.m.getCurrentProjectsTotal()):amountUnits($('operation-amount').value);
    }
    time(){
        return $('entry-time').value?new Date($('entry-time').value):new Date();
    }
    isGift(){
        const orders=this.app.work.singleOrders;
        return this.mode==='gift'||(this.m.currentProjects.length>0&&orders.length===this.m.currentProjects.length&&orders.every(isGiftOrder));
    }
    meta(){
        const total=this.amount();
        const meta={at:this.time().toISOString(),byOrder:!!this.m.currentProjects.length};
        if(meta.byOrder)meta.parts=orderParts(this.app.work.singleOrders);
        if(this.math&&!meta.byOrder&&this.math.final===total&&this.math.title===$('operation-project').value){
            const {unit,quantity,rate}=this.math;meta.pricing={unit,quantity,rate};
        }
        if(this.isGift())meta.discountText='不打折';
        else if(this.math&&this.mode==='sale'&&!meta.byOrder&&this.math.final===total&&this.math.title===$('operation-project').value){
            meta.originalPrice=this.math.originalPrice;meta.discountText=rateLabel(this.math.rate);
        }
        return meta;
    }
    refresh(){
        const b=this.current(),deposit=this.mode==='deposit',gift=this.isGift();
        const byOrder=this.m.currentProjects.length>0,total=this.amount();
        const batch=!!this.m.batch&&!deposit&&!byOrder&&!$('operation-project').value.trim()&&!$('operation-amount').value;
        const balance=asFen(b?.remaining);
        const after=b&&total!=null?balance+(deposit?total:-total):null;
        const over=after!=null&&(after<0||after>1e14||deposit&&asFen(b.totalRecharge)+total>1e14);
        document.body.dataset.entry=this.mode;
        $('project-field').hidden=deposit;
        $('recharge-btn').hidden=!deposit;
        $('price-tool').hidden=byOrder||deposit;
        $('quick-picks').hidden=byOrder||deposit||!$('quick-picks').children.length;
        $('output-choice').hidden=deposit;
        $('copy-and-consume-btn').hidden=deposit||batch;
        $('show-batch').hidden=!batch;
        $('sweet-hint').hidden=deposit;
        showValue('price-label',deposit?'充值金额':gift?'礼物总价':byOrder?'订单合计':'实扣金额');
        showValue('project-label',gift?'礼物名称':'消费项目');
        $('operation-project').placeholder=gift?'填写礼物或粘贴订单':'输入项目或粘贴多单';
        $('operation-amount').readOnly=byOrder&&!$('legacy-rounding').checked;
        $('pricing-note').hidden=deposit;
        showValue('pricing-note',gift?'礼物按原价扣款，不参与折扣。':byOrder?'模板总价已含折扣，按项目合计扣款。':
            this.math?'原价 '+yuan(this.math.originalPrice)+' · '+rateLabel(this.math.rate)+' · 优惠 '+yuan(this.math.originalPrice-this.math.final):
            '直接填最终金额。需计算折扣时，点「按单价算」。');
        const summary=$('entry-summary');
        summary.hidden=!total&&!$('operation-amount').value;
        summary.classList.toggle('insufficient',!!over);
        summary.innerHTML=!total?'<small class="danger">金额需大于零，精确到分。</small>':
            `<div><small>${deposit?'本次充值':'本次实扣'}</small><strong class="money">${yuan(total)}</strong></div>
             <div><small>${over?after<0?'余额不足':'超出限额':deposit?'充值后余额':'扣后余额'}</small>
             <strong class="money">${!b?'待选老板':over&&after<0?'差 '+yuan(-after):yuan(after)}</strong></div>`;
        $('copy-and-consume-btn').disabled=this.app.orders.wrongAccount()||!!over;
        $('recharge-btn').disabled=!!over;
        $('work-area').hidden=!this.m.batch||deposit;
        $('start-batch').hidden=!!this.m.batch;
        $('extras-on').hidden=!($('vip-note').value||$('exchange-coin').value||$('entry-time').value||b&&$('co-holder').value!==b.coHolder);
        $('last-slip').hidden=!(b&&this.last?.id===b.id&&b.count>this.last.index);
        for (const input of $('entry-kinds').querySelectorAll('input')) {
            const stored=this.hasStored(b?.id||0,input.value);
            input.parentElement.classList.toggle('drafted',stored);
            input.setAttribute('aria-label',entryNames[input.value]+(stored?'，有未提交草稿':''));
        }
        $('format-label').textContent=deposit?'充值后输出':'扣款后输出';
        if(this.m.batch){
            const pending=[...this.app.work.home.groups.values()].filter(g=>!g.receipt);
            $('fast-all').hidden=!pending.length;
            $('fast-all').textContent='核对本批 '+(pending.some(g=>g.problem)?'':debitTotal(pending));
        }else $('fast-all').hidden=true;
    }
    confirm(){
        const b=this.current(),mode=this.mode;
        const deposit=mode==='deposit',amt=this.amount();
        if(!b)return this.app.directory.pick();
        if(this.app.orders.wrongAccount())return notify('待扣项目与当前老板不符，请重新选择',true);
        if(!amt)return notify('请填写大于零、最多两位小数的金额',true);
        const project=$('operation-project').value.trim();
        if(mode==='gift'&&!project)return notify('请填写礼物名称',true);
        if($('entry-time').value&&(!Number.isFinite(this.time().getTime())||this.time().getTime()>Date.now()+60000))
            return notify('请选择有效的业务时间，不能晚于当前时间',true);
        const after=asFen(b.remaining)+(deposit?amt:-amt);
        if(after<0||after>1e14||deposit&&asFen(b.totalRecharge)+amt>1e14)return notify('余额不足或金额超出限额',true);
        const head=this.m.head,meta=this.meta();
        const price=meta.originalPrice?kv('原价',yuan(meta.originalPrice))+kv(meta.discountText+' · 优惠',yuan(meta.originalPrice-amt)):'';
        const details=kv('老板',b.name+' · '+shortCode(b.id))+(project?kv('项目',project):'')+
            (meta.byOrder?'<small>按订单总价扣款，礼物不打折。</small>':price)+
            ($('entry-time').value?kv('业务时间',$('entry-time').value.replace('T',' ')):'')+
            kv(deposit?'本次充值':'本次实扣',yuan(amt,true).replace(/^\+/,deposit?'+':'−'),true)+
            kv('余额',yuan(asFen(b.remaining))+' → '+yuan(after));
        const captured=this.inputIds.map(id=>$(id).value);
        const gift=this.isGift();
        confirmSheet('核对'+(gift?'礼物':entryNames[mode]),details,deposit?'确认充值':'确认扣款',async()=>{
            if(this.current()!==b||this.m.head!==head||this.mode!==mode||amt!==this.amount()||gift!==this.isGift()||
                this.inputIds.some((id,i)=>captured[i]!==$(id).value))throw conflict();
            closeDialog();
            if(deposit)await this.app.recharge(meta);
            else await this.app.copyAndConsume(meta,gift);
        });
    }
    completed(){
        this.math=null;
        const b=this.current();
        if(b)this.last={id:b.id,index:b.count-1};
        $('entry-time').value=$('exchange-coin').value='';
        $('entry-more').open=false;
        this.refresh();
    }
    async openLast(){
        const b=this.current(),last=this.last;
        if(!b||last?.id!==b.id)return;
        const rows=connectEvents(await this.app.accounts.records(b));
        if(this.current()!==b||last!==this.last||this.app.desk.nav.current!=='entry')return;
        const row=rows.find(entry=>entry.order===last.index);
        if(row)await this.app.accounts.openEntry(row);
    }
}
