// Research only. Read a bounded, local StockDB capture. No upstream changes or orders.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const dir=path.resolve(__dirname,'../runtime/leadership-validation');
const raw=fs.readFileSync(path.join(dir,'advance-raw-v1.json'));
const sha=hash(raw);
assert.equal(sha,'58bdf0c10c75a50f9d8271f8d24e3ccfa85ac01fe0cb0ba87ee248fef034ffb7');
const {stocks,at}=JSON.parse(raw);
const {deskTrial,deskDefaults}=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integration/desk_study.js'),'utf8')+';({deskTrial,deskDefaults})',{CandleStudies:require('../workspace/indicators')});
const opt=['300308','300394','300502','300548','688205','300570'];
const cases=[
 ['002583','海能达','通信终端','600130 600203',20241014,20241106,20241024,
 {'1024':'从 14.84 拉回 17.51，收在最高。今天能看到分歧后的买盘回应，还不能知道明天能否守住。','1025':'低点 18 元仍在昨天的最高价之上，量缩价进。','1029':'四价相同。买卖双方没有在更宽价格区间交手，承接强度待检验。','1031':'盘中低于开盘，收复到最高。收盘复盘记录十连板。','1101':'开 31、收 25.38，量放大却收在最低。收盘仍高于 MA5 和 MA20。','1104':'日内冲回 26.15，又收在最低。对照同日常山北明。'},
 [['通信终端同伴来源','https://www.jiemian.com/article/11744001.html'],['10.31 收盘榜','https://www.cls.cn/detail/1844294'],['11.01 交易回顾','https://m.cls.cn/detail/1845959']]],
 ['000158','常山北明','鸿蒙','301236 300339 300380 300925 300598',20241014,20241108,20241030,
 {'1023':'两天收低，量都低于各自前五日均量。缩量本身不能证明有承接。','1024':'大涨收在最高，但仍低于 10 月 21 日收盘 26.36。','1028':'收盘越过 26.36，也越过 10 月 25 日盘中的 27.50。','1030':'五只同伴全部跟进，收盘连续向上。','1031':'股价再创新高，同伴只剩两只跟进。背离值得记录，不能由此判定见顶。','1101':'收盘在当日最低。同伴全部未跟进。','1104':'当日从低位回到最高，但收盘仍未越过 37.04，盘中前高 39.88 更远。','1105':'量继续增加，盘中高过 37.04 又回落。五只同伴都跟进，个股反而收跌。','1107':'连续三天收低。回看 11 月 4 日，应把单日修复与恢复主升分开。'},
 [['10.08 同伴名单','https://www.cls.cn/detail/1817746'],['10.30 复盘','https://www.cls.cn/detail/1842545'],['11.04 同日分化','https://www.cls.cn/detail/1847504']]],
 ['300308','中际旭创','光模块',opt.filter(x=>x!=='300308').join(' '),20250729,20250912,20250818,
 {'0812':'收盘越过 7 月 31 日的 217.61，未越过当日盘中高点 228.60。','0814':'收近最低，单日承接偏弱。先看前次突破位置能否守住。','0815':'回踩继续，成交量进一步缩小，收盘仍高于 228.60。','0818':'收 260，重新越过 8 月 13 日最高 252.96，同伴四只跟进。','0822':'再次超过 8 月 19 日最高价，量没有超过前五日均量。','0901':'趋势推进伴随远离均线。比较天孚通信同期的速度。','0903':'收 426.19，越过 9 月 1 日最高 413.80 和 9 月 2 日最高 419.60。','0904':'盘中新高 448，收在日内低位。昨天的修复存在，但没能保持。','0905':'反弹至 407，未越过此前最高收盘 426.19。','0911':'收 439.97，越过此前最高收盘，但没有越过盘中高点 448。'},
 [['7.29 同伴名单','https://api3.cls.cn/share/article/2098998?app=&os=android&sv=853'],['9.01 同期新高','https://www.cls.cn/detail/2132592']]],
 ['300394','天孚通信','光模块',opt.filter(x=>x!=='300394').join(' '),20250812,20250912,20250901,
 {'0826':'日涨幅较大，收盘却在振幅下部，跟进仅一只。不能只看长阳。','0828':'收在最高，五只同伴都跟进。','0901':'连续两段三日涨幅分别是 22.06% 和 48.10%。价格加速，成交量没有同步放大。','0902':'量增价跌且收近最低。同伴无一跟进。','0903':'五只同伴恢复，但收盘 205.31 仍低于 222.16。与中际旭创同日对比。','0904':'再次走低，收盘仍高于 MA20。','0911':'单日涨幅超过一成，收盘仍未收复 222.16。'},
 [['7.29 同伴名单','https://api3.cls.cn/share/article/2098998?app=&os=android&sv=853'],['8.28 收盘','https://www.cls.cn/detail/2129118'],['9.01 同期新高','https://www.cls.cn/detail/2132592']]]
];
const series={};
for(const [code,rawRows] of Object.entries(stocks)){
  const map=series[code]=new Map();
  for(const [id,date,name,o,h,l,c,volume,amount,st,turn] of rawRows){
    assert(id===code && !map.has(date) && st===false && l>0 && l<=Math.min(o,c)&&h>=Math.max(o,c)&&volume>0&&amount>0);
    map.set(date,{date,o,h,l,c,volume,amount,turn,status:'ok'});
  }
}
const pct=(a,b)=>100*(a/b-1),avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
const names={'600130':'波导股份','600203':'福日电子','301236':'软通动力','300339':'润和软件','300380':'安硕信息','300925':'法本信息','300598':'诚迈科技','300308':'中际旭创','300394':'天孚通信','300502':'新易盛','300548':'长芯博创','688205':'德科立','300570':'太辰光'};
const sets=cases.map(([code,name,group,partners,first,end,focus,notes,links])=>{
  const ids=partners.split(' ');
  assert(!ids.includes(code));
  const dates=[...series['510300'].keys()].filter(d=>d<=end&&Math.floor(d/10000)===Math.floor(end/10000)).sort();
  const b=dates.map(d=>series[code].get(d));
  assert(b.every(Boolean));
  const trial=deskTrial(b,deskDefaults);
  const dayRet=(k,i)=>pct(series[k].get(dates[i]).c,series[k].get(dates[i-1]).c);
  const rows=[];
  dates.forEach((d,i)=>{
    if(d<first)return;
    assert(i>=20);
    const a=b[i],old=b.slice(i-5,i),ma=n=>avg(b.slice(i-n+1,i+1).map(v=>v.c));
    const base=dayRet('510300',i), peers=ids.map(k=>[names[k],dayRet(k,i)]);
    const wins=peers.filter(([,r])=>r>Math.max(0,base)).length;
    const ret=dayRet(code,i),vr=a.volume/avg(old.map(q=>q.volume));
    const obs={...a,date:String(d).replace(/^(....)(..)(..)$/,'$1-$2-$3'),ret,vr,base,peers,wins,
      relative:ret-avg(peers.map(x=>x[1])),pos:a.h>a.l?100*(a.c-a.l)/(a.h-a.l):null,
      ma5:ma(5),ma10:ma(10),ma20:ma(20),gap:pct(a.c,ma(20)),r3:pct(a.c,b[i-3].c),earlier:pct(b[i-3].c,b[i-6].c),
      stage:trial[i].stage,startup:trial[i].startup,note:notes[String(d).slice(4)]||''};
    assert.deepEqual(trial[i],deskTrial(b.slice(0,i+1),deskDefaults).at(-1));
    rows.push(obs);
  });
  return {code,name,group,focus:rows.findIndex(x=>x.date.replaceAll('-','')===String(focus)),links,rows};
});
const data={sha,at,sets};
const file=n=>path.join(dir,'advance-'+n);
fs.writeFileSync(file('cases.json'),JSON.stringify(data,null,2));
const cols=['date','o','h','l','c','volume','amount','turn','ret','vr','ma5','ma10','ma20','gap','pos','r3','earlier','base','relative','wins','stage','startup'];
const csv=[['code','name',...cols,'peers','others'].join(',')];
for(const s of sets)for(const r of s.rows)csv.push([s.code,s.name,...cols.map(c=>typeof r[c]==='number'?+r[c].toFixed(6):r[c]),r.peers.length,r.peers.map(([n,v])=>n+' '+v.toFixed(4)+'%').join(' | ')].join(','));
fs.writeFileSync(file('daily.csv'),'\uFEFF'+csv.join('\r\n'));
const html=fs.readFileSync(path.join(__dirname,'advance-template.html'),'utf8').replace('/*SAMPLES*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
new vm.Script(html.split('<script>')[1].split('</script>')[0]);
fs.writeFileSync(file('study.html'),html);
console.log('PASS',csv.length-1,'daily records',sha);
