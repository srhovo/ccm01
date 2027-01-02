// The only source available offline is an explicitly selected fictional account.
// A signed-in implementation must return the server's restricted projection,
// never a list of accounts for the reader to filter on the device.
function exampleStatement(){
    const common={demo:true,club:'下雪俱乐部',account:27,name:'小栗',discountText:'8.8 折',issuerMessage:'谢谢你来玩，下次见！'};
    let balance=0;
    const entries=[];
    function posted(days,time,kind,title,delta,fields={}) {
        const day=earlierDay(days),key='DEMO-'+(1001+entries.length);
        const row={...common,kind,title,day,time,key,ref:key,order:entries.length,
            sort:day+'T'+time,discountText:'',delta,before:balance,after:balance+delta,...fields};
        balance=row.after;entries.push(row);return key;
    }
    posted(40,'19:20','deposit','余额充值',20000);
    const bonus=posted(32,'12:00','deposit','余额充值',3000);
    posted(32,'12:16','cancel','充值撤销',-3000,{original:bonus});
    const gift=posted(22,'16:02','gift','星星灯',-2000,{discountText:'不打折'});
    posted(22,'16:10','refund','退回卡内',2000,{original:gift});
    const game=posted(15,'13:10','sale','双排 · 1 小时',-8000);
    posted(15,'13:50','refund','退回卡内',4000,{original:game});
    posted(13,'16:13','adjust','活动补贴',4000);
    posted(4,'20:40','deposit','余额充值',30000);
    // Two separate orders today net to zero so the current balance stays ¥341.60.
    const lamp=posted(0,'09:12','gift','星光礼盒',-1500,{discountText:'不打折'});
    posted(0,'09:20','refund','退回卡内',1500,{original:lamp});
    posted(0,'09:40','sale','陪玩 · 2 小时',-15840,{originalPrice:18000,discountText:'8.8 折'});
    return {...common,entries,balance,total:50000,
        benefits:'生日当月可领一次专属祝福',announcement:'',updatedAt:new Date().toISOString(),demo:true};
}
