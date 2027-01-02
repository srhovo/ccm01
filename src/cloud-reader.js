class OnlineStatement {
    async request(input){
        let code=input.trim();
        if(code.includes('#'))code=new URLSearchParams(code.split('#').at(-1)).get('invite')||'';
        if(!/^[a-f0-9]{48}$/.test(code))throw new Error('请粘贴完整邀请链接或邀请码。');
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
