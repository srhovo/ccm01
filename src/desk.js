class Desk {
    constructor(app) {
        this.app=app;
        this.m=app.manager;
        $('bottom-bar').hidden=false;
        this.nav=new BottomBar('entry',(key,label)=>{
            showValue('desk-heading',label);
            if(key==='bosses')app.directory.filter();
            if(key==='bills')app.accounts.readAll().catch(reportFailure);
            else app.accounts.revision++;
            if(key==='prefs')showValue('settings-club',this.m.config.clubName);
            if(key==='entry')app.dispatch.refresh();
        });
        bind({
            'pref-look':()=>app.look.open(),
            'pref-studio':()=>this.goReceipt(true),
            'pref-club':()=>this.settings(),
            'pref-separators':()=>$('open-separator-settings-btn').click(),
            'pref-shortcuts':()=>this.shortcuts(),
            'pref-access':()=>goInvites(),
            'pref-device':()=>onlineBuild?ownerHub():this.devices(),
            'pref-archive':()=>app.accounts.archived(),
            'pref-reader':()=>{window.open(onlineBuild?viewerSite+'#demo':'boss.html#demo','_blank','noopener,noreferrer');},
            'to-receipt':()=>this.goReceipt(),
            'start-batch':()=>this.app.work.append(),
            'last-slip':()=>app.dispatch.openLast(),
            'fast-all':()=>{
                if(this.m.batch) this.app.work.open(null,'debit');
            }
        });
        on('edit-ticket','click',()=>this.goReceipt());
        on('boss-search','search',()=>app.directory.filter());
        on('club-modal','dismiss',()=>showValue('settings-club',this.m.config.clubName));
        on('look-modal','dismiss',()=>this.themeStatus());
        this.themeStatus();
    }
    themeStatus(){
        const {page,slip}=this.app.look.value;
        $('pref-look').querySelector('small').textContent=skins[page].name+' · '+skins[slip].name+'纪念票';
    }
    sheet(title,body){
        showValue('desk-sheet-title',title);$('desk-content').innerHTML=body;openDialog('desk-sheet');
    }
    goReceipt(edit=false){
        if(this.nav.current!=='entry')this.nav.go('entry');
        if(edit&&!this.app.studio.draft&&!$('edit-ticket').disabled)this.app.studio.begin();
        requestAnimationFrame(()=>$('receipt-panel').scrollIntoView({behavior:mediaPrefersStill.matches?'instant':'smooth',block:'start'}));
    }
    shortcuts(){
        const dispatch=this.app.dispatch;
        this.sheet('常用项目',`<p>只保存项目名称、单价和单位，不记录老板或陪玩姓名。</p>
            <div class="compact-list" id="shortcut-list"></div><button id="shortcut-new" class="primary">${icon('plus')}添加常用项目</button>`);
        $('shortcut-list').innerHTML=dispatch.presets.map((p,i)=>`<div class="title"><div>
            <strong>${escapeHTML(p.name)}</strong><small>${p.gift?'礼物':'消费'} · ${yuan(amountUnits(p.price))} / ${escapeHTML(p.unit)}</small></div>
            <button data-cut="${i}" class="text danger">移除</button></div>`).join('')||blank('还没有常用项目','输入单价后，点「存为常用」');
        $('shortcut-list').onclick=e=>{
            const target=e.target.closest('[data-cut]');if(!target)return;
            const index=Number(target.dataset.cut);
            const list=dispatch.presets.filter((p,i)=>i!==index);
            if(!saveSetting('shortcuts',list))return notify('本机未能更新',true);
            dispatch.presets=list;dispatch.chips();this.shortcuts();
        };
        $('shortcut-new').onclick=()=>{
            closeDialog();this.nav.go('entry',{top:true});
            if(dispatch.mode==='deposit'){dispatch.glass.select('sale');dispatch.switchMode('sale');}
            if(this.m.currentProjects.length)return notify('请先处理当前已提取的项目，或在空白记账页添加常用项目。');
            dispatch.price();
        };
    }
    settings(){
        const c=this.m.config;
        this.sheet('俱乐部设置',`<button id="pref-rename" class="lavender">${icon('store')}名称与锁定</button>
            <label>公告<textarea id="pref-announcement" rows="3" maxlength="500" placeholder="选填，供老板端查看"></textarea></label>
            <label>小票抬头<input id="pref-title" maxlength="80" placeholder="默认使用俱乐部名称"></label>
            <label>小票落款<input id="pref-message" maxlength="100" placeholder="谢谢你的支持，期待下次见"></label>
            <small>抬头和落款只用于之后的交易小票。发布公告需要连接在线账本。</small>
            <button id="save-club-extra" class="primary">保存到本机</button>`);
        if(this.m.store.remote){
            $('save-club-extra').textContent='保存到在线账本';
            $('desk-content').querySelector('small').textContent='公告会向这本账的已授权老板展示。小票抬头与落款只用于新交易。';
        }
        $('pref-announcement').value=c.announcement||'';
        $('pref-title').value=c.slipTitle||'';
        $('pref-message').value=c.issuerMessage||'';
        $('pref-rename').onclick=()=>$('club-btn').click();
        $('save-club-extra').onclick=handled(async()=>{
            const patch={announcement:$('pref-announcement').value.trim(),slipTitle:$('pref-title').value.trim(),issuerMessage:$('pref-message').value.trim()};
            await this.m.configure(config=>Object.assign(config,patch));
            closeDialog();notify(this.m.store.remote?'在线设置已保存':'本机设置已保存');
        });
    }
    devices(){
        this.sheet('账号与设备',`<div class="watercard device-head"><h3>本机账本</h3>
            <div class="kv"><span>管理端</span><b>仅此浏览器</b></div>
            <div class="kv"><span>在线同步</span><b>尚未连接</b></div></div>
            <p>每位老板由一位派单管理。授权查账只开放该老板的本人历史和小票，不授予改账权限。</p>
            <p>当前数据保存在此浏览器。清除网站数据、换浏览器或换机前，请先导出并核对备份。</p>
            <h3>保存到云盘</h3><p>iPhone 或 iPad 可在“文件”中选 iCloud 云盘。安卓可选系统文件夹或已安装的云盘，再核对文件是否上传完成。</p>
            <p>文件备份不提供实时查账。当前体验版还没有连接在线账本。</p>
            <h3>添加到主屏幕</h3>
            <p>使用独立测试网址时，iPhone 与 iPad 可从 Safari 的分享菜单添加，安卓可从浏览器菜单添加。不同入口的本机存储可能分开，请先核对账本。离线文件不保证能安装。</p>
            <button class="primary" id="go-storage">存储与恢复</button>`);
        $('go-storage').onclick=()=>{closeDialog();$('open-storage').click();};
    }
}

