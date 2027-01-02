class Directory {
    constructor(app) {
        this.app=app;
        this.manager=app.manager;
        this.rows=new Map();
        this.limit=60;
        this.order=getSetting('order','recent');
        if(!['recent','name','high','low','original'].includes(this.order))this.order='recent';
        this.pins=getSetting('pins-first',true)!==false;
        $('pins-first').checked=this.pins;
        bind({
            'more-bosses':()=>{this.limit+=60;this.drawRows();},
            'switch-member':()=>this.pick(),
            'quick-new':()=>this.add(),
            'entry-add':()=>this.add(),
            'new-account':()=>this.add(),
            'save-boss-edit-btn':()=>this.saveEdit(),
            'view-history-btn':()=>this.showHistory(),
            'boss-sort':()=>openDialog('sort-modal'),
            'sort-options':e=>{
                const key=e.target.closest('[data-order]')?.dataset.order;
                if(!key)return;
                this.order=key;saveSetting('order',key);closeDialog();this.limit=60;this.filter();
            },
            'boss-list':e=>{
                const row=e.target.closest('[data-boss]');
                if(!row)return;
                const name=row.dataset.boss;
                if(e.target.closest('.remember-boss'))return this.go(name);
                return this.app.accounts.show(name);
            },
            'quick-more':()=>this.drawQuick(this.quickLimit+60),
            'quick-rows':e=>{
                const row=e.target.closest('[data-for]');
                if(!row)return;
                const b=this.app.accounts.byId(Number(row.dataset.for));
                if(this.picking==='bills'){closeDialog();return this.app.accounts.filterAccount(b);}
                if(b)this.go(b.name);
            },
            'pick-avatar':()=>$('avatar-file').click(),
            'clear-avatar':()=>{this.avatar='';this.displayAvatar();}
        });
        on('new-boss-form','submit',e=>this.create(e));
        on('boss-search','input',()=>{this.limit=60;this.filter();});
        on('quick-query','input',()=>this.drawQuick());
        on('pins-first','change',e=>{this.pins=e.target.checked;saveSetting('pins-first',this.pins);this.filter();});
        on('avatar-file','change',async e=>{
            const file=e.target.files[0],editing=this.editing;e.target.value='';
            if(!file)return;
            $('save-boss-edit-btn').disabled=true;
            try {
                const result=await localPicture(file,true);
                if(this.editing===editing&&$('edit-boss-modal').open){
                    this.avatar=result.photo;this.displayAvatar();
                }
            }finally{$('save-boss-edit-btn').disabled=false;}
        });
        on('edit-boss-modal','dismiss',()=>{this.editing=null;this.avatar='';$('edit-avatar').replaceChildren();});
    }
    matching(keyword,bills=false){
        const m=this.manager;
        const source=/^#\d+$/.test(keyword.trim())?Object.values(m.bosses)
            .filter(b=>b.id===Number(keyword.trim().slice(1))).map(b=>b.name):m.searchBosses(keyword);
        return source.map(n=>m.bosses[n]).filter(b=>b&&(bills||!b.prefs?.archived))
            .sort((a,b)=>compareAccount(a,b,this.order,this.pins,m.collator));
    }
    filter(){
        this.matches=this.matching($('boss-search').value);
        const active=this.manager.getBossList().filter(n=>!this.manager.bosses[n].prefs?.archived).length;
        showValue('boss-count',this.matches.length);
        showValue('boss-stats','搜索到 '+this.matches.length+' 位老板');
        const list=$('boss-list'),empty=$('empty-list');
        list.hidden=!this.matches.length;empty.hidden=!!this.matches.length;
        if(!empty.hidden){
            empty.innerHTML=active?blank('没找到匹配的老板','换个关键词，也可以搜索编号'):blank('还没有老板','先添加一位，再开始记账');
        }
        for(const choice of $('sort-options').querySelectorAll('button')){
            const selected=choice.dataset.order===this.order;
            choice.setAttribute('aria-pressed',String(selected));
            if(selected)$('boss-sort').querySelector('span').textContent=choice.textContent;
        }
        this.drawRows();
    }
    drawRows(){
        const visible=this.matches.slice(0,this.limit);
        const ids=new Set(visible.map(b=>b.id));
        const list=$('boss-list');
        $('more-bosses').hidden=visible.length>=this.matches.length;
        for(const [key,row] of this.rows)if(!ids.has(key)){
            row.remove();this.rows.delete(key);
        }
        for (const [i,b] of visible.entries()){
            let row=this.rows.get(b.id);
            if(!row){
                row=document.createElement('article');row.className='account-row';
                this.rows.set(b.id,row);
            }
            if(list.children[i]!==row)list.insertBefore(row,list.children[i]);
            row.classList.toggle('selected',this.manager.currentBoss===b.name);
            const hasDraft=this.app.dispatch?.hasStored(b.id)||(this.manager.currentBoss===b.name&&this.app.dispatch?.hasDraft());
            if(row.boss===b&&row.hasDraft===hasDraft)continue;
            row.hasDraft=hasDraft;
            row.boss=b;row.dataset.boss=b.name;
            const last=b.last;
            const info=last?last.type+(last.delta!=null?' '+yuan(last.delta,true):''):'暂无交易';
            row.innerHTML=`<button class="select-boss" aria-haspopup="dialog">
                <span class="avatar">${avatarHTML(b)}</span>
                <span class="account-name"><strong>${escapeHTML(b.name)}</strong> <small>${shortCode(b.id)}</small>${b.prefs?.pin?icon('flag'):''}${hasDraft?'<small class="draft-tag">草稿</small>':''}</span>
                <b class="money">${yuan(asFen(b.remaining))}</b>
                <span class="account-sub">${escapeHTML(b.prefs?.tier||'')} ${rateLabel(b.prefs?.rate)} · 累充 ${yuan(asFen(b.totalRecharge))}</span>
                <span class="account-last">${escapeHTML(info)}</span>
                </button><button class="remember-boss text">记一笔 ${icon('right')}</button>`;
            row.lastElementChild.setAttribute('aria-label','为'+b.name+'记一笔');
            row.firstElementChild.setAttribute('aria-label','查看'+b.name+'详情，余额'+yuan(asFen(b.remaining)));
        }
    }
    refresh(){
        if(this.app.desk?.nav?.current==='bosses')this.filter();
        else showValue('boss-count',this.manager.getBossCount());
        const b=this.manager.findBossByName(this.manager.currentBoss);
        const card=$('current-boss-info');
        card.classList.toggle('wide',!!b&&(b.remaining>=1e5||b.totalRecharge>=1e6||Array.from(b.name).length>12));
        $('keeper-details').hidden=!b;$('no-keeper').hidden=!!b;
        showValue('current-name',b?.name||'选择老板');
        showValue('account-tag',b?shortCode(b.id):'');
        $('switch-hint').innerHTML=(b?'换人':'查找')+icon('down');
        showValue('current-holder',b?.coHolder||'—');
        $('current-holder').parentElement.hidden=!b?.coHolder||b.coHolder==='🈚️';
        showValue('current-rate',rateLabel(b?.prefs?.rate));
        showValue('current-balance',b?yuan(asFen(b.remaining)):'—');
        showValue('current-total',b?yuan(asFen(b.totalRecharge)):'—');
        showValue('new-caption',this.manager.getBossCount()?'点这里选人，或在下方粘贴订单。':this.manager.store.remote?'在线测试，请先添加虚构老板。':'本机体验，请先添加一位虚构老板。');
        this.app.orders.warn();
        this.app.sharing.labelOwner(b?.name);
        this.app.dispatch?.refresh();
    }
    select(name) {
        const boss=this.manager.findBossByName(name);
        if(!boss||boss.prefs?.archived)return;
        const changed=this.manager.currentBoss!==name;
        if(changed)this.app.dispatch?.willSwitch(boss);
        this.manager.selectBoss(name);
        if(changed)$('co-holder').value=boss.coHolder;
        this.app.dispatch?.switched(boss);
        this.refresh();this.app.live.select();
        return true;
    }
    go(name){
        const boss=this.manager.findBossByName(name);
        if(!boss||boss.prefs?.archived)return;
        const change=()=>{
            if(dialogs.at(-1)===$('choice-modal'))closeDialog();
            if(dialogs.at(-1)===$('pick-modal')||dialogs.at(-1)===$('account-modal'))closeDialog();
            if(!this.select(name))return;
            this.app.desk.nav.go('entry',{top:true});
            notify('已选择 '+name+' · '+shortCode(boss.id));
        };
        if(this.manager.currentBoss&&this.manager.currentBoss!==name&&this.app.dispatch.hasDraft()){
            const original=this.manager.currentBoss;
            return confirmSheet('切换到「'+name+'」？',
                '<p>「'+escapeHTML(original)+'」的草稿将暂存在本页，切回时恢复。刷新页面会清掉未提交的单笔草稿。</p>',
                '保留草稿并切换',change);
        }
        change();
    }
    pick(mode='entry'){
        this.picking=mode;
        $('quick-query').value='';
        $('quick-new').hidden=mode==='bills';
        this.drawQuick();
        openDialog('pick-modal','quick-query');
    }
    drawQuick(limit=60){
        this.quickLimit=limit;
        const search=$('quick-query').value;
        const matches=this.matching(search,this.picking==='bills');
        const all=this.picking==='bills'&&!search?'<button data-for="0">全部老板</button>':'';
        $('quick-rows').innerHTML=all+matches.slice(0,limit).map(b=>`<button data-for="${b.id}">
            <span class="avatar">${avatarHTML(b)}</span><span><strong>${escapeHTML(b.name)}</strong>
            <small>${shortCode(b.id)} · ${b.prefs?.archived?'已归档':rateLabel(b.prefs?.rate)}${this.app.dispatch?.hasStored(b.id)?' · 草稿':''}</small></span>
            <b class="money">${yuan(asFen(b.remaining))}</b></button>`).join('')||blank('没有匹配的老板','也可以搜索编号或新增老板');
        $('quick-more').hidden=matches.length<=limit;
    }
    add(){
        $('new-boss-form').reset();
        const candidate=($('pick-modal').open?$('quick-query'):$('boss-search')).value.trim();
        if(candidate.length<=80&&!this.manager.findBossByName(candidate))$('new-boss-name').value=candidate;
        openDialog('new-boss-modal','new-boss-name');
    }
    async create(e){
        e.preventDefault();
        const name=$('new-boss-name').value.trim();
        const rate=rateUnits($('new-boss-rate').value);
        if(!name)return notify('请填写老板姓名',true);
        const result=await this.manager.addBoss(name,$('new-boss-holder').value.trim()||'🈚️',0,$('new-boss-notes').value,{rate});
        if(!result.success)return notify(result.message,true);
        closeDialog();
        $('boss-search').value='';
        this.filter();this.go(result.boss.name);
    }
    displayAvatar(){
        $('edit-avatar').innerHTML=this.avatar?`<img alt="" src="${escapeHTML(this.avatar)}">`:escapeHTML(Array.from(this.editing?.name||'')[0]||'');
        $('clear-avatar').hidden=!this.avatar;
    }
    edit(name){
        const boss=this.manager.findBossByName(name);
        if(!boss)return;
        this.editing=boss;
        this.avatar=boss.prefs?.avatar||'';
        this.displayAvatar();
        $('edit-boss-name').value=boss.name;
        $('edit-boss-coholder').value=boss.coHolder;
        $('edit-boss-tier').value=boss.prefs?.tier||'';
        $('edit-boss-rate').value=boss.prefs?.rate&&boss.prefs.rate!==1000?boss.prefs.rate/100:'';
        $('edit-benefits').value=boss.prefs?.benefits||'';
        $('edit-boss-notes').value=boss.notes;
        openDialog('edit-boss-modal');
    }
    async saveEdit(){
        const b=this.editing;
        if(!b||b!==this.manager.findBossByName(b.name))throw conflict();
        const name=$('edit-boss-name').value.trim();
        if(!name)return notify('老板姓名不能为空',true);
        const prefs=accountPrefs({...b.prefs,rate:rateUnits($('edit-boss-rate').value),tier:$('edit-boss-tier').value,
            benefits:$('edit-benefits').value,avatar:this.avatar});
        const result=await this.manager.updateBoss(b.name,{
            name,coHolder:$('edit-boss-coholder').value.trim(),notes:$('edit-boss-notes').value.trim(),prefs
        });
        if(!result.success)return notify(result.message,true);
        closeDialog();
        if(this.manager.currentBoss===name){
            if($('co-holder').value===b.coHolder)$('co-holder').value=result.boss.coHolder;
            this.app.live.select();
        }
        this.refresh();await this.app.accounts.refresh();notify('已更新资料');
    }
    showHistory(){
        const name=this.manager.currentBoss;
        if(!name)return this.app.desk.nav.go('bills');
        return this.app.accounts.show(name);
    }
}
