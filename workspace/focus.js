// Personal observation preferences, kept separate from historical market facts.
const focusStorageKey = "webtrade.themeFocus.v1";
let focusMain = "", showAllThemes = false;
const focusBranches = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(focusStorageKey) || "{}");
  if (typeof saved.main === "string") focusMain = saved.main;
  for (const [name, branches] of Object.entries(saved.branches || {})) {
    if (Array.isArray(branches)) focusBranches.set(name, new Set(branches));
  }
} catch { /* Local storage may be unavailable for file imports. */ }

function saveFocus() {
  const branches = Object.fromEntries([...focusBranches].map(([key, values])=>[key, [...values]]));
  try {
    localStorage.setItem(focusStorageKey, JSON.stringify({main:focusMain, branches}));
  } catch {
    $("focusControls").title = "浏览器未允许本地保存，仅本页有效";
  }
}

function focusThemes() {
  if (data.groups.has(focusMain)) {
    const branches = [...(focusBranches.get(focusMain) || [])];
    return [focusMain, ...branches.filter(name=>data.groups.has(name) && name!==focusMain)];
  }
  return mainLines(ranks).map(row=>row.group);
}

function initialFocus() {
  return focusThemes()[0];
}

function focusOptions(select, prompt, names, value="") {
  const options = ["", ...names].map(name=>{
    const option = el("option", name || prompt);
    option.value = name;
    return option;
  });
  select.replaceChildren(...options);
  select.value = value;
}

function renderFocus() {
  if (!snap || !$("rotationTable").querySelectorAll) return;
  const names = [...data.groups.keys()];
  const manual = data.groups.has(focusMain);
  const chosen = focusThemes();
  const visible = new Set([...chosen, theme]);
  $("focusControls").hidden = $("focusToggle").hidden = false;
  put("focusHeading", showAllThemes ? "题材排行" : "主线观察");
  put("focusToggle", showAllThemes ? "返回聚焦" : "全部 "+names.length);
  $("focusToggle").onclick = ()=>{
    showAllThemes = !showAllThemes;
    renderFocus();
  };

  focusOptions($("mainTheme"), "自动候选", names, manual ? focusMain : "");
  $("mainTheme").onchange = event=>{
    focusMain = event.target.value;
    showAllThemes = false;
    saveFocus();
    selectTheme(initialFocus() || theme);
  };
  $("branchControl").hidden = !manual;
  if (manual) {
    const available = names.filter(name=>!chosen.includes(name));
    focusOptions($("addBranch"), available.length ? "＋ 添加分支" : "已全部添加", available);
    $("addBranch").disabled = !available.length;
    $("addBranch").onchange = event=>{
      const name = event.target.value;
      if (!name) return;
      if (!focusBranches.has(focusMain)) focusBranches.set(focusMain, new Set());
      focusBranches.get(focusMain).add(name);
      showAllThemes = false;
      saveFocus();
      selectTheme(name);
    };
  }
  $("branchTags").replaceChildren(...(manual ? chosen.slice(1) : []).map(name=>{
    const button = el("button", name+" ×");
    button.title = "移除分支 "+name;
    button.setAttribute("aria-label", button.title);
    button.onclick = ()=>{
      focusBranches.get(focusMain).delete(name);
      saveFocus();
      if (theme === name) selectTheme(focusMain);
      else renderFocus();
    };
    return button;
  }));
  const lines=mainLines(ranks);
  put("focusRule", manual ? "个人关注 · 当前分组" : "观察前二 · 超额、广度、量能");
  renderRelay();
  $("relay").hidden=showAllThemes;
  $("ranks").classList.toggle("compact",!showAllThemes);

  const matrixRows = $("rotationTable").querySelectorAll("tbody tr");
  ranks.forEach(({group,rs5,rs10,ratio}, i)=>{
    const row = $("ranks").children[i];
    const hide = !showAllThemes && !visible.has(group);
    row.hidden = matrixRows[i].hidden = hide;
    const caption = row.querySelector("small");
    if (!caption.dataset.coverage) caption.dataset.coverage = caption.textContent;
    row.style.order=showAllThemes?"":String(chosen.includes(group)?chosen.indexOf(group):chosen.length);
    const role = group===focusMain && manual ? "主线" : chosen.includes(group) ? (manual ? "分支" : (lines.find(l=>l.group===group)?.strong?"主线候选":"观察")) : "当前查看";
    caption.textContent = showAllThemes ? caption.dataset.coverage : role+" · "+caption.dataset.coverage;
    const evidence = "5 / 10日超额 "+fmt(rs5,1)+" / "+fmt(rs10,1)+" pp · 额比 "+fmt(ratio)+"×";
    row.title = group+" · "+evidence;
    row.querySelector(".focus-evidence")?.remove();
    if (!showAllThemes && !hide) row.append(el("small",evidence,"focus-evidence"));
  });
}
