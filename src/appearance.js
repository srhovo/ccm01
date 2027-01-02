const mediaPrefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const skins = {
    plum:{name:'紫夜醒狮',ink:'#362146',main:'#643c84',tint:'#e6dafd',wash:'#fff7fe',accent:'#b492d2',second:'#bea8ed'},
    mallow:{name:'樱糖铃铛',ink:'#472137',main:'#923958',tint:'#fcdeeb',wash:'#fff4f3',accent:'#d593ac',second:'#e0c1eb'},
    mist:{name:'月雾团圆',ink:'#302654',main:'#5841a3',tint:'#e8e1ff',wash:'#fcfaff',accent:'#9989dc',second:'#c3caff'},
    fringe:{name:'绒球绛结',ink:'#48283d',main:'#8a304e',tint:'#ffece0',wash:'#fffbf3',accent:'#bc7e6d',second:'#f7c6cf'},
    veil:{name:'星帘晚安',ink:'#2c2449',main:'#454081',tint:'#e5e9ff',wash:'#fafbff',accent:'#8f8ed2',second:'#adabdc'},
    plain:{name:'素笺',ink:'#422e3a',main:'#934960',tint:'#fce4e7',wash:'#fff5eb',accent:'#f4b88a',second:'#f1dfe8'}
};
const defaults = {
    page:'plain',slip:'plain',face:'round',edge:'wave',ratio:'auto',scale:'100',frame:true,barcode:false,
    mascot:true,letterhead:true,soft:true,match:false,pageBg:false,strength:30,photo:'',color:''
};
const skinKeys = Object.keys(snowStyles);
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
    return next;
}
function adorn(node=document) {
    for(const el of node.querySelectorAll('[data-charm]')) {
        if(!el.firstElementChild)el.innerHTML='<span class="charm" aria-hidden="true"></span>';
    }
}
function accentArt(dest, skin) {
    dest.style.setProperty('--painting',themeArt[skin]?'url("'+themeArt[skin]+'")':'none');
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
        window.addEventListener('storage',e=>{
            if(!['ccm01.'+this.key,null].includes(e.key))return;
            this.value=this.storedLook();
            if(this.draft) {
                this.detached=true;
                this.message('别的页面已更新装扮。请关闭后重新打开装扮。');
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
            group.hidden=!snowImages;
            group.innerHTML=skinKeys.map(s=>`<button type="button" data-wear="${s}" data-skin="${s}">
                <img alt=""><span>${skins[s].name}</span></button>`).join('');
            $(k+'-plain').onclick=()=>{this.draft[k]='plain';this.preview();};
            group.onclick=e=>{
                const s=e.target.closest('[data-wear]')?.dataset.wear;
                if(!snowImages||!isSnow(s))return;
                this.draft[k]=s;
                this.preview();
            };
        }
        bind({
            'paper-example':()=>this.fullExample(),
            'save-look':()=>this.save(), 'custom-bg':()=>$('local-bg').click(),
            'reset-bg':()=>{ Object.assign(this.draft,{photo:'',color:'',pageBg:false}); this.pending++;this.fieldsFromDraft(); }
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
            finally { if(run===this.pending)$('save-look').disabled=this.detached; }
        });
        setupSnow(this);
        on('look-modal','dismiss',()=>{
            this.pending++; this.draft=null; this.apply(this.value); $('look-stage').replaceChildren();
            if(this.saved) document.dispatchEvent(new Event('looksaved'));
        });
    }
    storedLook(){
        return readLook(getSetting(this.key,{}));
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
        root.classList.toggle('no-art',!root.classList.contains('snow-art'));
        const use=!!(config.photo&&config.pageBg);
        root.style.setProperty('--local-photo',use?'url("'+config.photo+'")':'none');
        root.style.setProperty('--mist',use?Math.min(.25,config.strength/310):0);
        root.style.setProperty('--soften',config.soft?'blur(6px)':'none');
        root.style.setProperty('--detail',use&&config.match&&config.color?config.color:'var(--decor)');
        document.querySelector('meta[name="theme-color"]').content=skins[config.page].wash;
        adorn();
    }
    open() {
        this.pending++;
        this.saved=false;this.detached=false;
        this.draft=readLook(this.value);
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
        const d=this.draft;
        this.apply(d);
        for(const [id,key] of [['page-skins','page'],['slip-skins','slip']]){
            $(key+'-plain').setAttribute('aria-pressed',String(d[key]==='plain'));
            for (const b of $(id).children){
                const k=b.dataset.wear;
                b.setAttribute('aria-pressed',String(d[key]===k));
            }
        }
        const stage=$('look-stage');
        stage.innerHTML=`<div class="sample-balance"><small>示例余额</small><b>¥341.60</b><div class="hero-art"></div></div>
        <div class="sample-paper" data-skin="${d.slip}" data-edge="${d.edge}"><strong>消费小票</strong><b>¥158.40</b></div>`;
        const paper=stage.lastElementChild;
        if(d.letterhead&&themeArt[d.slip]) paper.insertAdjacentHTML('afterbegin',`<img alt="" src="${themeArt[d.slip]}">`);
        paper.style.setProperty('--trim', d.match&&d.color?d.color:skins[d.slip].accent);
        paper.style.borderWidth=d.frame?'1px':'0';
        paper.style.fontFamily=slipFont(d.face);
        paper.style.fontSize=(d.scale*.008)+'rem';
        stage.style.backgroundImage=d.photo?'linear-gradient(#ffffff'+(255-Math.round(d.strength*2.55)).toString(16)+', #ffffffd9),url("'+d.photo+'")':'';
        $('save-look').disabled=this.detached;
        this.message(this.detached?'别的页面已更新装扮。请关闭后重新打开装扮。':'');
    }
    save() {
        if(this.detached||!this.draft)return;
        const value=readLook(this.draft);
        // Only update appearance fields. Leave previous entitlements and personal extensions alone.
        if(!saveSetting(this.key,{...getSetting(this.key,{}),...value})) return this.message('本机无法保存。可移除底图或释放存储空间后重试。');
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
