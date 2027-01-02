// Deploy as two Workers, each with its own origin and host-only session.
// The database binding is the only shared state. All SQL scopes come from a session.
const bad = (code=422,message='数据未通过校验，请核对后再试。') => { throw Object.assign(new Error(message),{code}); };
function ensure(condition,message){ if(!condition)bad(422,message); }
const deny=()=>bad(401,'登录已过期或授权已撤销，请重新登录。');
const clash=()=>bad(409,'其他设备已更改账本。请同步并核对最近的记录，本次未重复记账。');
const int=n=>Number.isSafeInteger(n)&&n>=0;
const validIndex=int;
const validPhoto=x=>typeof x==='string'&&x.length<=90000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(x);
const size=text=>new TextEncoder().encode(text).byteLength;
const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const safeString=(s,max)=>typeof s==='string'&&s.length<=max;
const json=JSON.stringify,parse=JSON.parse;
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
function random(n=16){return hex(crypto.getRandomValues(new Uint8Array(n)));}
async function hash(text){
    return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
}
const cookieName='__Host-ccm01';
function cookie(raw,seconds){return cookieName+'='+raw+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds;}
function answer(data,status=200,session=''){
    const h={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
    if(session)h['Set-Cookie']=session;
    return Response.json(data,{status,headers:h});
}
function fen(amount){
    const f=asFen(amount);
    ensure(int(f)&&f<=1e14&&f/100===amount,'金额必须精确到分，且在账本范围内。');
    return f;
}
function sumOf(rows){return rows.reduce((sum,r)=>sum+r.amount,0);}

function readCard(r){
    const boss=parse(r.data);
    return {...boss,remaining:r.balance/100,totalRecharge:r.total/100,count:r.count};
}
function configFor(model,raw){
    ensure(raw&&safeString(raw.clubName,120)&&raw.clubName.trim()&&size(json(raw))<240000);
    return model.normalizeConfig(raw,true);
}
function cardFields(m,b,old,id,position,now){
    ensure(b&&typeof b.name==='string'&&b.name.trim()===b.name&&!!b.name&&b.name.length<=80);
    ensure(!['__proto__','prototype','constructor'].includes(b.name));
    const bt=m.normalizeBoss({...b,records:[]},b.name,true);
    return {id,position,name:bt.name,coHolder:bt.coHolder,notes:bt.notes,prefs:bt.prefs,
        createdAt:old?.createdAt||now,updatedAt:now,last:old?.last??null};
}
function publicEntry(m,b,r,i){
    const data=eventView(m,b,r,i);
    delete data.privateNote;
    // Never ship a raw manager record, custom receipt text or dispatch metadata.
    if(data.byOrder)data.title=data.parts?.map(x=>x.label).join('、')||'订单';
    if(!['sale','gift'].includes(data.kind))data.title='';
    if(!['refund','cancel','adjust'].includes(data.kind))delete data.reason;
    if(data.kind==='info')data.label='资料变更';
    data.instant=r.meta?.at||'';
    return data;
}
function validateIncoming(r,old,profile,config,now){
    ensure(old&&!old.prefs.archived,'该账户不可记账。');
    ensure(r&&Object.hasOwn(entryTypes,r.type)&&safeString(r.timestamp,80)&&safeString(r.note||'',1000));
    const type=r.type, meta=auditShape(r.meta)||{};
    let value=fen(r.amount), before=fen(old.remaining),after=before,total=fen(old.totalRecharge);
    const original=meta.original;
    ensure(value>0||type==='信息更新');
    ensure(type!=='信息更新'||value===0);
    ensure(original==null||int(original)&&original<old.count);
    const refund=['充值撤销','消费退款','礼物退款'].includes(type);
    ensure(refund===int(original));
    if(refund||type==='余额调整')ensure(meta.reason?.trim(),'请填写变动原因。');
    if(type==='充值'){after+=value;total+=value;}
    if(type==='充值撤销'){after-=value;total-=value;}
    if(type==='余额调整')after+=fen(r.after)>before?value:-value;
    if(['消费退款','礼物退款'].includes(type))after+=value;
    if(['消费','礼物'].includes(type)){
        ensure(safeString(r.project,60000)&&r.project.trim());
        after-=value;
        if(meta.byOrder){
            ensure(meta.parts.length>0&&sumOf(meta.parts)===value&&!meta.originalPrice,'模板总价不匹配，已停止扣款。');
            ensure((type==='礼物')===meta.parts.every(p=>p.gift));
            meta.discountText=type==='礼物'?'不打折':'';
        }else if(meta.pricing){
            const {unit,quantity,rate}=meta.pricing;
            const calc=priceFor(unit,quantity,rate);
            ensure(calc&&calc.final===value&&(type!=='礼物'||rate===1000),'单价、数量或折扣不匹配。');
            meta.originalPrice=calc.originalPrice;
            meta.discountText=type==='礼物'?'不打折':rateLabel(rate);
        }else{
            ensure(!meta.originalPrice);
            meta.discountText=type==='礼物'?'不打折':'';
        }
    }else{
        meta.byOrder=false;meta.parts=[];meta.originalPrice=null;meta.discountText='';
    }
    ensure(int(after)&&int(total)&&after<=1e14&&total<=1e14,'金额超限或余额不足。');
    ensure(fen(profile.remaining)===after&&fen(profile.totalRecharge)===total);
    if(type!=='信息更新')ensure(fen(r.before)===before&&fen(r.after)===after);
    const at=meta.at||now;
    ensure(Number.isFinite(Date.parse(at)));
    const data={type,amount:r.amount,note:r.note||'',timestamp:r.timestamp,
        meta:{...meta,at,postedAt:now,club:config.slipTitle||config.clubName,name:old.name,issuerMessage:config.issuerMessage||''}};
    if(type!=='信息更新')Object.assign(data,{before:before/100,after:after/100});
    if(type==='消费'||type==='礼物')data.project=r.project;
    return {data,delta:after-before,original:original??null};
}
function checkTransition(model,prior,next,debits){
    checkBatch(next,model);
    const old=prior||{orders:[],receipts:[]};
    if(!next){ensure(!debits.length);return;}
    const already=old.receipts.length;
    ensure(next.receipts.length===already+debits.length&&json(next.receipts.slice(0,already))===json(old.receipts));
    const paid=o=>o.paid!==null&&o.paid<already;
    ensure(json(old.orders.filter(paid))===json(next.orders.filter(paid)));
    if(debits.length){
        ensure(next.orders.length===old.orders.length);
        next.orders.forEach((order,i)=>{
            const o=old.orders[i];
            ensure(json({...order,paid:o.paid})===json(o));
            if(o.paid!==null)ensure(order.paid===o.paid);
        });
    }
    const seen=new Set();
    debits.forEach(({old:boss,record},i)=>{
        const group=next.orders.filter(o=>o.paid===already+i);
        ensure(group.length&&!seen.has(boss.id)&&group.every(o=>o.accountId===boss.id));
        seen.add(boss.id);
        ensure(record.type===(group.every(isGiftOrder)?'礼物':'消费')&&record.meta?.byOrder);
        ensure(json(orderParts(group))===json(record.meta.parts));
        const receipt=next.receipts[already+i].receipt;
        ensure(receipt.name===boss.name&&Number(receipt.expense)===record.amount);
    });
}
