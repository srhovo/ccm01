function cloudPanel(title,body){
    showValue('cloud-title',title);
    $('cloud-body').innerHTML=body;
    if(!$('cloud-modal').open)openDialog('cloud-modal');
    $('cloud-body').scrollTop=0;
}
function action(id,fn){
    const btn=$(id);
    btn.onclick=handled(async()=>{
        if(btn.disabled)return;
        btn.disabled=true;
        try{await fn();}
        finally{btn.disabled=false;}
    });
}
function cleanChange(){
    const app=window.app;
    if(app?.dispatch?.hasDraft()||app?.dispatch?.drafts.size||app?.studio?.dirty||app?.manager?.busy)
        throw new Error('请先保存或清除正在编辑的输入，再切换账本。');
}
function ownerLogin(note=''){
    cloudPanel('在线账本 · 独立测试版',`<div class="watercard online-card"><h3>多台设备，共用一本账</h3>
        <p>同一位派单用管理密钥登录自己的设备。老板用单独的查账邀请。这里只能使用虚构数据。</p></div>
        ${note?'<p class="warning">'+escapeHTML(note)+'</p>':''}
        <button class="primary" id="cloud-create">新建在线测试账本</button>
        <p>新账本从空白开始，不会自动上传或覆盖本机数据。</p>
        <label>已有账本的管理密钥<input type="password" id="cloud-key" maxlength="80" placeholder="CCM1-…" autocomplete="off" autocapitalize="off"></label>
        <button id="cloud-login" class="lavender">登录已有账本</button>
        <small>请妥善保管密钥，不要发给老板或其他派单。它能授权完整的管理操作。</small>
        ${selectedBook()?'<button id="cloud-local">回到本机账本</button>':''}`);
    action('cloud-create',()=>newOwnerKey(false));
    action('cloud-login',async()=>{
        cleanChange();
        const key=$('cloud-key').value.trim();
        if(!/^CCM1-[0-9a-f]{64}$/.test(key))throw new Error('请粘贴完整的管理密钥。');
        const r=await cloudCall('login',{key});changeBook(r.book);
    });
    if($('cloud-local'))action('cloud-local',async()=>{
        cleanChange();
        try{await cloudCall('logout');}catch{if(!confirm('暂时无法注销在线会话。确认仅切换到本机账本？联网后请在其他设备撤销本机。'))return;}
        changeBook('');
    });
}
function newOwnerKey(rotate){
    cleanChange();
    const key='CCM1-'+randomCode(32);
    cloudPanel(rotate?'重置管理密钥':'保存你的管理密钥',`
        ${rotate?'<p class="warning">确认后旧密钥和其他管理设备会失效。本设备与已授权的老板端保持登录。</p>':
        '<label>俱乐部名称<input id="create-club" value="下雪俱乐部" maxlength="120"></label>'}
        <label>只在这里显示一次<textarea id="new-key" rows="3" readonly spellcheck="false">${key}</textarea></label>
        <button class="lavender" id="copy-key">复制管理密钥</button>
        <p>请存入密码管理器。所有设备退出后，如果密钥丢失，将无法找回在线账本。</p>
        <label class="tick"><input id="kept-key" type="checkbox">已单独保存密钥，只使用虚构测试数据</label>
        <button class="primary" id="activate-key" disabled>${rotate?'确认重置':'创建并打开空白账本'}</button>`);
    action('copy-key',async()=>{if(await copyText(key))notify('已复制，请存入密码管理器');else $('new-key').select();});
    $('kept-key').onchange=()=>{$('activate-key').disabled=!$('kept-key').checked;};
    action('activate-key',async()=>{
        if(!$('kept-key').checked)return;
        if(rotate){
            await app.manager.store.call('rotate',{key});
            closeDialog();notify('已重置密钥并退出其他管理设备');return;
        }
        const clubName=$('create-club').value.trim();
        if(!clubName)throw new Error('请填写俱乐部名称。');
        const r=await cloudCall('create',{key,config:{clubName},synthetic:true});
        changeBook(r.book);
    });
}
function onlineDate(t){return new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});}
function ownerHub(){
    const app=window.app,store=app.manager.store;
    if(!store.remote)return ownerLogin();
    const {head}=app.manager;
    const current=store.book.slice(0,6);
    cloudPanel('账号与设备',`<div class="watercard online-card"><h3>${escapeHTML(head.config.clubName)}</h3>
        <p>测试账本 ${current} · 第 ${head.version} 版<br>${head.bossCount} 位老板 · ${head.recordCount} 条历史</p></div>
        <button class="primary" id="sync-now">${store.pending?'核对待发请求':'同步最新账本'}</button>
        <button class="lavender" id="go-invites">邀请老板查账</button>
        <button id="owner-devices">管理登录设备</button><button id="owner-log">变动与授权记录</button>
        <details class="fold"><summary>备份、迁移与换机</summary><div class="inside">
        <p>同一人在另一台设备输入管理密钥即可同步。旧版请先留存未结批次和已生成回执，导出账本 JSON。仅可将虚构备份导入空白在线账本。</p>
        <p>在设置里导出账本。图文模板和底图在模板编辑器另行导出，外观与常用项目保存在此设备。iOS 可选 iCloud 云盘，安卓可选系统文件或已安装的云盘。保存文件不会自动同步账目。</p>
        <button id="owner-export">导出在线账本</button>${!head.bossCount?'<button id="owner-import">导入测试备份</button>':''}
        </div></details>
        <button id="owner-rotate">重置管理密钥</button><button class="danger" id="sign-out">退出在线账本</button>`);
    action('sync-now',async()=>{closeDialog();if(store.pending)await store.resolve();else await store.sync(true);});
    action('go-invites',()=>goInvites());
    action('owner-devices',()=>accessFor());
    action('owner-log',async()=>{
        const {changes,access}=await store.call('audit');
        const line=r=>'<div class="audit-row"><b>'+escapeHTML(r.summary||r.action)+(r.aid?' · '+shortCode(r.aid):'')+
            '</b><small>'+escapeHTML(onlineDate(r.stamp))+' · 设备 '+escapeHTML(r.device)+(r.rev?' · 第 '+r.rev+' 版':'')+'</small></div>';
        cloudPanel('最近的变动',`<h3>账本操作 · 最近 100 条</h3>${changes.map(line).join('')||'暂时没有变动'}
            <h3>登录与授权 · 最近 100 条</h3>${access.map(line).join('')}`);
    });
    action('owner-export',()=>{closeDialog();return app.backup.showExportModal();});
    if($('owner-import'))action('owner-import',()=>{closeDialog();app.backup.showImportModal();});
    action('owner-rotate',()=>newOwnerKey(true));
    action('sign-out',()=>{
        cleanChange();
        confirmSheet('退出在线账本？','<p>请先确认已保存管理密钥。本机账本保持原样。'+(store.pending?'还有请求未核对，请记得重新登录查看。':'')+'</p>',
            '确认退出',async()=>{await store.call('logout');changeBook('');},{danger:true});
    });
}
function goInvites(){
    if(!onlineBuild)return openSampleAccess();
    if(!app.manager.store.remote)return ownerLogin('邀请查账前，请先登录在线账本。');
    while(dialogs.length)closeDialog();
    app.desk.nav.go('bosses',{top:true});
    notify('点开老板详情，再选「查账授权」');
}
async function accessFor(boss){
    if(!onlineBuild)return openSampleAccess();
    const store=app.manager.store;
    if(!store.remote)return ownerLogin('请在在线账本中选择要授权的老板。');
    const aid=boss?.id||0;
    const {sessions,invites,self}=await store.call('devices',{aid});
    const target=boss?kv('老板',boss.name+' · '+shortCode(aid))+kv('权限','只读本人完整历史'):'';
    const card=(headline,note,buttons)=>'<section class="online-record"><strong>'+escapeHTML(headline)+'</strong><small>'+escapeHTML(note)+'</small>'+buttons+'</section>';
    cloudPanel(aid?'查账授权':'管理登录设备',target+
        (aid?'<button id="issue-invite" class="primary">'+(invites.length?'撤销旧邀请并重新发码':'发出一次性邀请')+'</button><button id="reload-access">刷新申请与设备</button>':'')+
        invites.map((v,i)=>card(v.state==='pending'?'核对数字 · '+v.words:v.state==='approved'?'已同意，等待对方打开':'邀请待使用',
            (v.device||'等待申请')+' · '+onlineDate(v.expires)+' 失效',
            '<div class="row wrap">'+(v.state==='pending'?'<button class="primary" id="approve-'+i+'">确认本人</button>':'')+
            '<button class="danger" id="decline-'+i+'">'+(v.state==='pending'?'拒绝申请':'撤销邀请')+'</button></div>')).join('')+
        '<h3>已登录的设备</h3>'+(sessions.map((v,i)=>card(v.device+(self===v.sid?' · 当前设备':'')+' · '+v.sid.slice(0,6),
            onlineDate(v.born)+' 登录 · '+onlineDate(v.expires)+' 到期',self===v.sid?'':'<button class="danger" id="revoke-'+i+'">撤销设备</button>')).join('')||'<p>还没有设备。</p>')+
        '<small>移除设备会让后续请求失效。已经保存的图片或文件无法远程收回。</small>');
    const reload=()=>accessFor(boss);
    if(aid){
        action('reload-access',reload);
        action('issue-invite',async()=>{
            const r=await store.call('invite',{aid});
            const url=viewerSite+'#invite='+r.code;
            const grouped=r.code.match(/.{8}/g).join('-').toUpperCase();
            cloudPanel('只发给这位老板',target+'<p>链接仅可使用一次，10 分钟后失效。收到申请后，请从原来的联系方式核对六位数字。</p>'+
                '<label>专属邀请链接<textarea readonly rows="3" id="share-link">'+escapeHTML(url)+'</textarea></label>'+
                '<button class="primary" id="copy-link">复制邀请链接</button>'+
                '<details class="fold"><summary>对方打不开链接？复制邀请码</summary><div class="inside">'+
                '<label>一次性邀请码<textarea readonly rows="3" id="share-code">'+grouped+'</textarea></label>'+
                '<button id="copy-code">复制邀请码</button></div></details><button id="see-claims">查看申请</button>');
            action('copy-link',async()=>{if(await copyText(url))notify('链接已复制，请只发给本人');else $('share-link').select();});
            action('copy-code',async()=>{if(await copyText(grouped))notify('邀请码已复制，和链接共用一次机会');else $('share-code').select();});
            action('see-claims',reload);
        });
        invites.forEach((v,i)=>{
            const decide=async approve=>{await store.call('decision',{aid,id:v.id,approve});await reload();};
            if(v.state==='pending')action('approve-'+i,()=>confirmSheet('核对首次绑定',target+kv('申请设备',v.device)+
                kv('核对数字',v.words,true)+'<p>只在与老板本人核对一致后同意。对方保持页面打开即可自动进入。</p>','核对一致并同意',()=>decide(true)));
            action('decline-'+i,()=>decide(false));
        });
    }
    sessions.forEach((v,i)=>{
        if(self!==v.sid)action('revoke-'+i,()=>confirmSheet('撤销此设备？',target+kv('设备',v.device+' · '+v.sid.slice(0,6))+
            '<p>其他设备和账目保持原样。已保存的图片无法收回。</p>','确认撤销',async()=>{await store.call('revoke',{aid,sid:v.sid});await reload();},{danger:true}));
    });
}
function enableOnline(app){
    if(!onlineBuild)return;
    const s=app.manager.store;
    $('online-access').hidden=false;
    on('online-access','click',()=>s.pending?s.resolve():s.stale?s.sync(true):ownerHub());
    if(s.remote){
        showValue('settings-kind','在线账本 · 仅限虚构数据');
        showValue('new-caption','独立在线测试，请先添加虚构老板。');
        $('pref-device').querySelector('small').textContent='同步、管理密钥与设备';
        $('pref-access').querySelector('small').textContent='发出一次性邀请与撤销';
        $('ledger-version').textContent='CCM01 · 独立在线测试版';
        $('pref-club').querySelector('small').textContent='名称、公告和小票落款';
        s.attach(app).catch(reportFailure);
    }
    addEventListener('storage',e=>{if(e.key===bookSetting&&selectedBook()!==(s.book||''))location.reload();});
}
