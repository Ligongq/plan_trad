// Browser classic script so that file:// works without a server. Also used by node:test.
"use strict";
const Market = (() => {
  const main = /^(sh60[0135]|sz00[0123])\d{3}$/;
  const isLive = b => b?.status === "ok";
  const mean = xs => xs.length ? xs.reduce((a,b) => a+b,0) / xs.length : null;
  const pct = (a,b) => (a/b - 1)*100;

  function decodeDay(buffer, index=false) {
    if (buffer.byteLength % 32) throw Error("日线文件长度不是 32 的倍数");
    const view = new DataView(buffer), rows = new Map();
    let prev = 0;
    for (let p=0; p<buffer.byteLength; p+=32) {
      const uint = off => view.getUint32(p+off,true);
      const raw = uint(0), date = String(raw).replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
      const d = new Date(date+"T00:00:00Z");
      if (!(raw>prev && Number.isFinite(+d) && d.toISOString().startsWith(date)) ||
          d.getUTCDay()===0 || d.getUTCDay()===6) throw Error("交易日期无效或重复 "+raw);
      prev = raw;
      const [o,h,l,c] = [4,8,12,16].map(i=>uint(i)/100);
      const amount = view.getFloat32(p+20,true), volume = uint(24);
      if (!Number.isFinite(amount) || amount<0) throw Error(date+" 成交额异常");
      if (!index && !volume && !amount) {
        rows.set(date,{status:"零成交 / 疑停"});
        continue;
      }
      if (!l || h<Math.max(o,c) || l>Math.min(o,c) || (!index && (!amount || !volume)))
        throw Error(date+" 价格或量额异常");
      rows.set(date,{o,h,l,c,amount,volume,status:"ok"});
    }
    return rows;
  }

  // One file per static group. CSV is intentionally a simple unquoted exchange format.
  function parseGroups(sources) {
    const management = new Set(["观察","养股","交叉型公司","市场参照"]);
    const records = [];
    const groups = new Map(), names = new Map();
    let excluded = 0;
    for (const [file,body] of sources) {
      const blk = /\.blk$/i.test(file);
      const ths=body.trimStart().startsWith("group,position,code,name,note,market");
      for (const line of body.split(/[\r\n]+/).map(x=>x.trim()).filter(Boolean)) {
        if (!blk && line==="group,symbol,name") continue;
        let group,id,name;
        if (ths) {
          if (line==="group,position,code,name,note,market") continue;
          const fields=line.split(",");
          if (fields.length<6) throw Error(file+" 分组字段缺失");
          const [label,position,code,title]=fields;
          const market=fields.at(-1).trim();
          group=label.trim();
          name=title.trim();
          id=({USHA:"sh",USZA:"sz"}[market]||"other")+code.trim();
          records.push({group,position,code,name,market,note:fields.slice(4,-1).join(",")});
          if (management.has(group)) continue;
        } else if (blk) {
          if (!/^\d{7}$/.test(line)) throw Error(file+" 板块代码格式错误");
          group = file.slice(0,-4);
          id = ({"1":"sh","0":"sz"}[line[0]] || "other")+line.slice(1);
        } else {
          const parts = line.split(",").map(x=>x.trim());
          if (parts.length!==3 || !/^(sh|sz|bj)\d{6}$/i.test(parts[1]))
            throw Error(file+" 请使用 group,symbol,name 三列");
          [group,id,name] = parts;
          id = id.toLowerCase();
        }
        if (!group) throw Error("空题材名");
        if (!main.test(id)) { excluded++; continue; }
        if (!groups.has(group)) groups.set(group,new Set());
        groups.get(group).add(id);
        if (name) {
          if (names.has(id) && names.get(id)!==name) throw Error(id+" 名称冲突");
          names.set(id,name);
        }
      }
    }
    if (!groups.size) throw Error("板块中没有符合沪深主板代码范围的证券");
    return {groups,names,excluded,records,managed:records.filter(r=>management.has(r.group)).length};
  }

  function dataset(meta,benchmark,source) {
    const dates = [...benchmark.keys()];
    if (!dates.length) throw Error("基准没有日线");
    const union = new Set([...meta.groups.values()].flatMap(set=>[...set]));
    const totals = new Map(dates.map(d=>[d,{amount:0,count:0}]));
    const bars = new Map();
    let files = 0;
    function add(id,rows) {
      files++;

      if (union.has(id)) bars.set(id,rows);
      for (const [date,b] of rows) {
        const t = totals.get(date);
        if (t && isLive(b)) { t.amount+=b.amount; t.count++; t[id.slice(0,2)]=true; }
      }
    }
    const dropped=[];

    function snapshot(i) {
      if (!dates[i]) throw Error("回放日期超出范围");
      const at = (id,t=i) => t<=i ? bars.get(id)?.get(dates[t]) : undefined;
      const bench = t => t<=i ? benchmark.get(dates[t])?.c : undefined;
      function change(id,n) {
        const a=at(id), b=at(id,i-n);
        return isLive(a) && isLive(b) ? pct(a.c,b.c) : null;
      }
      const base = n => i>=n && bench(i)>0 && bench(i-n)>0 ? pct(bench(i),bench(i-n)) : null;
      const stocks = new Map([...union].map(id=>{
        const bar=at(id), ret=change(id,1);
        return [id,{id,name:namesOrCode(id),bar,ret,status:bar?.status||"缺数据"}];
      }));
      const total = totals.get(dates[i]);
      function summary(group,ids) {
        const list = [...ids].map(id=>stocks.get(id));
        const valid = list.filter(s=>isLive(s.bar));
        const day = list.filter(s=>s.ret!==null);
        const amount = valid.length ? valid.reduce((x,s)=>x+s.bar.amount,0) : null;
        const share = total.sh && total.sz && amount!==null && total.amount ? 100*amount/total.amount : null;
        const recent=[];
        for (let t=Math.max(0,i-5); t<i; t++) {
          const prior=list.map(s=>at(s.id,t)).filter(isLive);
          recent.push(prior.length ? prior.reduce((sum,row)=>sum+row.amount,0) : null);
        }
        const prev=totals.get(dates[i-1]);
        const delta=share!==null && prev?.sh && prev?.sz && recent.at(-1)!==null
          ? share-100*recent.at(-1)/prev.amount : null;
        const ratio=amount!==null && recent.length===5 && !recent.includes(null) ? amount/mean(recent) : null;
        const result = {group,list,count:valid.length,amount,delta,ratio,share,
          up:day.length ? day.filter(s=>s.ret>0).length : null,
          down:day.length ? day.filter(s=>s.ret<0).length : null,

          wins:base(1)===null ? null : day.filter(s=>s.ret>base(1)+1e-9).length, dayCount:day.length,
          ret:mean(day.map(s=>s.ret))};
        result.breadth = day.length && result.wins!==null ? result.wins/day.length*100 : null;
        result.upRate = day.length ? result.up/day.length*100 : null;
        result.high20Eligible = 0;
        result.high20 = null;
        if (i >= 20) {
          for (const stock of valid) {
            const history = Array.from({length:20}, (_, offset) => at(stock.id,i-20+offset));
            if (!Number.isFinite(stock.bar.h) || !history.every(b=>isLive(b)&&Number.isFinite(b.h))) continue;
            result.high20Eligible++;
            result.high20 ??= 0;
            if (stock.bar.h > Math.max(...history.map(b=>b.h))) result.high20++;
          }
        }
        for (const n of [3,5,10]) {
          const values = list.map(s=>change(s.id,n)).filter(x=>x!==null);
          result["n"+n]=values.length;
          result["rs"+n]=values.length && base(n)!==null ? mean(values)-base(n) : null;
        }
        return result;
      }
      const ranks = [...meta.groups].map(([k,v])=>summary(k,v));
      return {ranks,total,previousTotal:totals.get(dates[i-1]),all:summary("并集",union),at,bench,base,stocks};
    }
    function namesOrCode(id) { return meta.names.get(id)||id.toUpperCase(); }
    // All earlier rows are indexed by benchmark session, never by a stock's row offset.
    function trend(group,i) {
      const ids=meta.groups.get(group);
      const points=[];
      for (let t=0;t<=i;t++) {
        let sum=0,count=0,returns=[];
        for (const id of ids) {
          const rows=bars.get(id), b=rows?.get(dates[t]), prev=rows?.get(dates[t-1]);
          if (!isLive(b)) continue;
          sum+=b.amount; count++;
          if (isLive(prev)) returns.push(pct(b.c,prev.c));
        }
        const total=totals.get(dates[t]);
        const share=total.sh && total.sz && count && total.amount ? 100*sum/total.amount:null;
        points.push({count,share,ret:mean(returns),upRate:returns.length ? 100*returns.filter(r=>r>0).length/returns.length:null});
      }
      return points;
    }
    return {...meta,dates,dropped,bars,union,add,snapshot,trend,source,benchmarkClose:t=>benchmark.get(dates[t])?.c,get files(){return files;}};
  }

  async function load(files,groups,progress=()=>{}) {
    const inputs = new Map();
    for (const f of files) {
      const id = f.name.toLowerCase().replace(/\.day$/,"");
      if (!/\.day$/i.test(f.name) || !(main.test(id) || id==="sh000300")) continue;
      if (inputs.has(id)) throw Error("重复日线文件 "+id);
      inputs.set(id,f);
    }
    const index = inputs.get("sh000300");
    if (!index) throw Error("缺少 sh000300.day，请下载沪深300日线并选择 vipdoc");
    inputs.delete("sh000300");
    if (!inputs.size) throw Error("没有沪深主板日线");
    const meta = parseGroups(await Promise.all([...groups].map(async f=>[f.name,await f.text()])));
    const tail = async f => {
      if (f.size%32) throw Error(f.name+" 记录不完整");
      return f.slice(-32*260).arrayBuffer();
    };
    const data = dataset(meta,decodeDay(await tail(index),true),"通达信");

    const items = [...inputs];
    for (let offset=0; offset<items.length; offset+=24) {
      const batch = await Promise.all(items.slice(offset,offset+24).map(async ([id,f])=>{
        try {return [id,decodeDay(await tail(f))];}
        catch(e) {
          data.dropped.push(f.name+" · "+e.message);
          return [id,new Map()];
        }
      }));
      for (const [id,rows] of batch) data.add(id,rows);
      progress(data.files,items.length);
    }
    if (![...data.bars.values()].some(rows=>data.dates.some(d=>isLive(rows.get(d)))))
      throw Error("所选题材与基准交易日没有可用的成员行情。"+(data.dropped[0]||""));
    return data;
  }
  return {decodeDay,parseGroups,load,dataset,pct,isLive,mean};
})();
if (typeof module!=="undefined") module.exports=Market;