function openSampleAccess(){
    const box=$('pair-demo');
    const phrase='杏仁 · 海风';
    let step='start';
    const states={
        start:['邀请老板查账','老板只能查看本人完整账单。首次绑定和换机，都要核对设备。','预览发码'],
        issued:['一次性邀请','体验邀请不能登录。正式邀请应单独发给本人，过期或使用一次后失效。','模拟收到申请'],
        expired:['邀请已过期','原来的邀请已经失效。核对身份后重新发送，旧邀请不会恢复。','重新预览邀请'],
        rejected:['已拒绝申请','这台设备未获授权。如需重新申请，请核对本人身份后再发邀请。','重新预览邀请'],
        revoked:['已撤销示例设备','原查账入口失效。已经保存到设备的图片和文件无法远程收回。','预览换机邀请'],
        confirm:['核对申请','请通过原来的联系方式，确认申请人看到的核对词。','确认绑定示例账户'],
        bound:['已绑定示例设备','仅这位老板的本人历史和小票。查账设备无权扣款、退款或删除记录。','撤销示例设备'],
        ended:['体验已结束','模拟邀请和绑定已失效，没有发出真实邀请码。','重新体验']
    };
    function render(){
        const [title,message,action]=states[step];
        box.querySelector('.body').innerHTML=`<span class="demo-badge">流程演示 · 虚构账户</span>
            <h3>${title}</h3><p>${message}</p>
            ${step==='issued'?'<b class="pair-token">示例邀请 · 不可登录</b>':''}
            ${step==='confirm'?`<div class="pair-token">${phrase}</div>`:''}
            <div class="kv"><span>小栗 · #027</span><b>晴雪俱乐部</b></div>
            ${step==='bound'||step==='confirm'?'<div class="kv"><span>申请设备</span><b>手机浏览器</b></div><div class="kv"><span>权限</span><b>本人只读</b></div>':''}
            <button class="${step==='bound'?'destructive':'primary'}" id="pair-next">${action}</button>
            ${step==='issued'?'<button id="pair-expire" class="text">模拟邀请过期</button>':''}
            ${['issued','confirm'].includes(step)?`<button id="pair-stop">${step==='confirm'?'拒绝申请':'撤销邀请'}</button>`:''}`;
        $('pair-next').onclick=()=>{
            if(step==='bound')return confirmSheet('撤销示例设备？',
                kv('示例账户','小栗 · #027')+kv('设备','手机浏览器')+
                '<p>设备将失去查账权限，账单和已保存的图片保持原样。</p>','确认撤销',()=>{
                    closeDialog();step='revoked';render();
                },{danger:true});
            step=({start:'issued',issued:'confirm',expired:'issued',rejected:'issued',revoked:'issued',confirm:'bound',ended:'start'})[step];render();
        };
        if($('pair-stop'))$('pair-stop').onclick=()=>{step=step==='confirm'?'rejected':'ended';render();};
        if($('pair-expire'))$('pair-expire').onclick=()=>{step='expired';render();};
        box.querySelector('.body').scrollTop=0;
        if(box.open)$('pair-next').focus({preventScroll:true});
    }
    render();openDialog('pair-demo');
}
