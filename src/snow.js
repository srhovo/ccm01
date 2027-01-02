// The two original-image editions are installed locally. No image, URL, or
// activation token is sent to the club, the ledger, or a public asset host.
const isSnow=k=>k==='plum'||k==='mallow';
const snowStyles={
    plum:{balance:0,wall:4,head:4,foot:1,profile:2},
    mallow:{balance:3,wall:3,head:3,foot:2,profile:1}
};
let snowImages=null;
async function snowPack(raw){
    if(typeof raw!=='string'||raw.length>3000000)throw Error('请选原始的 CCM01-Snow.json 文件');
    const content=raw.trim();
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
    const check=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
    if(check!=='0e31d9f17eeb2fd363f98e57df731586ca02fc893ed3a3ac2dfd3627b3805627')throw Error('未识别到雪夜主题包。请选完整的 CCM01-Snow.json，账本和装扮均未更改。');
    return JSON.parse(content).images.map(source=>{
        const data=Uint8Array.from(atob(source),ch=>ch.charCodeAt(0));
        return new Blob([data],{type:'image/jpeg'});
    });
}
function localSnow(raw){
    return new Promise((resolve,reject)=>{
        const db=indexedDB.open('srhovo.ccm01.wallpaper',1);
        db.onerror=()=>reject(db.error);
        db.onupgradeneeded=()=>db.result.createObjectStore('art');
        db.onsuccess=()=>{
            const tx=db.result.transaction('art',raw?'readwrite':'readonly');
            const box=tx.objectStore('art'),q=raw?box.put(raw,'snow'):box.get('snow');
            tx.oncomplete=()=>{db.result.close();resolve(q.result);};
            tx.onabort=()=>{db.result.close();reject(tx.error);};
        };
    });
}
function applySnow(root,d){
    const spec=snowStyles[d.page];
    const show=Boolean(snowImages&&spec&&d.mascot);
    root.classList.toggle('snow-art',show);
    root.classList.toggle('snow-wall',show&&!(d.photo&&d.pageBg));
    if(!show)return;
    for(const [name,index] of Object.entries(spec))root.style.setProperty('--snow-'+name,'url("'+snowImages[index]+'")');
}
function setupSnow(look){
    const note=$('snow-note'),input=$('snow-file');
    let revision=0;
    const use=(blobs,activate)=>{
        const old=snowImages;
        snowImages=blobs.map(b=>URL.createObjectURL(b));
        for(const key of Object.keys(snowStyles)){
            themeArt[key]=snowImages[snowStyles[key].head];
            document.querySelectorAll('[data-wear="'+key+'"] img').forEach(img=>img.src=themeArt[key]);
        }
        note.textContent='两套原图已装好。页面与小票可分开选。';
        $('install-snow').textContent='重新导入';
        if(look.draft){
            if(activate){
                const k=isSnow(look.offer)?look.offer:'plum';
                Object.assign(look.draft,{page:k,slip:k,mascot:true,letterhead:true,photo:'',color:'',pageBg:false,face:'round'});
                look.offer=k;
            }
            look.fieldsFromDraft();
        }else look.apply(look.value);
        if(old)old.forEach(u=>URL.revokeObjectURL(u));
        if(!look.draft)document.dispatchEvent(new Event('looksaved'));
    };
    $('install-snow').onclick=()=>input.click();
    input.onchange=async()=>{
        const f=input.files?.[0];
        input.value='';
        if(!f)return;
        const id=++revision;
        try{
            if(f.size>3000000)throw Error('请选择 CCM01-Snow.json 主题包。');
            note.textContent='正在核对五张原图…';
            const raw=await f.text(),blobs=await snowPack(raw);
            if(id!==revision)return;
            await localSnow(raw);
            if(id===revision)use(blobs,true);
        }catch(e){note.textContent=e.name==='Error'?e.message:'本机未能保存，请检查浏览器存储权限与可用空间。';}
    };
    look.artReady=localSnow().then(async raw=>{
        if(!raw||revision)return;
        const blobs=await snowPack(raw);
        if(!revision)use(blobs,false);
    }).catch(()=>{note.textContent='没有读到本机主题包。可重新导入。';});
}
async function roundReady(sample){
    if(!document.fonts)return;
    const text=String(sample||'')+'下雪俱乐部消费充值小票本次扣款¥0123456789.−';
    await Promise.all([400,700].map(n=>document.fonts.load(n+' 20px '+slipFont('round'),text).catch(()=>null)));
}

