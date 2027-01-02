const mediaPrefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const skins = {
    plum:{name:'紫夜醒狮',ink:'#362146',main:'#643c84',tint:'#e6dafd',wash:'#fff7fe',accent:'#b492d2',second:'#bea8ed'},
    mallow:{name:'樱糖铃铛',ink:'#472137',main:'#923958',tint:'#fcdeeb',wash:'#fff4f3',accent:'#d593ac',second:'#e0c1eb'},
    peach:{name:'蜜桃来信',ink:'#422e3a', main:'#934960', tint:'#fce4e7',wash:'#fff5eb',accent:'#f4b88a',second:'#cde9dd'},
    bell: {name:'紫绒铃音',ink:'#3b214b', main:'#733e8e', tint:'#efdef9',wash:'#fff2fb',accent:'#d9a4ea',second:'#f7c8d8'},
    sky:  {name:'云端邮局',ink:'#183b56', main:'#245e91', tint:'#dcedff',wash:'#f2fcff',accent:'#87c4f4',second:'#fbe6bf'}
};
const defaults = {
    page:'peach',slip:'peach',face:'round',edge:'wave',ratio:'auto',scale:'100',frame:true,barcode:false,
    mascot:true,letterhead:true,soft:true,match:false,pageBg:false,strength:30,photo:'',color:'',
    trial:['peach','bell','sky'], returned:[]
};
const skinKeys = ['peach','bell','sky','plum','mallow'];
themeArt.plum=themeArt.bell;themeArt.mallow=themeArt.peach;
function getSetting(key,fallback) {
    try { return JSON.parse(localStorage.getItem('ccm01.'+key)) ?? fallback; } catch { return fallback; }
}
function saveSetting(key,value) {
    try { localStorage.setItem('ccm01.'+key,JSON.stringify(value)); return true; } catch { return false; }
}
function validPhoto(x) {
    return typeof x === 'string' && x.length < 1800000 && /^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/]+=*$/i.test(x);
}
function readLook(value) {
    const next = { ...defaults };
    for (const key of Object.keys(next)) {
        const v = value?.[key];
        if (typeof next[key] === 'boolean' && typeof v === 'boolean') next[key]=v;
    }
    for (const [key, choices] of Object.entries({page:skinKeys,slip:skinKeys,face:['round','system','serif'],edge:['wave','tooth','round'],
        ratio:['auto','1:1','3:4','9:16'],scale:['100','115','130']})) if (choices.includes(value?.[key])) next[key]=value[key];
    if (validPhoto(value?.photo)) next.photo=value.photo;
    if (/^#[0-9a-f]{6}$/i.test(value?.color)) next.color=value.color;
    if (Number.isInteger(value?.strength)) next.strength=Math.max(5,Math.min(value.strength,80));
    next.trial=skinKeys.filter(k=>isSnow(k)||k==='peach'||!Array.isArray(value?.trial)||value.trial.includes(k));
    next.returned=skinKeys.filter(k=>!next.trial.includes(k)&&value?.returned?.includes?.(k));
    for (const field of ['page','slip']) if(!next.trial.includes(next[field])) next[field]='peach';
    return next;
}
function motif(kind) {
    if(isSnow(kind))kind='bell';
    const body={
        peach:'<path d="M18 13C8 8 2 15 6 23q3 7 12 9 10-2 12-9c4-8-1-16-12-10Z" fill="#ffcdc1"/><path d="M18 13Q14 7 5 7q3 8 13 6Q20 4 30 4q-2 9-12 9" fill="#a2d5b9"/><path d="M19 15q-5 5-2 10" stroke="#dc7d84"/><path d="M10 17q-2 2-1 4" stroke="#fff" stroke-width="3"/>',
        bell:'<path d="M15 13c-8-12-17 6-4 5M21 13c8-12 17 6 4 5M14 9c-3-9 11-9 8 0M12 17l6 6 6-6-6-8zM8 18l10-11 10 11-10 9z" stroke="#b75784" stroke-width="2.8"/><path d="M12 21l-3 7m15-8 3 7" stroke="#b75784"/><circle cx="9" cy="29" r="4" fill="#ffd68c"/><circle cx="27" cy="28" r="4" fill="#ffd68c"/><path d="M9 30v3m18-4v3"/>',
        sky:'<path d="M9 25a7 7 0 0 1-1-14q5-11 14-4 8-2 8 6a6 6 0 0 1-2 12z" fill="#e8f8ff" stroke="#618bb4"/><path d="M7 19l15-7-5 14-3-6z" fill="#a6dcff" stroke="#5182b3"/><path d="M14 20l8-8m-4 16q1 4 5 2" stroke="#5182b3"/>'
    }[kind];
    return `<svg class="charm" viewBox="0 0 36 36" fill="none" stroke="#9c6041" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
}
function adorn(node=document) {
    const id=document.documentElement.dataset.skin;
    for(const el of node.querySelectorAll('[data-charm]')) {
        if(el.dataset.charm===id)continue;
        el.dataset.charm=id;
        el.innerHTML=motif(id);
    }
}
function accentArt(dest, skin) {
    dest.style.setProperty('--painting','url("'+themeArt[skin]+'")');
    dest.dataset.skin=skin;
}
// No moving labels or hit targets. Only the glass underneath them animates.
class Glass {
    constructor(el, items, selected, change) {
        this.el=el;
        this.items=items;
        this.el.classList.add('glass');
        this.el.style.setProperty('--n',items.length);
        this.el.innerHTML='<i class="lens" aria-hidden="true"></i>'+items.map(([value,label])=>
            `<label><input type="radio" name="${el.id}-choice" value="${value}"><span>${label}</span></label>`).join('');
        el.onchange=e=>{
            if(!e.target.checked) return;
            const previous=this.value;
            this.select(e.target.value,true);
            if (change(this.value,previous)===false) this.select(previous);
        };
        this.select(selected);
    }
    select(value,animate=false) {
        const index=this.items.findIndex(([id])=>id===value);
        if(index<0) return;
        const lens=this.el.firstElementChild;
        const input=this.el.querySelectorAll('input')[index];
        input.checked=true;
        this.value=value;
        this.el.style.setProperty('--step',index);
        this.spring?.cancel();
        if(animate&&!mediaPrefersStill.matches) this.spring=lens.animate?.([
            {scale:'1 1'}, {scale:'1.07 .95',offset:.35}, {scale:'.98 1.015',offset:.8}, {scale:'1 1'}
        ],{duration:255,easing:'ease-out'});
    }
}
mediaPrefersStill.addEventListener('change',()=>{
    if(mediaPrefersStill.matches) document.querySelectorAll('.lens').forEach(node=>node.getAnimations?.().forEach(a=>a.cancel()));
});
function decodeAsset(url) {
    return new Promise((resolve,reject)=>{
        const img=new Image();
        img.onload=()=>resolve(img);
        img.onerror=()=>reject(new Error('图片无法打开，请换一张试试'));
        img.src=url;
    });
}
async function localPicture(file,avatar=false) {
    if(!file || !/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size>25*1024*1024)
        throw new Error('请选择不超过 25 MB 的 JPG、PNG 或 WebP 图片');
    const url=URL.createObjectURL(file);
    try{
        const img=await decodeAsset(url);
        const w=img.naturalWidth,h=img.naturalHeight;
        const edge=avatar?160:1180;
        const ratio=Math.min(1,edge/(avatar?Math.min(w,h):Math.max(w,h)));
        const cv=document.createElement('canvas');
        cv.width=avatar?edge:Math.max(1,Math.round(w*ratio));
        cv.height=avatar?edge:Math.max(1,Math.round(h*ratio));
        const ctx=cv.getContext('2d');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
        const zoom=Math.max(cv.width/w,cv.height/h);
        ctx.drawImage(img,(cv.width-w*zoom)/2,(cv.height-h*zoom)/2,w*zoom,h*zoom);
        const photo=cv.toDataURL('image/jpeg',.78);
        if(!validPhoto(photo)) throw new Error('图片处理失败，请选择更小的图片');
        // Average hue is used on trim only. Text and controls retain their tested colours.
        const tiny=document.createElement('canvas'); tiny.width=tiny.height=1;
        const t=tiny.getContext('2d'); t.drawImage(cv,0,0,1,1);
        const color='#'+Array.from(t.getImageData(0,0,1,1).data.slice(0,3),c=>c.toString(16).padStart(2,'0')).join('');
        return {photo,color};
    } finally {URL.revokeObjectURL(url);}
}
class Appearance {
    constructor(role) {
        this.key=role+'.look';
        this.value=this.storedLook();
        // The sandbox shares theme identifiers only, never an image, club or account.
        window.addEventListener('storage',e=>{
            if(!['ccm01.theme-demo','ccm01.'+this.key,null].includes(e.key))return;
            this.value=this.storedLook();
            if(this.draft) {
                this.detached=true;
                this.message('别的页面已更新体验设置。请关闭后重新打开装扮。');
                $('save-look').disabled=true;
            } else {
                this.apply(this.value);document.dispatchEvent(new Event('looksaved'));
            }
        });
        this.apply(this.value);
        this.pending=0;
        this.fields=[...$('look-modal').querySelectorAll('[data-look]')];
        for (const el of this.fields) el.oninput=()=>{
            this.draft[el.dataset.look]=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value):el.value;
            if(el.type==='range') el.nextElementSibling.textContent=el.value+'%';
            this.preview();
        };
        for (const [id,k] of [['page-skins','page'],['slip-skins','slip']]){
            const group=$(id);
            group.innerHTML=skinKeys.map(s=>`<button type="button" data-wear="${s}" data-skin="${s}">
                <img alt="" src="${themeArt[s]}"><span>${skins[s].name}</span><small></small></button>`).join('');
            group.onclick=e=>{
                const s=e.target.closest('[data-wear]')?.dataset.wear;
                if(!s) return;
                this.draft[k]=this.offer=s;
                this.preview();
            };
        }
        bind({
            'paper-example':()=>this.fullExample(),
            'save-look':()=>this.save(), 'custom-bg':()=>$('local-bg').click(),
            'reset-bg':()=>{ Object.assign(this.draft,{photo:'',color:'',pageBg:false}); this.pending++;this.fieldsFromDraft(); },
            'theme-claim':()=>this.claim(),
            'theme-restore':()=>{
                const restored=this.draft.returned;
                if(!restored.length) return this.message('本机没有待恢复的体验主题');
                this.draft.trial=[...new Set([...this.draft.trial,...restored])]; this.draft.returned=[];
                this.preview();this.message('已找回本机体验主题，应用后生效');
            }
        });
        on('sample-modal','dismiss',()=>{this.ticketRun=null;$('sample-ticket').replaceChildren();});
        on('local-bg','change',async e=>{
            const file=e.target.files[0]; e.target.value='';
            if (!file) return;
            const run=++this.pending;
            $('save-look').disabled=true;
            try {
                const data=await localPicture(file);
                if(run===this.pending){ Object.assign(this.draft,data);this.fieldsFromDraft(); }
            } catch(err){ if(run===this.pending) this.message(err.message); }
            finally { if(run===this.pending)$('save-look').disabled=this.detached||![this.draft.page,this.draft.slip].every(k=>this.draft.trial.includes(k)); }
        });
        setupSnow(this);
        on('look-modal','dismiss',()=>{
            this.pending++; this.draft=null; this.apply(this.value); $('look-stage').replaceChildren();
            if(this.saved) document.dispatchEvent(new Event('looksaved'));
        });
    }
    storedLook(){
        const own=getSetting(this.key,{}),demo=getSetting('theme-demo',null);
        return readLook({...own,...(Array.isArray(demo?.trial)?{trial:demo.trial,returned:demo.returned}:{})});
    }
    async fullExample() {
        const run=this.ticketRun={};
        const placeholder=$('sample-ticket');
        placeholder.textContent='正在排版…';
        openDialog('sample-modal');
        const sample={name:'小栗',club:'下雪俱乐部',title:'陪玩 · 2 小时',ref:'DEMO-1012',
            day:localDay(),time:'09:40',kind:'sale',delta:-15840,after:34160,originalPrice:18000,
            discountText:'8.8 折',demo:true,issuerMessage:'谢谢你来玩，下次见！'};
        try {
            const canvas=await paintSouvenir(paperModel(sample),{...this.draft});
            if(run===this.ticketRun)placeholder.replaceChildren(canvas);
        }catch(error){
            if(run===this.ticketRun)placeholder.textContent=error.message;
        }
    }
    apply(config) {
        const root=document.documentElement;
        accentArt(root,config.page);
        applySnow(root,config);
        root.classList.toggle('no-art',!config.mascot);
        const use=!!(config.photo&&config.pageBg);
        root.style.setProperty('--local-photo',use?'url("'+config.photo+'")':'none');
        root.style.setProperty('--mist',use?Math.min(.25,config.strength/310):0);
        root.style.setProperty('--soften',config.soft?'blur(6px)':'none');
        root.style.setProperty('--detail',use&&config.match&&config.color?config.color:'var(--decor)');
        document.querySelector('meta[name="theme-color"]').content=skins[config.page].wash;
        adorn();
    }
    open(area='page') {
        this.pending++;
        this.saved=false;this.detached=false;
        this.draft=readLook(this.value);
        this.offer=this.draft[area];
        for (const d of $('look-modal').querySelectorAll('details')) d.open=false;
        this.fieldsFromDraft();
        openDialog('look-modal');
    }
    fieldsFromDraft(){
        for(const el of this.fields) {
            const v=this.draft[el.dataset.look];
            if(el.type==='checkbox') el.checked=v;
            else el.value=v;
            if(el.type==='range') el.nextElementSibling.textContent=v+'%';
        }
        $('bg-options').hidden=!this.draft.photo;
        $('reset-bg').hidden=!this.draft.photo;
        this.preview();
    }
    message(msg){
        $('look-message').hidden=!msg;
        $('look-message').textContent=msg||'';
    }
    preview() {
        const d=this.draft, own=k=>d.trial.includes(k);
        this.apply(d);
        for(const [id,key] of [['page-skins','page'],['slip-skins','slip']]){
            for (const b of $(id).children){
                const k=b.dataset.wear;
                b.setAttribute('aria-pressed',String(d[key]===k));
                b.querySelector('small').textContent=isSnow(k)?(snowImages?'原图':'水彩'):k==='peach'?'默认免费':own(k)?'可用':'试穿';
            }
        }
        const stage=$('look-stage');
        stage.innerHTML=`<div class="sample-balance"><small>示例余额</small><b>¥341.60</b><div class="hero-art"></div></div>
        <div class="sample-paper" data-skin="${d.slip}" data-edge="${d.edge}"><strong>消费小票</strong><b>¥158.40</b></div>`;
        const paper=stage.lastElementChild;
        if(d.letterhead) paper.insertAdjacentHTML('afterbegin',`<img alt="" src="${themeArt[d.slip]}">`);
        paper.style.setProperty('--trim', d.match&&d.color?d.color:skins[d.slip].accent);
        paper.style.borderWidth=d.frame?'1px':'0';
        paper.style.fontFamily=slipFont(d.face);
        paper.style.fontSize=(d.scale*.008)+'rem';
        stage.style.backgroundImage=d.photo?'linear-gradient(#ffffff'+(255-Math.round(d.strength*2.55)).toString(16)+', #ffffffd9),url("'+d.photo+'")':'';
        const locked=![d.page,d.slip].every(own);
        $('save-look').disabled=locked||this.detached;
        if(this.detached)return this.message('别的页面已更新体验设置。请关闭后重新打开装扮。');
        this.message(locked?'当前主题为试穿状态，请在「主题体验」中免费领取。':'');
        if(locked) $('look-modal').querySelector('details:last-of-type').open=true;
        const trial=this.offer==='peach'||isSnow(this.offer)? 'bell':this.offer;
        this.target=trial;
        $('theme-status').textContent=skins[trial].name+(own(trial)?' · 已拥有本机体验':' · 可以试穿');
        $('theme-claim').textContent=own(trial)?'模拟退回':'免费体验';
    }
    claim() {
        const s=this.target, d=this.draft;
        if(d.trial.includes(s)){
            d.trial=d.trial.filter(k=>k!==s);d.returned.push(s);
            for(const k of ['page','slip']) if(d[k]===s) d[k]='peach';
            this.preview();this.message('已切回免费款，应用后生效。之前保存的图片保持原样。');
        } else {
            d.trial.push(s);d.returned=d.returned.filter(k=>k!==s);
            this.preview();this.message('已领取体验，应用后生效');
        }
    }
    save() {
        if(this.detached||!this.draft || ![this.draft.page,this.draft.slip].every(k=>this.draft.trial.includes(k)))return;
        const value=readLook(this.draft);
        if(!saveSetting(this.key,value)) return this.message('本机无法保存。可以移除底图或释放存储空间后重试。');
        const {trial,returned}=value;
        if(!saveSetting('theme-demo',{trial,returned})){
            saveSetting(this.key,this.value);
            return this.message('未能同步本机体验资格，请清理存储空间后重试。');
        }
        this.value=value; this.saved=true;
        closeDialog();notify('已保存搭配');
    }
}
function slipFont(value) {
    return value==='round'?'"CCM Round","CCM Names","PingFang SC",sans-serif':value==='serif'?'"Songti SC","Noto Serif CJK SC",serif':'system-ui,sans-serif';
}
// One navigator per document. Panels stay mounted so a trip to Settings
// never replaces a pending order, list position or an unsaved design.
class BottomBar {
    constructor(first,onChange) {
        this.nav=$('bottom-bar');
        this.scroll=new Map();
        this.changed=onChange;
        this.nav.onclick=e=>{
            const key=e.target.closest('[data-go]')?.dataset.go;
            if(key) this.go(key);
        };
        const adjust=()=>document.documentElement.style.setProperty('--nav-height',this.nav.offsetHeight+'px');
        if(window.ResizeObserver) new ResizeObserver(adjust).observe(this.nav);
        this.go(first);adjust();
    }
    go(next,{top=false}={}) {
        const button=this.nav.querySelector('[data-go="'+next+'"]');
        if(!button) return;
        if(this.current) this.scroll.set(this.current,window.scrollY);
        for(const b of this.nav.querySelectorAll('button')) {
            if(b===button) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
        }
        const changed=this.current!==next;
        this.current=next;
        document.body.dataset.view=next;
        for(const panel of document.querySelectorAll('[data-pane]')){
            const visible=panel.dataset.pane===next;
            panel.hidden=!visible;
            if(visible&&changed&&!mediaPrefersStill.matches) {
                this.tween?.cancel();
                this.tween=panel.animate?.([{opacity:.75,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:140,easing:'ease-out'});
            }
        }
        this.changed?.(next,button.textContent.trim(),changed);
        window.scrollTo(0,top||!changed?0:this.scroll.get(next)||0);
    }
}
function confirmSheet(title,html,label,action,{danger=false,focus='choice-no'}={}) {
    if($('choice-modal').open) return;
    showValue('choice-caption',title);
    $('choice-detail').innerHTML=html;
    $('choice-error').hidden=true;
    const yes=$('chosen');
    yes.className=danger?'destructive':'primary';
    yes.disabled=false;yes.textContent=label;
    const submit=yes.onclick=handled(async()=>{
        if(yes.disabled)return;
        yes.disabled=true;
        try {
            const keep=await action();
            if (keep!==false && dialogs.at(-1)===$('choice-modal')) closeDialog();
        } catch(err) {
            if(!$('choice-modal').open||yes.onclick!==submit)return reportFailure(err);
            $('choice-error').textContent=err.message||'操作未完成，请核对后重试';
            $('choice-error').hidden=false;
        } finally {if(yes.onclick===submit)yes.disabled=false;}
    });
    $('choice-modal').addEventListener('dismiss',()=>{ yes.onclick=null; $('choice-detail').replaceChildren(); },{once:true});
    openDialog('choice-modal',focus);
}
