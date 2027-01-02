// A link and its grouped manual representation redeem the same one-use ticket.
function invitationCode(input){
    let value=String(input).normalize('NFKC').trim().replace(/[\u200b-\u200f\ufeff]/gi,'');
    if(/^CCM1-/i.test(value))throw new Error('这是管理密钥，请勿分享。请使用老板详情里的查账邀请。');
    if(/^\d{3}\s*[· -]?\s*\d{3}$/.test(value))throw new Error('六位数字仅用于核对身份，请使用派单发来的完整邀请。');
    if(/#invite=/i.test(value))value=value.split(/#invite=/i).at(-1).split(/[&?，。！!）)】]/)[0];
    value=value.replace(/^(邀请码|一次性邀请码)\s*:?/,'').replace(/[\s‐‑–—-]/g,'').toLowerCase();
    if(!/^[0-9a-f]{48}$/.test(value))throw new Error('邀请码不完整。请复制整条邀请链接，或粘贴全部 6 组邀请码。');
    return value;
}
class OnlineStatement {
    async request(input){
        const code=invitationCode(input);
        const pending=await cloudCall('request',{code});
        try{sessionStorage.setItem('ccm01.claim',JSON.stringify(pending));}catch{}
        return pending;
    }
    pending(){
        try{
            const value=JSON.parse(sessionStorage.getItem('ccm01.claim'));
            if(value?.expires>Date.now())return value;
        }catch{}
        return null;
    }
    forget(){try{sessionStorage.removeItem('ccm01.claim');}catch{}}
    async status(id){
        const r=await cloudCall('status',{id});
        if(r.state!=='pending')this.forget();
        return r;
    }
    async cancel(id){await cloudCall('cancel',{id});this.forget();}
    async logout(){await cloudCall('logout');this.forget();}
    async statement(known){
        const s=await cloudCall('statement',{known});
        if(s.same)return s;
        while(s.entries.length<s.count){
            const next=await cloudCall('statement',{after:s.entries.length,etag:s.etag});
            if(!next.entries.length||next.etag!==s.etag)throw new Error('数据有更新，请重新打开。');
            s.entries.push(...next.entries);
        }
        for(const row of s.entries){
            const d=new Date(row.instant);
            if(row.instant&&Number.isFinite(d.getTime())){row.day=localDay(d);row.time=localTime(d);}
            delete row.instant;
        }
        return s;
    }
}
