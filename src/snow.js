// Approved private archives contain the same five JPEGs, never public assets.
// v1 has only the image array. v2 also carries the verified placement map.
const snowStyles={
    plum:{balance:0,wall:0,head:0,profile:2,summary:4,trim:0},
    mallow:{balance:3,wall:3,head:3,profile:3,summary:1,trim:3},
    mist:{balance:4,wall:4,head:4,profile:4,summary:4,trim:4},
    fringe:{balance:1,wall:1,head:1,profile:1,summary:1,trim:1},
    veil:{balance:2,wall:2,head:2,profile:2,summary:2,trim:2}
};
const isSnow=k=>Object.prototype.hasOwnProperty.call(snowStyles,k);
const charms={
    // Centre in image coordinates and width as a fraction of source width.
    plum:[.751,.766,.202],mallow:[.335,.800,.128],mist:[.22,.49,.164],
    fringe:[.463,.785,.135],veil:[.433,.893,.185]
};
let snowImages=null;
async function snowPack(raw){
    if(typeof raw!=='string'||raw.length>3000000)throw Error('请选完整的雪夜主题包');
    const content=raw.trim();
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
    const check=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
    const v1='0e31d9f17eeb2fd363f98e57df731586ca02fc893ed3a3ac2dfd3627b3805627';
    const v2='ad049c0bc2d3b6e250c2374aa7560abd47a5d1c1612f1b94a3e2d4da9d704996';
    if(check!==v1&&check!==v2)throw Error('未识别到雪夜主题包。请选完整的 CCM01-Snow-v2.json 或旧版原包。');
    const pack=JSON.parse(content);
    const blobs=pack.images.map(source=>{
        const data=Uint8Array.from(atob(source),ch=>ch.charCodeAt(0));
        return new Blob([data],{type:'image/jpeg'});
    });
    return {blobs,styles:pack.themes||snowStyles};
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
    const [x,y,w]=charms[d.page];
    const ratio=1.8;
    root.style.setProperty('--charm-scale',100/w+'%');
    root.style.setProperty('--charm-x',100*(x-w/2)/(1-w)+'%');
    root.style.setProperty('--charm-y',100*(y-w/ratio/2)/(1-w/ratio)+'%');
    for(const [name,index] of Object.entries(spec))root.style.setProperty('--snow-'+name,'url("'+snowImages[index]+'")');
}
function setupSnow(look){
    const note=$('snow-note'),input=$('snow-file');
    let revision=0;
    const use=({blobs,styles},activate)=>{
        Object.assign(snowStyles,styles);
        snowImages??=blobs.map(b=>URL.createObjectURL(b));
        for(const key of Object.keys(snowStyles)){
            themeArt[key]=snowImages[snowStyles[key].head];
            document.querySelectorAll('[data-wear="'+key+'"] img').forEach(img=>img.src=snowImages[snowStyles[key].balance]);
        }
        for(const id of ['page-skins','slip-skins'])$(id).hidden=false;
        note.textContent='5 套原图已装好。页面与小票可分开选，仅存本机。';
        $('install-snow').textContent='重新导入';
        if(look.draft){
            if(activate&&look.draft.page==='plain'&&look.draft.slip==='plain'){
                Object.assign(look.draft,{page:'plum',slip:'plum'});
            }
            look.fieldsFromDraft();
        }else look.apply(look.value);
        if(!look.draft)document.dispatchEvent(new Event('looksaved'));
    };
    $('install-snow').onclick=()=>input.click();
    input.onchange=async()=>{
        const f=input.files?.[0];
        input.value='';
        if(!f)return;
        const id=++revision;
        try{
            if(f.size>3000000)throw Error('请选择完整的雪夜主题包。');
            note.textContent='正在核对五张原图…';
            const raw=await f.text(),pack=await snowPack(raw);
            if(id!==revision)return;
            await localSnow(raw);
            if(id===revision)use(pack,true);
        }catch(e){note.textContent=e.name==='Error'?e.message:'本机未能保存，请检查浏览器存储权限与可用空间。';}
    };
    look.artReady=localSnow().then(async raw=>{
        if(!raw||revision)return;
        const pack=await snowPack(raw);
        if(!revision)use(pack,false);
    }).catch(()=>{note.textContent='没有读到本机主题包。可重新导入。';});
}
async function roundReady(sample){
    if(!document.fonts)return;
    const text=String(sample||'')+'下雪俱乐部消费充值小票本次扣款¥0123456789.−';
    await Promise.all([400,700].map(n=>document.fonts.load(n+' 20px '+slipFont('round'),text).catch(()=>null)));
}

// Clip the source in the ticket header. All data is painted separately.
function snowPaper(c,art,tail,d,skin,end,bottom){
    const key=d.slip;
    c.save();
    paperPath(c,26,21,332,Math.ceil(end-15),d.edge);c.clip();
    const wash=c.createLinearGradient(26,22,358,22);
    wash.addColorStop(0,skin.tint);wash.addColorStop(.79,skin.tint);wash.addColorStop(1,skin.wash);
    c.fillStyle=wash;c.fillRect(26,21,332,149);
    const draw=(img,x,y,w,h,focus)=>{
        const height=w*img.naturalHeight/img.naturalWidth;
        c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
        c.drawImage(img,x,y+(h-height)*focus,w,height);
        c.restore();
    };
    const fade=(x,y,w,h,horizontal,from,to)=>{
        const g=c.createLinearGradient(x,y,horizontal?x+w:x,horizontal?y:y+h);
        g.addColorStop(0,from);g.addColorStop(1,to);c.fillStyle=g;c.fillRect(x,y,w,h);
    };
    if(key==='mist'){
        draw(art,111,21,162,148,.46);
        fade(110,21,29,148,true,skin.tint,skin.tint+'00');
        fade(245,21,29,148,true,skin.tint+'00',skin.tint);
    }else{
        const left=key==='fringe',focus={plum:.48,mallow:.95,fringe:.66,veil:.62}[key];
        const x=left?26:201;
        draw(art,x,21,157,148,focus);
        if(left)fade(143,21,41,148,true,skin.tint+'00',skin.tint);
        else fade(200,21,41,148,true,skin.tint,skin.tint+'00');
    }
    fade(26,147,332,23,false,'#fffdfb00','#fffdfb');
    // Use actual bell, knot or pompom details, never a substitute character.
    const trim=(img,x,y,r)=>{
        const [cx,cy,w]=charms[key],edge=w*img.naturalWidth;
        c.save();c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.clip();
        c.drawImage(img,cx*img.naturalWidth-edge/2,cy*img.naturalHeight-edge/2,edge,edge,x-r,y-r,2*r,2*r);
        c.restore();c.strokeStyle=skin.accent;c.lineWidth=.8;c.stroke();
    };
    const left=key==='fringe'||key==='mallow';
    trim(art,left?65:319,bottom+40,16);
    if(tail){
        const x=left?283:26;
        draw(tail,x,end-79,75,85,.42);
        fade(left?x:x+55,end-79,20,85,true,left?'#fffdfb':'#fffdfb00',left?'#fffdfb00':'#fffdfb');
        fade(x,end-79,75,18,false,'#fffdfb','#fffdfb00');
    }
    if(d.frame){
        c.strokeStyle=skin.accent+'bb';c.lineWidth=.92;
        c.setLineDash(key==='veil'?[8,3,1,3]:key==='fringe'?[4,2]:[1.8,3.9]);
        c.strokeRect(32,31,320,end-35);
    }
    c.restore();
}
