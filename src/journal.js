// Journal view models use integer fen. The reader receives only its own projection.
const eventKind = Object.freeze({
    sale:    ['消费', 'expense','play'],
    gift:    ['礼物', 'expense','gift'],
    refund:  ['消费退款','expense','undo'],
    deposit: ['充值','income','wallet'],
    cancel:  ['充值撤销','income','undo'],
    adjust:  ['余额调整','other','swap'],
    info:    ['资料变更','other','person']
});
const asFen = n=>Number.isFinite(n)?Math.round(n*100):null;
function yuan(n,sign=false) {
    if(!Number.isSafeInteger(n)) return '—';
    return (n<0?'−':sign&&n>0?'+':'')+'¥'+Math.floor(Math.abs(n)/100)+'.'+String(Math.abs(n)%100).padStart(2,'0');
}
const shortCode=id=>'#'+String(id).padStart(3,'0');
const twoDigits=n=>String(n).padStart(2,'0');
function localDay(date=new Date()) {
    return [date.getFullYear(),twoDigits(date.getMonth()+1),twoDigits(date.getDate())].join('-');
}
const localTime=d=>twoDigits(d.getHours())+':'+twoDigits(d.getMinutes());
function earlierDay(count) {
    const d=new Date();d.setDate(d.getDate()-count);return localDay(d);
}
function prettyDay(day) {
    if(!day) return '日期不详';
    if(day===localDay())return '今天';
    if(day===earlierDay(1))return '昨天';
    const [y,m,d]=day.split('-');
    return (y===String(new Date().getFullYear())?'':y+'年')+Number(m)+'月'+Number(d)+'日';
}
const dayRange=(from='',to='')=>({from,to});
function inPeriod(e,{from,to}){
    if(!from&&!to) return true;
    return !!e.day&&(!from||from<=e.day)&&(!to||e.day<=to);
}
function periodLabel({from,to},short=false) {
    if(!from&&!to) return '全部日期';
    if(from===to) return prettyDay(from);
    return short?'日期范围':(from||'最早')+' 至 '+(to||'今天');
}
function askPeriod(range,apply) {
    const a=$('day-start'),b=$('day-end');
    $('day-error').hidden=true;
    a.value=range.from;b.value=range.to;
    const set=(from,to)=>{
        if(from&&to&&from>to){
            $('day-error').hidden=false;showValue('day-error','开始日期不能晚于结束日期');return;
        }
        closeDialog();apply(dayRange(from,to));
    };
    for(const el of $('period-modal').querySelectorAll('[data-days]')) el.onclick=()=>{
        const days=el.dataset.days;
        if(days==='0') return set('','');
        set(days==='month'?localDay().slice(0,8)+'01':earlierDay(Number(days)-1),localDay());
    };
    $('day-apply').onclick=()=>set(a.value,b.value);
    openDialog('period-modal');
}
function connectEvents(rows){
    const byKey=new Map(rows.map(e=>[e.key,e]));
    for(const e of rows){
        e.updates=[];e.status=e.state||'';e.source=null;
        e.family=eventKind[e.kind]?.[1]||'other';
    }
    for(const e of rows) {
        if(!e.original) continue;
        const target=byKey.get(e.original);
        if(!target||target===e||target.account!==e.account) continue;
        if((e.kind==='refund'&&['sale','gift'].includes(target.kind))||(e.kind==='cancel'&&target.kind==='deposit')){
            target.updates.push(e);e.source=target;
        }
    }
    for(const e of rows){
        if(!e.updates.length) continue;
        e.updates.sort((a,b)=>a.order-b.order);
        const amt=e.updates.reduce((n,r)=>n+Math.abs(r.delta),0);
        e.status=e.kind==='deposit'?'已撤销':amt===-e.delta?'已全退':'部分退款';
    }
    return rows.sort((a,b)=>b.sort.localeCompare(a.sort)||b.order-a.order);
}
function journalIcon(type) {
    return `<span class="journal-icon ${eventKind[type]?.[1]||''}" aria-hidden="true">${icon(eventKind[type]?.[2]||'info')}</span>`;
}
function itemTitle(e) {
    if (e.kind==='refund') return (e.source?.kind==='gift'?'礼物退款':'消费退款');
    if (e.kind==='deposit') return '余额充值';
    if (e.kind==='gift') return '礼物 · '+(e.title||'订单');
    if (e.kind==='sale') return e.title||'消费';
    return e.label || eventKind[e.kind]?.[0] || '账单记录';
}
function entryDate(e){
    return e.day?prettyDay(e.day)+(e.time?' '+e.time:''):e.rawTime||'日期不详';
}
function ledgerLine(e,manager=false) {
    const t=itemTitle(e);
    const name=manager?e.name+' · '+t:t;
    const info=[entryDate(e),e.status||e.discountText||e.source?.ref].filter(Boolean);
    const signed=e.kind==='info'?'—':yuan(e.delta,true);
    const flow=e.delta>0?'in':e.delta<0?'out':'';
    return `<button class="journal-line" data-key="${escapeHTML(e.key)}">
        ${journalIcon(e.kind)}
        <span class="entry-main"><strong>${escapeHTML(name)}</strong><small>${info.map(s=>escapeHTML(s)).join(' · ')}</small></span>
        <span class="entry-sum${signed.length>11?' amount-long':''}"><b data-flow="${flow}" class="money">${signed}</b>
        <small>${e.kind==='info'?'查看详情':'查看小票'}${icon('right')}</small></span>
        </button>`;
}
function blank(title,sub,action='') {
    return `<div class="blank"><div class="hero-art"></div><div><strong>${escapeHTML(title)}</strong><small>${escapeHTML(sub)}</small>${action}</div></div>`;
}
function totalsOf(rows) {
    const out={expense:0,income:0,other:0};
    for(const row of rows) if(Number.isSafeInteger(row.delta)) out[row.family]+=row.delta;
    for(const k in out) if(!Number.isSafeInteger(out[k]))out[k]=null;
    return out;
}
function digest(rows) {
    const t=totalsOf(rows);
    return `<div class="digest"><div><small>消费净额</small><b class="money">${yuan(t.expense===null?null:-t.expense)}</b></div>
        <div><small>充值净额</small><b class="money">${yuan(t.income)}</b></div>
        ${t.other!==0?`<div><small>其他变动</small><b class="money">${yuan(t.other,true)}</b></div>`:''}</div>`;
}
class Journal {
    constructor(host,{manager=false,search=false,select,summary=false,scope=false,heading='我的账单'}={}) {
        this.host=host;
        this.manager=manager;this.select=select;this.summary=summary;this.scope=scope;
        this.period=dayRange();
        this.limit=60;this.rows=[];this.keyword='';
        host.innerHTML=`<div class="title journal-title"><h2 class="sprig">${heading}</h2>
            <button class="date-button">${icon('date')}<span>全部日期</span>${icon('down')}</button></div>
            <div class="journal-range" hidden></div>
            ${search?`<label class="search">${icon('search')}<input type="search" autocomplete="off" placeholder="${manager?'老板、项目或单号':'项目或单号'}" aria-label="搜索账单"></label>`:''}
            <div class="glass" id="${host.id}-modes" role="radiogroup" aria-label="账单类型"></div>
            <div class="journal-summary" hidden></div>
            <div class="journal-rows" aria-live="polite"></div>
            <button class="more-lines" hidden>加载更多</button>
            <div class="journal-end" role="status"></div>`;
        this.date=host.querySelector('.date-button');
        this.date.onclick=()=>askPeriod(this.period,p=>this.setPeriod(p));
        this.glass=new Glass($(host.id+'-modes'),[['all','全部'],['expense','消费'],['income','充值']],'all',()=>this.render());
        this.line=host.querySelector('.journal-rows');
        this.more=host.querySelector('.more-lines');
        this.more.onclick=()=>{this.limit+=60;this.render(false);};
        this.line.onclick=handled(e=>{
            if(e.target.closest('[data-reset]')) return this.reset();
            const key=e.target.closest('[data-key]')?.dataset.key;
            const row=key&&this.lookup.get(key);
            if(row) return this.select(row);
        });
        this.search=host.querySelector('input[type=search]');
        if(this.search) this.search.oninput=()=>{
            this.keyword=this.search.value.trim().toLowerCase();
            this.render();
        };
    }
    reset() {
        if(this.search)this.search.value='';
        this.glass.select('all');this.keyword='';this.setPeriod(dayRange());
    }
    setPeriod(period){this.period=period;this.render();}
    set(rows) {
        this.rows=rows;
        this.lookup=new Map(rows.map(e=>[e.key,e]));
        this.render();
    }
    wait() {
        this.rows=[];this.lookup=new Map();this.line.innerHTML='';
        this.more.hidden=true;
        this.host.querySelector('.journal-summary').hidden=true;
        this.host.querySelector('.journal-end').textContent='正在读取账单…';
    }
    render(reset=true) {
        if(reset)this.limit=60;
        const {period,keyword,glass}=this;
        const rows=this.rows.filter(e=>inPeriod(e,period)&&
            (!keyword||[this.manager?e.name:'',e.ref,e.title,e.label,e.source?.ref,this.manager?shortCode(e.account):''].some(s=>s&&s.toLowerCase().includes(keyword)))&&
            (glass.value==='all'||glass.value===e.family));
        this.visible=rows;
        const dates=periodLabel(period);
        this.date.querySelector('span').textContent=periodLabel(period,true);
        this.date.setAttribute('aria-label','选择日期，'+dates);
        const range=this.host.querySelector('.journal-range');
        range.hidden=!period.from&&!period.to;
        if(!range.hidden){range.innerHTML=`<span>${escapeHTML(dates)}</span><button class="text" aria-label="清除日期筛选">${icon('close')}</button>`;range.lastElementChild.onclick=()=>this.setPeriod(dayRange());}
        const summary=this.host.querySelector('.journal-summary');
        summary.hidden=!this.summary||!rows.length;
        if(!summary.hidden)summary.innerHTML=digest(rows);
        this.line.innerHTML=rows.length
            ?rows.slice(0,this.limit).map(e=>ledgerLine(e,this.manager)).join('')
            :blank(this.rows.length?'没有符合条件的记录':'还没有账单',this.rows.length?'换个日期或类型再看看':'入账后，记录会出现在这里',
            this.rows.length?'<button class="text" data-reset>查看全部记录</button>':'');
        this.more.hidden=rows.length<=this.limit;
        const end=this.host.querySelector('.journal-end');
        end.hidden=!rows.length;
        end.textContent=this.more.hidden?'共 '+rows.length+' 笔'+(glass.value==='all'?'':' · '+(glass.value==='income'?'含充值撤销':'含礼物和退款')):'已显示 '+this.limit+' / '+rows.length+' 笔';
    }
}
