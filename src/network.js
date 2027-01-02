// Enabled only by the independent HTTPS builds. Local files never dial out.
const onlineBuild=document.documentElement.dataset.online==='1'&&location.protocol==='https:';
if(onlineBuild&&'serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
}
async function cloudCall(path,data={},timeout=20000){
    if(!onlineBuild)throw new Error('请从独立测试站打开在线功能。');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
    try{
        const r=await fetch('/api/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
            signal:controller.signal,headers:{'X-CCM':'1','Content-Type':'application/json'},body:JSON.stringify(data)});
        const body=await r.json();
        if(!r.ok)throw Object.assign(new Error(body.error||'请求未完成'),{status:r.status});
        return body;
    }catch(e){
        if(e.status)throw e;
        throw new Error('连接中断，请检查网络后再同步。');
    }finally{clearTimeout(timer);}
}