// Draw at the source aspect ratio. Place the face inside its own quiet area.
function snowPaper(c,art,tail,d,skin,end,bottom){
    const pink=d.slip==='mallow';
    c.save();
    paperPath(c,26,21,332,Math.ceil(end-15),d.edge);c.clip();
    c.fillStyle=skin.tint;c.fillRect(27,22,330,146);
    const draw=(img,x,y,w,h,focus,flip=false)=>{
        const height=w*img.naturalHeight/img.naturalWidth;
        c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
        if(flip){c.translate(x*2+w,0);c.scale(-1,1);}
        c.drawImage(img,x,y+(h-height)*focus,w,height);
        c.restore();
    };
    if(pink){
        draw(art,204,22,154,146,.91);
        const wash=c.createLinearGradient(204,0,257,0);
        wash.addColorStop(0,skin.tint);wash.addColorStop(1,skin.tint+'00');
        c.fillStyle=wash;c.fillRect(204,22,54,146);
        if(tail)draw(tail,26,22,127,146,.62,true);
        const fade=c.createLinearGradient(26,0,153,0);
        fade.addColorStop(0,'#ffeaf500');fade.addColorStop(.74,'#ffeaf512');fade.addColorStop(1,skin.tint);
        c.fillStyle=fade;c.fillRect(26,22,127,146);
        const washTop=c.createLinearGradient(0,22,0,51);
        washTop.addColorStop(0,skin.tint+'88');washTop.addColorStop(1,skin.tint+'00');
        c.fillStyle=washTop;c.fillRect(27,22,330,30);
    }else{
        draw(art,100,22,184,145,.413);
        const fade=c.createLinearGradient(99,0,285,0);
        fade.addColorStop(0,skin.tint);fade.addColorStop(.18,skin.tint+'00');
        fade.addColorStop(.82,skin.tint+'00');fade.addColorStop(1,skin.tint);
        c.fillStyle=fade;c.fillRect(99,22,186,145);
    }
    const fade=c.createLinearGradient(0,146,0,166);
    fade.addColorStop(0,'#fffdfb00');fade.addColorStop(1,'#fffdfb');
    c.fillStyle=fade;c.fillRect(26,146,332,26);
    if(pink){
        c.save();c.strokeStyle='#a14770';c.fillStyle='#ffe6ae';c.lineWidth=1.6;
        for(const [x,y] of [[163,79],[179,91]]){
            c.beginPath();c.moveTo(x,29);c.lineTo(x,y);c.stroke();
            c.beginPath();c.arc(x,y,6.5,0,Math.PI*2);c.fill();c.stroke();
            c.beginPath();c.moveTo(x-4,y);c.lineTo(x+4,y);c.moveTo(x,y);c.lineTo(x,y+5);c.stroke();
        }
        c.restore();
    }
    if(tail){
        const x=pink?294:26;
        draw(tail,x,end-78,64,84,.6);
        const mask=c.createLinearGradient(x,0,x+64,0);
        mask.addColorStop(pink?0:1,'#fffdfb');mask.addColorStop(pink?1:0,'#fffdfb11');
        c.fillStyle=mask;c.fillRect(x,end-78,64,84);
        const top=c.createLinearGradient(0,end-78,0,end-55);
        top.addColorStop(0,'#fffdfb');top.addColorStop(1,'#fffdfb00');
        c.fillStyle=top;c.fillRect(x,end-78,64,24);
    }
    if(d.frame){
        c.strokeStyle=skin.accent+'b8';c.lineWidth=.9;c.setLineDash([2,4]);
        c.strokeRect(32,31,320,end-35);
    }
    c.restore();
}
