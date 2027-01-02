function paperModel(item,masked=false) {
    const lines=[];
    const list=(key,val,weight=false)=>lines.push([key,String(val),weight]);
    const event=item.source||item;
    if(item.rows) {
        const sums=totalsOf(item.rows);
        const net=item.rows.reduce((total,e)=>total+BigInt(e.delta||0),0n);
        const {from,to}=item.period;
        const date=from&&from===to?from:from||to?(from||'最早')+' 至 '+(to||localDay()):'全部日期';
        if(!masked)list('会员',item.name);
        list('统计期间',date);
        list('消费净额',yuan(sums.expense===null?null:-sums.expense));
        list('充值净额',yuan(sums.income));
        if(sums.other!==0)list('其他变动',yuan(sums.other,true));
        for (const row of item.rows) {
            const tag=((from&&from===to?'':row.day||'日期不详')+' '+(row.time||'')).trim()||'当日';
            list(tag,(masked?eventKind[row.kind][0]:itemTitle(row))+'  '+yuan(row.delta,true));
        }
        return {title:'汇总小票',club:item.club,lines,unit:'期间净变动 · '+item.rows.length+' 笔',amount:yuan(Number(net),true),
            foot:item.issuerMessage||'谢谢你的支持，期待下次见',demo:item.demo,summary:true};
    }
    const date=[event.day||event.rawTime,event.time].filter(Boolean).join('  ');
    if(!masked)list('会员',event.name);
    const parts=event.parts;
    if(!masked&&parts?.length&&parts.reduce((sum,row)=>sum+row.amount,0)===-event.delta) {
        for(const [i,row] of parts.entries()){
            list((row.gift?'礼物':'项目')+(parts.length>1?' '+(i+1):''),row.label+'  '+yuan(row.amount));
        }
    }else if(!masked&&['sale','gift'].includes(event.kind)&&event.title) list('项目',event.title);
    if(event.kind==='gift')list('计费方式','礼物不打折');
    else if(event.originalPrice!=null&&event.kind==='sale'){
        list('原价',yuan(event.originalPrice));
        if(event.originalPrice>Math.abs(event.delta))list((event.discountText||'折扣')+'优惠','−'+yuan(event.originalPrice+event.delta));
    }else if(event.discountText)list('折扣',event.discountText);
    else if(event.byOrder)list('计费方式','按订单总价');
    const debit=event.delta<0;
    const changed=event.updates?.length;
    if(changed)list(debit?'原单扣款':'原单充值',yuan(event.delta,true),true);
    if(!masked&&event.after!=null)list(debit?'扣后余额':'当时余额',yuan(event.after));
    for(const r of event.updates||[]){
        list((r.kind==='refund'?'退回卡内':'撤销充值')+'  '+r.day+' '+r.time,yuan(r.delta,true),true);
        if(!masked&&r.after!=null) list('变动后余额',yuan(r.after));
        if(!masked&&r.reason)list('变动原因',r.reason);
        if(!masked&&r.ref)list('关联单号',r.ref);
    }
    if(!masked&&event.original&&!event.source)list('原单号',event.original);
    if(!masked&&event.reason)list('说明',event.reason);
    if(!masked&&event.ref)list('单号',event.ref);
    const net=event.delta==null?null:event.delta+(event.updates||[]).reduce((n,e)=>n+e.delta,0);
    const names={sale:'消费小票',gift:'礼物小票',deposit:'充值小票',adjust:'余额调整',cancel:'充值撤销',refund:'退款小票',info:'资料变更'};
    let unit=({sale:'本次扣款',gift:'本次扣款',deposit:'本次充值',adjust:'本次变动',cancel:'本次撤销',refund:'本次退回',info:'资料变更'})[event.kind]||'本次变动';
    if(changed)unit=event.kind==='deposit'?'实际充值':'实际消费';
    const amount=event.kind==='info'?'':(debit&&['sale','gift'].includes(event.kind)&&net!=null?yuan(-net):yuan(net,event.kind!=='deposit'));
    return {title:names[event.kind]||'交易明细',club:event.club,amount,lines,unit,state:event.status,
        stamp:date||'',ref:masked?null:event.ref,foot:event.issuerMessage||'谢谢你的支持，期待下次见',demo:event.demo};
}
function slipText(m) {
    return [m.club,m.title+(m.demo?' · 示例':''),m.state,m.unit+'  '+m.amount,...m.lines.map(([key,val])=>key+'　'+val),m.foot,m.stamp].filter(Boolean).join('\n');
}
// Code 39 for visible receipt identifiers only. An invitation, device ID or
// authorisation token is never used as a barcode or encoded in the exported file.
function receiptCode(id) {
    if(!/^[0-9A-Z./ +$%-]{1,28}$/.test(id||''))return null;
    const chars='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
    const pattern=[0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
        0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,
        0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
        0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,0x184,0x0c4,0x0a8,0x0a2,0x08a,0x02a,0x094];
    return Array.from('*'+id+'*').flatMap(c=>[...Array.from({length:9},(_,i)=>
        (pattern[chars.indexOf(c)]&(1<<(8-i))?3:1)*(i%2?-1:1)),-1]);
}
function wordLines(ctx,value,width) {
    const result=[];
    for(const p of String(value).split('\n')){
        if(!p){result.push('');continue;}
        if(ctx.measureText(p).width<=width){result.push(p);continue;}
        let line='';
        for(const ch of p){
            if(line&&ctx.measureText(line+ch).width>width){result.push(line);line='';}
            line+=ch;
        }
        result.push(line);
    }
    return result;
}
function paperPath(ctx,x,y,w,h,edge) {
    const r=16;
    ctx.beginPath();
    if(edge==='round') {
        ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
        ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();return;
    }
    const cells=20,step=w/cells;
    ctx.moveTo(x,y);
    for(let i=0;i<cells;i++){
        const left=x+i*step;
        if(edge==='wave')ctx.quadraticCurveTo(left+step/2,y+10,left+step,y);
        else {ctx.lineTo(left+step/2,y+6);ctx.lineTo(left+step,y);}
    }
    ctx.lineTo(x+w,y+h);
    for(let i=cells;i>0;i--){
        const right=x+i*step;
        if(edge==='wave')ctx.quadraticCurveTo(right-step/2,y+h-10,right-step,y+h);
        else {ctx.lineTo(right-step/2,y+h-6);ctx.lineTo(right-step,y+h);}
    }
    ctx.closePath();
}
async function paintSouvenir(model,d) {
    if(slipText(model).length>35000)throw new Error('明细很长，可以复制完整文字，或按较短日期分别保存');
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
    if(!ctx)throw new Error('当前设备无法绘图，可以复制文字');
    const skin=skins[d.slip],titleFace=slipFont(d.face),f=Number(d.scale)/100;
    const sans=titleFace,digits=slipFont('round');
    const spec=d.letterhead&&snowImages&&snowStyles[d.slip];
    const [art,bg,tail]=await Promise.all([
        d.letterhead?decodeAsset(themeArt[d.slip]).catch(()=>null):null,
        d.photo?decodeAsset(d.photo).catch(()=>null):null,
        spec?decodeAsset(snowImages[spec.foot]).catch(()=>null):null,
        roundReady(slipText(model))
    ]);
    const draw=[],width=384,x1=43,x2=341;
    const paint=(v,x,y,size,color=skin.ink,bold=500,align='left',font=sans)=>draw.push(c=>{
        c.textAlign=align;c.fillStyle=color;c.font=bold+' '+size+'px '+font;c.fillText(v,x,y);
    });
    const center=(v,y,size,bold=600,color=skin.ink,face=titleFace,max=290)=>{
        ctx.font=bold+' '+size+'px '+face;
        const lines=wordLines(ctx,v,max);
        for (const line of lines){paint(line,192,y,size,color,bold,'center',face);y+=size*1.4;}
        return y;
    };
    const dashed=y=>draw.push(c=>{
        c.save();c.strokeStyle=skin.accent;c.setLineDash([3,5]);c.beginPath();c.moveTo(x1,y);c.lineTo(x2,y);c.stroke();c.restore();
        for(const x of [27,357]){c.fillStyle=skin.tint;c.beginPath();c.arc(x,y,6.2,0,Math.PI*2);c.fill();}
    });
    const snow=Boolean(spec&&art);
    let y=snow?182:art?146:62;
    y=center(model.club||'俱乐部',y+4,19*f);
    y=center(model.title+(model.demo?' · 示例':''),y-2,13*f,550,skin.main,sans);
    if(model.state)y=center(model.state,y,13*f,600,skin.main,sans);
    dashed(y-1);
    y=center(model.unit,y+25*f,13*f,500,skin.main,sans);
    if(model.amount){
        let size=34*f;ctx.font='750 '+size+'px '+digits;
        size=Math.min(size,size*288/Math.max(ctx.measureText(model.amount).width,1));
        y=center(model.amount,y+size*.53,size,750,skin.ink,digits)-size*.4;
    }
    dashed(y-5);y+=22*f;
    for(const [key,val,weight] of model.lines) {
        const fs=14.5*f,ls=13.5*f,step=22*f;
        ctx.font='500 '+ls+'px '+sans;
        let label=ctx.measureText(key).width;
        const face=/^[¥−+0-9 .:-]+$/.test(val)?digits:sans;
        ctx.font=(weight?700:550)+' '+fs+'px '+face;
        const together=label+ctx.measureText(val).width+10<=x2-x1;
        if(!together)ctx.font='500 '+ls+'px '+sans;
        for(const part of wordLines(ctx,key,x2-x1)){
            paint(part,x1,y,ls,skin.main,500);
            if(!together)y+=step;
        }
        ctx.font=(weight?700:550)+' '+fs+'px '+face;
        for(const part of wordLines(ctx,val,x2-x1)) {
            paint(part,together?x2:x1,y,fs,skin.ink,weight?700:550,together?'right':'left',face);y+=step;
        }
        y+=7*f;
    }
    dashed(y-3);y+=22;
    const code=d.barcode&&receiptCode(model.ref);
    if(code){
        const scale=Math.min(1.8,248/code.reduce((n,i)=>n+Math.abs(i),0));
        const top=y-9;
        draw.push(c=>{
            let x=192-scale*code.reduce((n,i)=>n+Math.abs(i),0)/2;c.fillStyle=skin.ink;
            for(const n of code) {if(n>0)c.fillRect(x,top,n*scale,30);x+=Math.abs(n)*scale;}
        });
        y+=44;
    }
    const bottom=y-24;
    y=center(model.foot,y+3,14*f,600,skin.main,titleFace,snow?187:286);
    if(model.stamp)y=center(model.stamp,y+4,13*f,500,skin.main,digits,snow?190:282);
    if(snow)y=Math.max(y,bottom+86);
    const desired=({'1:1':384,'3:4':512,'9:16':683})[d.ratio]||0;
    let height=Math.ceil(y+27);
    let pageWidth=width;
    // Portrait is a minimum, never truncate a detail. Square uses more margin.
    if(d.ratio==='1:1')pageWidth=Math.max(width,Math.min(height,760));
    if(d.ratio==='3:4')pageWidth=Math.max(width,Math.min(Math.round(height*.75),600));
    height=Math.max(desired,height);
    if(height>7200)throw new Error('票面过长，可复制完整文字或按天保存');
    const dpi=Math.min(3,Math.floor(8000/height),Math.sqrt(12000000/(pageWidth*height)));
    cv.width=Math.ceil(pageWidth*dpi);cv.height=Math.ceil(height*dpi);ctx.scale(dpi,dpi);
    const padX=(pageWidth-width)/2;
    const gradient=ctx.createLinearGradient(0,0,pageWidth,height);
    gradient.addColorStop(0,skin.tint);gradient.addColorStop(.52,skin.wash);gradient.addColorStop(1,skin.second);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,pageWidth,height);
    if(bg){
        ctx.save();const enlarge=d.soft?30:0,zoom=Math.max((pageWidth+enlarge)/bg.width,(height+enlarge)/bg.height);
        ctx.globalAlpha=d.strength/100;
        if(d.soft&&'filter' in ctx)ctx.filter='blur('+Math.round(dpi*3)+'px)';
        ctx.drawImage(bg,(pageWidth-bg.width*zoom)/2,(height-bg.height*zoom)/2,bg.width*zoom,bg.height*zoom);
        ctx.restore();
    }
    ctx.translate(padX,(height-Math.ceil(y+27))/2);
    paperPath(ctx,26,21,332,Math.ceil(y-15),d.edge);
    ctx.save();ctx.shadowColor=skin.ink+'2b';ctx.shadowBlur=11*dpi;ctx.shadowOffsetY=3*dpi;ctx.fillStyle='#fffdfb';ctx.fill();ctx.restore();
    if(d.frame) {
        ctx.lineWidth=.85;ctx.strokeStyle=d.match&&d.color?d.color:skin.accent;ctx.stroke();
        ctx.save();ctx.strokeStyle=skin.accent+'a0';ctx.setLineDash([1.5,3.8]);
        ctx.strokeRect(32,31,320,Math.ceil(y-35));ctx.restore();
    }
    const star=(x,y,r)=>{
        ctx.beginPath();ctx.fillStyle='#d39247';ctx.moveTo(x,y-r);
        for(let i=0;i<4;i++){const a=i*Math.PI/2-Math.PI/2;ctx.quadraticCurveTo(x+Math.cos(a+.785)*r*.32,y+Math.sin(a+.785)*r*.32,x+Math.cos(a+Math.PI/2)*r,y+Math.sin(a+Math.PI/2)*r);}
        ctx.fill();
    };
    if(snow){
        snowPaper(ctx,art,tail,d,skin,y,bottom);
        for(const side of [-1,1]){
            star(192+side*110,87,5);star(192+side*121,71,2.4);
            star(192+side*94,131,2.6);
        }
    }else if(art) {
        ctx.drawImage(art,141,29,102,102);
        for(const side of [-1,1]){
            star(192+side*75,87,6);star(192+side*92,69,3);star(192+side*109,95,2.8);
            ctx.strokeStyle=skin.accent;ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(192+side*75,104);
            ctx.bezierCurveTo(192+side*93,122,192+side*121,86,192+side*132,100);ctx.stroke();
        }
    }
    for(const f of draw)f(ctx);
    if(cv.width===0||cv.height===0)throw new Error('当前设备无法生成完整图片');
    return cv;
}
function fileFrom(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.hidden=true;(dialogs.at(-1)||document.body).append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),45000);
}
function pngFor(cv) {
    return new Promise((resolve,reject)=>cv.toBlob(blob=>blob?.size?resolve(blob):reject(new Error('图片保存失败，请复制文字')),'image/png'));
}
function videoFormat() {
    if(!window.MediaRecorder?.isTypeSupported||!HTMLCanvasElement.prototype.captureStream)return '';
    return ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';
}
class Souvenir {
    constructor(appearance){
        this.look=appearance;this.generation=0;
        bind({
            'slip-look':()=>this.look.open('slip'),
            'slip-save':()=>{if(this.png)fileFrom(this.png,'我的小票.png');},
            'slip-share':()=>this.share(),
            'slip-print':()=>this.print(),
            'slip-copy':async()=>{
                const text=slipText(this.model);
                if(await copyText(text))notify('小票文字已复制');
                else {
                    const area=document.createElement('textarea');area.value=text;area.rows=7;area.readOnly=true;
                    area.setAttribute('aria-label','可手动复制的小票');
                    $('slip-image').append(area);area.focus();area.select();
                }
            },
            'slip-motion':()=>this.movie()
        });
        on('slip-modal','dismiss',()=>this.clear());
        document.addEventListener('looksaved',()=>{if(this.item)this.render();});
        document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();});
        window.addEventListener('afterprint',()=>$('print-only').replaceChildren());
    }
    open(item,actions=[]){
        this.item=item;this.actions=actions;this.masked=false;
        openDialog('slip-modal');
        return this.render();
    }
    range(data){return this.open(data);}
    release(){
        if(this.url)URL.revokeObjectURL(this.url);
        if(this.videoURL)URL.revokeObjectURL(this.videoURL);
        this.stop();
        this.png=this.canvas=this.url=this.videoURL=null;
        $('clip-result').hidden=true;
        for(const id of ['clip-result','slip-image','slip-ops','slip-text','print-only'])$(id).replaceChildren();
    }
    clear(){
        this.generation++;this.release();
        this.item=this.actions=this.model=null;
        showValue('slip-note','');
    }
    async render(){
        const revision=++this.generation;
        this.release();
        const masked=this.masked,m=this.model=paperModel(this.item,masked);
        if(masked)m.foot='谢谢你的支持，期待下次见';
        const slot=$('slip-image');
        $('slip-modal').querySelector('.body').scrollTop=0;
        showValue('slip-title',masked?'分享预览':this.item.rows?'汇总小票':this.item.kind==='info'?'变更详情':'查看小票');
        showValue('slip-text',slipText(m));
        showValue('slip-note','正在排版…');
        $('slip-save').disabled=$('slip-share').disabled=$('slip-print').disabled=$('slip-motion').disabled=true;
        $('slip-look').disabled=false;
        $('slip-share').innerHTML=icon('share')+(masked?'确认分享':'分享');
        $('slip-save').innerHTML=icon('download')+(masked?'保存简版':'保存图片');
        $('slip-motion').hidden=!videoFormat();
        $('slip-print').hidden=typeof window.print!=='function';
        if(masked){
            const back=document.createElement('button');back.className='text';back.textContent='返回完整小票';
            back.onclick=()=>{this.masked=false;this.render();};
            $('slip-ops').append(back);
        }else for(const {title,action,danger=false} of this.actions||[]){
            const b=document.createElement('button');
            b.textContent=title;b.className=danger?'text danger':'text';
            b.onclick=handled(()=>action(this.item));
            $('slip-ops').append(b);
        }
        try{
            await this.look.artReady;
            const canvas=await paintSouvenir(m,masked?{...this.look.value,photo:'',color:''}:this.look.value);
            const blob=await pngFor(canvas);
            if(revision!==this.generation)return;
            this.canvas=canvas;this.png=blob;
            const preview=new Image();preview.alt='';preview.src=this.url=URL.createObjectURL(blob);
            slot.replaceChildren(preview);
            $('slip-save').disabled=$('slip-share').disabled=$('slip-print').disabled=$('slip-motion').disabled=false;
            const shareable=this.shareFile();
            if(masked&&!shareable)$('slip-share').hidden=true;
            else $('slip-share').hidden=false;
            const msg=masked?'已隐藏会员、项目详情、余额、单号和自选底图。仍有抬头、时间和金额。'+(!shareable?'本机请保存简版后分享。':'')
                :m.summary?'按所选期间汇总，原单及更正仍可逐笔查看。':'保存完整图片。分享前可预览隐藏个人信息的简版。';
            showValue('slip-note',msg);
        }catch(err){
            if(revision!==this.generation)return;
            slot.textContent=slipText(m);showValue('slip-note',err.message||'图片不可用，可以复制文字');
        }
    }
    shareFile(){
        if(!this.png||!navigator.share||!navigator.canShare||!window.File)return null;
        try {
            const files=[new File([this.png],'小票.png',{type:'image/png'})];
            return navigator.canShare({files})?files:null;
        }catch{return null;}
    }
    async share(){
        if(!this.masked){this.masked=true;return this.render();}
        const files=this.shareFile();
        if(!files)return notify('请保存简版后分享');
        try{await navigator.share({files});}
        catch(err){if(err.name!=='AbortError') notify('分享不可用，可以保存简版',true);}
    }
    print(){
        const image=$('slip-image').querySelector('img');
        if(!image||!image.complete)return;
        $('print-only').replaceChildren(image.cloneNode());
        window.print();
    }
    stop(){
        const task=this.recording;
        if(!task)return;
        task.cancelled=true;
        task.finish();
    }
    movie(){
        if(this.recording){this.stop();return;}
        const format=videoFormat(),original=this.canvas;
        if(!format||!original)return notify('本机无法录制，可以保存静态图');
        const cv=document.createElement('canvas');
        cv.width=720;cv.height=1280;
        const c=cv.getContext('2d');
        const bg=skins[this.look.value.slip],ratio=640/original.width;
        const paper=ratio*original.height,travel=Math.max(0,paper-1140);
        const duration=Math.max(3500,Math.min(16000,3200+travel*3));
        const revision=this.generation;
        const parts=[];
        const button=$('slip-motion'),result=$('clip-result');
        let writer,track;
        try {track=cv.captureStream(24);writer=new MediaRecorder(track,{mimeType:format,videoBitsPerSecond:3200000});}
        catch{track?.getTracks().forEach(t=>t.stop());return notify('此设备无法录制，仍可保存静态图片',true);}
        const t0=performance.now();
        let frame;
        const task={cancelled:false,finish:()=>{
            cancelAnimationFrame(frame);
            if(writer.state!=='inactive')writer.stop();
            track.getTracks().forEach(t=>t.stop());
            if(this.recording===task)this.recording=null;
            if(revision!==this.generation)return;
            button.innerHTML=icon('film')+'录制动态';
            $('slip-look').disabled=false;
            if(task.cancelled) {result.hidden=true;result.replaceChildren();showValue('slip-note','录制已取消');}
        }};
        writer.ondataavailable=e=>{if(e.data?.size)parts.push(e.data);};
        writer.onerror=()=>{task.cancelled=true;task.finish();notify('录制失败，仍可保存图片',true);};
        writer.onstop=()=>{
            if(task.cancelled||revision!==this.generation)return;
            if(!parts.length)return notify('当前设备无法输出视频，可以保存静态图',true);
            const blob=new Blob(parts,{type:writer.mimeType||format});
            if(this.videoURL)URL.revokeObjectURL(this.videoURL);
            const video=document.createElement('video');
            video.controls=true;video.playsInline=true;
            video.src=this.videoURL=URL.createObjectURL(blob);
            const save=document.createElement('button');save.className='lavender';save.textContent='保存动态小票';
            save.onclick=()=>fileFrom(blob,format.includes('mp4')?'小票.mp4':'小票.webm');
            result.replaceChildren(video,save);showValue('slip-note','动态小票已就绪，保存前请核对内容');
        };
        const draw=now=>{
            const progress=Math.min(1,(now-t0)/duration);
            const reveal=Math.min(1,(now-t0)/1300);
            const top=Math.max(70,(1280-paper)/2)-travel*Math.min(1,Math.max(0,((now-t0)-1150)/(duration-1650)));
            c.fillStyle=bg.tint;c.fillRect(0,0,720,1280);
            c.save();c.beginPath();c.rect(40,58,640,1164*(1-(1-reveal)**3));c.clip();
            c.drawImage(original,40,top,640,paper);c.restore();
            c.fillStyle=bg.main;c.fillRect(50,54,620,5);
            button.textContent='取消录制 '+Math.round(progress*100)+'%';
            if(progress<1) frame=requestAnimationFrame(draw);else task.finish();
        };
        this.recording=task;
        if(this.videoURL)URL.revokeObjectURL(this.videoURL);
        result.hidden=false;result.replaceChildren(cv);
        $('slip-look').disabled=true;
        try{writer.start();draw(t0);result.scrollIntoView({block:'nearest'});}
        catch{this.stop();notify('当前浏览器不支持录制，可以保存静态图片',true);}
    }
}
