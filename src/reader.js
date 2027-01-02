class Reader {
    constructor(service=null){
        initDialogs();
        this.source=service;
        this.look=new Appearance('reader');
        this.slip=new Souvenir(this.look);
        this.run=0;
        this.masked=getSetting('reader.mask',false)===true;
        this.journal=new Journal($('my-journal'),{select:e=>this.slip.open(e)});
        this.ticketPeriod=dayRange();
        this.ticketLimit=30;
        this.nav=new BottomBar('journal',page=>{
            if(!this.statement)return;
            if(page==='tickets')this.renderTickets();
            if(page==='mine')this.renderMine();
        });
        bind({
            'reader-demo':()=>{this.leave();$('invitation').focus();},
            'welcome-look':()=>this.look.open(),
            'try-reader':()=>this.enter(exampleStatement()),
            'try-bind':()=>this.waitForApproval({demo:true,words:'杏仁 · 海风',club:'下雪俱乐部'}),
            'poll-bind':()=>this.approval(),
            'reject-bind':()=>this.abort(),
            'reader-refresh':()=>this.refresh(),
            'hide-balance':()=>{this.masked=!this.masked;saveSetting('reader.mask',this.masked);this.renderBalance();},
            'slip-dates':()=>askPeriod(this.ticketPeriod,period=>{this.ticketPeriod=period;this.ticketLimit=30;this.renderTickets();}),
            'more-slips':()=>{this.ticketLimit+=30;this.renderTickets();},
            'my-look':()=>this.look.open(),
            'my-club-info':()=>this.club(),
            'reader-benefits':()=>this.club(),
            'my-devices':()=>this.devices(),
            'reader-exit':()=>this.exit()
        });
        on('invitation','input',()=>{
            if(!this.source)return;
            if(this.checkingInitial){this.run++;this.checkingInitial=false;}
            $('invitation').removeAttribute('aria-invalid');
            try {invitationCode($('invitation').value);this.entryMessage('邀请格式完整，点「申请绑定」继续。');}
            catch(e){this.entryMessage($('invitation').value?e.message:'请粘贴俱乐部发来的完整邀请。');}
        });
        on('bind-form','submit',e=>{e.preventDefault();return this.apply();});
        on('personal-slips','click',e=>{
            const row=e.target.closest('[data-key]');
            const day=e.target.closest('[data-summary]')?.dataset.summary;
            if(row) {
                const event=this.journal.lookup.get(row.dataset.key);
                if(event) return this.slip.open(event);
            }
            if(day) return this.range(this.ticketRows.filter(t=>t.day===day),dayRange(day,day));
        });
        document.addEventListener('looksaved',()=>this.renderMine());
        window.addEventListener('online',()=>{if(this.statement&&!this.statement.demo)this.refresh();});
        window.addEventListener('offline',()=>{if(this.statement&&!this.statement.demo)this.warn('已离线，显示上次更新时的账单。');});
        document.addEventListener('visibilitychange',()=>{
            if(!document.hidden&&this.statement&&!this.statement.demo)this.refresh();
        });
        if(this.source){
            $('try-bind').hidden=true;
            setInterval(()=>{
                if(document.hidden)return;
                if(this.statement&&!this.statement.demo&&!$('reader-refresh').disabled)this.refresh(true);
            },30000);
            window.addEventListener('pageshow',e=>{if(e.persisted&&this.statement&&!this.statement.demo)this.refresh(true);});
        }
        const fragment=new URLSearchParams(location.hash.slice(1));
        if(fragment.has('invite')){
            const value=fragment.get('invite');
            history.replaceState(null,'',location.pathname);
            if(this.source&&value&&value.length<=256){
                $('invitation').value=value;
                this.entryMessage('邀请已填入。请先申请，再让派单核对六位数字。');
            }
            else this.entryMessage('当前仅开放示例，未发送邀请信息。');
        }else if(fragment.has('demo')) this.enter(exampleStatement());
        else if(this.source?.pending())this.waitForApproval(this.source.pending());
        else if(this.source){this.checkingInitial=true;this.resume().finally(()=>{this.checkingInitial=false;});}
        if(this.source)window.addEventListener('hashchange',()=>{
            const invite=new URLSearchParams(location.hash.slice(1)).get('invite');
            if(!invite)return;
            history.replaceState(null,'',location.pathname);
            if(this.busyBinding||this.checkingApproval)return;
            this.leave();$('invitation').value=invite;
            this.entryMessage('邀请已填入，请点「申请绑定」。');
        });
        if(!this.source) {
            $('invitation').disabled=true;
            $('invitation').placeholder='体验版无需邀请码';
            $('request-bind').hidden=true;
            this.entryMessage('当前为离线体验版。可先看示例，正式绑定需要俱乐部开通在线查账。');
            $('try-reader').className='primary';
        }
    }
    entryMessage(s,error=false){
        showValue('bind-info',s);
        $('bind-info').classList.toggle('warn-invite',error);
        if(error){$('invitation').setAttribute('aria-invalid','true');$('bind-info').scrollIntoView({block:'nearest'});}
    }
    async resume(){
        const version=++this.run;
        try {
            const data=await this.source.statement();
            if(version===this.run&&data)this.enter(data);
        }catch(e){if(version===this.run)this.entryMessage(e.status===401?'请使用俱乐部发给你的邀请。已绑定过的设备如被撤销，需要重新申请。':'连接失败，请检查网络后刷新。');}
    }
    async apply(){
        if(!this.source||this.busyBinding)return;
        const input=$('invitation'),button=$('request-bind');
        let code;
        try{code=invitationCode(input.value);}
        catch(e){
            if(/^CCM1-/i.test(input.value.trim()))input.value='';
            return this.entryMessage(e.message,true);
        }
        const version=++this.run;
        this.checkingInitial=false;
        this.busyBinding=input.readOnly=button.disabled=$('try-reader').disabled=true;
        button.textContent='正在申请…';
        this.entryMessage('正在连接俱乐部，请稍候。');
        try{
            const pending=await this.source.request(code);
            if(version===this.run){input.value='';this.waitForApproval(pending);}
        }catch(e){
            if(version===this.run)this.entryMessage(e.message||'未能发出申请，请稍后重试。',true);
        }finally{
            this.busyBinding=input.readOnly=button.disabled=$('try-reader').disabled=false;
            button.textContent='申请绑定';
        }
    }
    scheduleApproval(){
        clearTimeout(this.pollTimer);
        const p=this.pending;
        if(!p||p.demo)return;
        this.pollTimer=setTimeout(()=>{
            if(document.hidden)return this.scheduleApproval();
            this.approval(true);
        },this.polls<7?3800:10000);
    }
    waitForApproval(pending){
        this.pending=pending;this.polls=0;
        $('bind-entry').hidden=true;$('bind-pending').hidden=false;
        showValue('pair-brief',pending.club+(pending.demo?' · 流程演示':''));
        showValue('pair-words',pending.words);
        showValue('bind-progress',pending.demo?'演示申请，无需联网。':'已发出申请，正在等待派单确认。');
        showValue('poll-bind',pending.demo?'模拟对方确认':'查看确认结果');
        $('poll-bind').focus();
        this.scheduleApproval();
    }
    async approval(quiet=false){
        const p=this.pending;
        if(!p||this.checkingApproval)return;
        if(p.demo)return this.enter(exampleStatement());
        clearTimeout(this.pollTimer);
        const version=++this.run;
        this.polls++;
        this.checkingApproval=$('poll-bind').disabled=$('reject-bind').disabled=true;
        if(!quiet)showValue('bind-progress','正在查看确认结果…');
        try{
            const reply=await this.source.status(p.id);
            if(version!==this.run)return;
            if(reply.state==='approved')this.approvedId=p.id;
            if(reply.state==='approved'||this.approvedId===p.id){
                // Status can be consumed once. A lost response may still have set the session cookie.
                showValue('bind-progress','正在核对授权…');
                try{
                    const data=await this.source.statement();
                    if(version===this.run)this.enter(data);
                }catch(error){
                    if(version!==this.run)return;
                    if(![401,403].includes(error.status))throw error;
                    this.leave();
                    this.entryMessage(reply.state==='approved'?'浏览器未保存登录状态。请使用允许 Cookie 的系统浏览器重新申请。':
                        '申请已结束或会话丢失。请留在同一浏览器里，联系派单重新发邀请。',true);
                }
                return;
            }
            if(reply.state!=='pending'){
                this.leave();
                this.entryMessage('申请已过期、被拒绝或会话已失效。请在同一浏览器中使用新邀请。',true);
                return;
            }
            showValue('bind-progress',quiet?'仍在等待确认，确认后会自动打开。':'暂未确认，请让派单点「查看申请」核对数字。');
        }catch{
            if(version===this.run)showValue('bind-progress','连接中断，正在重试。请不要重复申请。');
        }finally{
            this.checkingApproval=$('poll-bind').disabled=$('reject-bind').disabled=false;
            if(this.pending===p)this.scheduleApproval();
        }
    }
    async abort(){
        if(this.checkingApproval)return;
        clearTimeout(this.pollTimer);
        const p=this.pending;
        if(p&&!p.demo) {
            $('poll-bind').disabled=$('reject-bind').disabled=true;
            try{await this.source.cancel(p.id);}
            catch{this.scheduleApproval();showValue('bind-progress','未能取消，请联网后再试。');return;}
            finally{$('poll-bind').disabled=$('reject-bind').disabled=false;}
        }
        this.leave();this.entryMessage('申请已取消，请使用新的邀请。');
    }
    warn(message=''){
        $('reader-state').hidden=!message;
        $('reader-state').textContent=message;
        $('last-update').classList.toggle('stale',!!message);
    }
    enter(data){
        ++this.run;
        this.pending=null;
        this.ticketLimit=30;this.ticketPeriod=dayRange();
        this.journal.reset();
        $('reader-welcome').hidden=true;$('reader-shell').hidden=false;
        this.update(data);
        if(!this.statement)return;
        this.nav.go('journal',{top:true});
    }
    update(data){
        if(!data||data.account==null||!Array.isArray(data.entries)||data.entries.some(e=>!e||e.account!==data.account||
            !Object.hasOwn(eventKind,e.kind)||typeof e.key!=='string'||typeof e.sort!=='string'||
            (e.delta!=null&&!Number.isSafeInteger(e.delta)))||new Set(data.entries.map(e=>e.key)).size!==data.entries.length||
            !Number.isSafeInteger(data.balance)||!Number.isSafeInteger(data.total)){
            this.leave();this.entryMessage('账单信息不完整，请重新核对绑定。');return;
        }
        // Resolve links only within the newly validated statement. Never
        // render nested source objects supplied by an adapter.
        data={...data,entries:connectEvents(data.entries.map(e=>({...e,demo:data.demo===true})))};
        this.statement=data;
        this.warn();
        $('reader-demo').hidden=!data.demo;
        showValue('reader-demo',this.source?'示例 · 去绑定':'示例');
        showValue('reader-club',data.club);
        showValue('reader-name',data.name);
        showValue('reader-discount',data.discountText||'原价');
        const at=new Date(data.updatedAt);
        showValue('last-update',data.demo?'示例 · 09:41':(localDay(at)===localDay()?'':prettyDay(localDay(at))+' ')+localTime(at)+' 更新');
        const notice=data.announcement;
        $('reader-benefits').hidden=!notice;
        $('reader-benefits').querySelector('span').textContent=notice||'';
        this.renderBalance();
        this.journal.set(data.entries);
        if(this.nav.current==='tickets')this.renderTickets();
        this.renderMine();
    }
    async refresh(quiet=false){
        if(!this.statement)return;
        const request=++this.run;
        const b=$('reader-refresh');
        b.disabled=true;
        try{
            const fresh=this.statement.demo?exampleStatement():await this.source.statement(this.statement.etag);
            if(this.run!==request)return;
            if(fresh?.same){this.warn();if(!quiet)notify('账单已是最新');return;}
            if(!fresh||fresh.account!==this.statement.account||fresh.clubId!==this.statement.clubId) {
                this.leave();this.entryMessage('本机绑定已更新，请重新确认授权。');return;
            }
            if($('slip-modal').open){
                while(dialogs.length)closeDialog();
                quiet=true;notify('账单有更新，请重新打开对应小票。');
            }
            this.update(fresh);if(!this.statement)return;
            if(!quiet)notify(fresh.demo?'已刷新示例账单':'已更新');
        }catch(error){
            if(this.run!==request)return;
            if([401,403].includes(error.status)){
                this.leave();this.entryMessage('此设备已退出或授权失效，请重新绑定。');
            }else this.warn('更新失败，正在显示上次成功读取的账单。');
        }finally{b.disabled=false;}
    }
    renderBalance(){
        const data=this.statement;
        const masked=this.masked;
        const amount=masked?'••••••':yuan(data.balance);
        const card=$('reader-balance');
        card.innerHTML=masked?amount:amount.replace('¥','<span>¥</span>');
        card.parentNode.classList.toggle('long-balance',amount.length>9||(!masked&&yuan(data.total).length>11));
        showValue('reader-total',masked?'••••••':yuan(data.total));
        const b=$('hide-balance');
        b.innerHTML='当前余额 '+icon(masked?'hidden':'eye');
        b.setAttribute('aria-label',masked?'显示余额与累计充值':'隐藏余额与累计充值');
        b.setAttribute('aria-pressed',String(masked));
    }
    renderTickets(){
        const period=this.ticketPeriod;
        const rows=this.ticketRows=this.statement.entries.filter(e=>e.kind!=='info'&&inPeriod(e,period));
        const tag=periodLabel(period,true);
        $('slip-dates').querySelector('span').textContent=tag;
        const today=rows.filter(e=>e.day===localDay());
        const picked=period.from||period.to;
        const subset=picked?rows:today;
        const label=picked?periodLabel(period):'今日小票';
        const top=$('range-summary');
        top.innerHTML=`<section class="watercard range-strip"><div class="row"><div class="hero-art"></div><div>
            <h3>${escapeHTML(label)}</h3><small>${subset.length?subset.length+' 笔变动 · 按入账日期汇总':'这段时间没有记录'}</small>
            ${subset.length?'<button class="text" id="show-summary">查看汇总小票 '+icon('right')+'</button>':''}</div></div>
            ${subset.length?digest(subset):''}</section>`;
        if(subset.length)$('show-summary').onclick=()=>this.range(subset,picked?period:dayRange(localDay(),localDay()));
        const counts=new Map();
        for(const {day} of rows)counts.set(day,1+(counts.get(day)||0));
        const byDay=new Map();
        for(const e of rows.slice(0,this.ticketLimit)){
            if(!byDay.has(e.day))byDay.set(e.day,[]);
            byDay.get(e.day).push(e);
        }
        const list=$('personal-slips');
        list.innerHTML=Array.from(byDay,([day,group])=>`<section class="date-slip"><div class="title"><h3>${escapeHTML(prettyDay(day))}</h3>
            ${day&&counts.get(day)>1&&!(day===localDay()&&!picked)&&!(period.from===day&&period.to===day)?`<button class="text" data-summary="${escapeHTML(day)}">查看当日小票 ${icon('right')}</button>`:''}</div>
            <div class="journal-rows">${group.map(e=>ledgerLine(e)).join('')}</div></section>`).join('');
        if(!rows.length){
            list.innerHTML=blank('这里还没有小票','试试其他日期','<button class="text" id="all-days">全部日期</button>');
            $('all-days').onclick=()=>{this.ticketPeriod=dayRange();this.renderTickets();};
        }
        $('more-slips').hidden=this.ticketLimit>=rows.length;
    }
    range(rows,period) {
        const {club,name,issuerMessage,demo}=this.statement;
        return this.slip.range({rows,period,club,name,issuerMessage,demo});
    }
    renderMine(){
        if(!this.statement)return;
        showValue('my-name',this.statement.name);
        const avatar=$('my-avatar');
        if(validPhoto(this.statement.avatar)){
            const img=new Image();img.alt='';img.src=this.statement.avatar;
            avatar.replaceChildren(img);
        }else showValue('my-avatar',Array.from(this.statement.name)[0]||'我');
        const {page,slip}=this.look.value;
        showValue('my-style',skins[page].name+'页面 · '+skins[slip].name+'小票');
        showValue('reader-exit',this.statement.demo?'退出示例':'退出本机');
    }
    info(title,body){
        showValue('personal-info-title',title);
        $('personal-content').innerHTML=body;
        openDialog('personal-info');
    }
    club(){
        const d=this.statement;
        this.info('俱乐部与权益',`<h3>${escapeHTML(d.club)}</h3><div>当前折扣　${escapeHTML(d.discountText||'原价')}</div>
            <p>${escapeHTML(d.benefits||'暂无其他权益')}</p><small>礼物按原价计入消费，具体金额以每笔记录为准。</small>
            <h3>公告</h3><p>${escapeHTML(d.announcement||'暂无公告')}</p>`);
    }
    devices(){
        this.info('账户与设备',`<h3>${escapeHTML(this.statement.club)}</h3>
            <p>${this.statement.demo?'示例账户，未绑定设备。':'本机只可查看本人的历史账单和小票。'}</p>
            <p>换手机时，向原派单索取新邀请，并请对方撤销旧设备。退出本机不会删除账单。</p>
            <p>用测试网址添加到主屏幕时，iOS 可用 Safari 分享菜单，安卓可用浏览器菜单。请使用普通账单入口，勿保存一次性邀请链接。</p>`);
    }
    exit(){
        if(this.statement.demo)return this.leave();
        confirmSheet('退出这台设备？','<p>再次进入需要重新向俱乐部申请绑定。</p>','确认退出',async()=>{
            await this.source.logout();this.leave();
        },{danger:true});
    }
    leave(){
        clearTimeout(this.pollTimer);this.run++;this.pending=null;this.source?.forget();
        while(dialogs.length)closeDialog();
        this.statement=null;this.ticketRows=[];this.journal.set([]);this.journal.reset();
        $('reader-shell').hidden=true;
        $('reader-welcome').hidden=false;$('bind-entry').hidden=false;$('bind-pending').hidden=true;
        for(const id of ['reader-club','reader-name','reader-discount','reader-total','reader-balance','last-update','personal-slips',
                'range-summary','my-avatar','my-name','pair-words','pair-brief','personal-content']) $(id).replaceChildren();
        $('reader-benefits').querySelector('span').textContent='';
        $('invitation').value='';
        this.warn();
        if(location.hash==='#demo')history.replaceState(null,'',location.href.split('#')[0]);
        window.scrollTo(0,0);
    }
}
new Reader(onlineBuild?new OnlineStatement():null);
