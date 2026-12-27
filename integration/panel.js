// The dictionary is independent of market data. Never derive prices from group membership.
const activeControls=["date","prev","next","latest","timeline","zoom","sort","volume","chartMode","rotationMetric","memberSort"];
function enableQuotes(enabled) {
  for(const key of activeControls) $(key).disabled=!enabled;
  $("waiting").hidden=enabled;
  $("dictionary").hidden=enabled;
}
function layoutOnly(meta) {
  $("empty").hidden=true;
  $("board").hidden=false;
  enableQuotes(false);
  put("mode","日线  /  行情未连接");
  put("clock","等待行情");
  put("scope",meta?meta.groups.size+" 个题材 · "+meta.names.size+" 个已命名证券":"未载入分组");
  put("warning","当前自选回看 · 未加载价格，暂不计算排名");
  put("metric","成员数");
  put("stock","个股走势");
  put("group","成分股");
  put("ohlc","开 —　　 高 —　　 低 —　　 收 —　　 量 —　　 额 —");
  $("stats").replaceChildren(...["沪深300 · 日涨幅","已载市场成交额","题材并集成交占比","并集跑赢基准","成分行情覆盖率"].map(label=>tile(label,"—")));
  $("detail").replaceChildren(...["成交额","额比前5日","占比变化","成交占比","跑赢 / 有效","等权日涨幅","3日超额","5日超额","10日超额"].map(label=>tile(label,"—")));
  $("ranks").replaceChildren(el("p","选择分组文件查看题材","hint"));
  $("members").replaceChildren(el("p","选择左侧题材展开成分股","hint"));
  if(!meta) return;
  let keys=[...meta.groups.keys()];
  function groupView(k) {
    const ids=[...meta.groups.get(k)];
    put("group",k); put("size",ids.length+" 只");
    $("members").replaceChildren(...ids.map(id=>{
      const btn=el("button","","member");
      const name=el("span",meta.names.get(id)||id.toUpperCase());
      name.append(el("small",id.toUpperCase()));
      btn.append(name,el("span","—"),el("span","—"));
      btn.onclick=()=>{
        $("members").querySelector(".active")?.classList.remove("active");
        btn.classList.add("active");
        put("stock",meta.names.get(id)||id.toUpperCase()); put("code",id.toUpperCase());
      };
      return btn;
    }));
    $("members").scrollTop=0;
    $("members").firstChild.click();
  }
  $("ranks").replaceChildren(...keys.map(k=>{
    const btn=el("button","","row");
    btn.append(el("span",k),el("small",meta.groups.get(k).size+" 只"));
    btn.onclick=()=>{
      $("ranks").querySelector(".active")?.classList.remove("active");
      btn.classList.add("active");groupView(k);
    };
    return btn;
  }));
  $("ranks").firstChild.click();
}
$("dictionary").onclick=()=>$("dictFiles").click();
$("dictFiles").onchange=async e=>{
  try {
    const files=Array.from(e.target.files);
    if(!files.length) return;
    const items=await Promise.all(files.map(async f=>[f.name,await f.text()]));
    if(!active||data) return;
    const meta=Market.parseGroups(items);
    layoutOnly(meta);
    localFiles=files;
    put("dictNote","已选 "+files.length+" 个分组文件，可直接使用。");
  } catch(e) { if(active) put("warning",e.message); }
};
let localFiles=[];
layoutOnly();
