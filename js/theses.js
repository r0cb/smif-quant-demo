(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-theses");
  const TAX = window.SMIF_TAXONOMY;
  const COMPONENTS = TAX.components.map((c) => c.name);
  const DRAFT = "smifdemo.theses.draft.v1";
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const emptyDoc = () => ({ format: "SMIF theses v1", saved: null, stocks: {} });
  const NS = "http://www.w3.org/2000/svg";
  const LEVEL_NAMES = ["Overview", "Drivers", "Outcomes", "Detail"];
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still\b/.test(location.search);
  let saved = clone(S.data.theses && S.data.theses.stocks ? S.data.theses : emptyDoc());
  let doc = clone(saved);
  let dirty = false, current = null, server, fetched = false;
  let bases = {};
  let selected = null;
  let editCatalysts = false, catsOpen = false, menuOpen = false;
  let tview = "map";
  const FACTS_KEY = "smifdemo.theses.facts";
  let factsOpen = (() => {
    try {
      return localStorage.getItem(FACTS_KEY) !== "0";
    } catch {
      return true;
    }
  })();
  try {
    const d = null;
    if (d && d.doc && d.doc.stocks) {
      doc = d.doc;
      bases = d.bases || {};
      dirty = true;
      setTimeout(() => toast("warn", `Unsaved changes from ${d.at} were restored. Save them, or Discard (⚙ menu).`), 400);
    }
  } catch (e) {
  }
  let draftTimer;
  const version = (ric) => saved.updated?.[ric]?.v || 0;
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  function storeDraft() {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({ doc, bases, at: (/* @__PURE__ */ new Date()).toLocaleString("en-AU") }));
    } catch (e) {
    }
  }
  function changed(ric = current) {
    if (S.DEMO) {
      S.demoNote();
      doc = clone(saved);
      bases = {};
      dirty = false;
      render();
      return;
    }
    dirty = true;
    if (ric && !(ric in bases)) bases[ric] = version(ric);
    clearTimeout(draftTimer);
    draftTimer = setTimeout(storeDraft, 300);
    refreshChrome();
  }
  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT);
    } catch (e) {
    }
  };
  const edited = () => Object.keys(bases).filter((r) => !same(doc.stocks[r], saved.stocks?.[r]));
  function followSaved() {
    for (const r of /* @__PURE__ */ new Set([...Object.keys(doc.stocks), ...Object.keys(saved.stocks || {})])) {
      if (r in bases) continue;
      if (saved.stocks?.[r]) doc.stocks[r] = clone(saved.stocks[r]);
      else delete doc.stocks[r];
    }
    doc.updated = clone(saved.updated || {});
    doc.saved = saved.saved;
    Object.keys(bases).forEach((r) => {
      if (same(doc.stocks[r], saved.stocks?.[r])) delete bases[r];
    });
    dirty = Object.keys(bases).length > 0;
    if (dirty) storeDraft();
    else clearDraft();
    S.data.theses = clone(saved);
  }
  async function fetchLatest() {
    fetched = true;
    const b = await S.backend();
    server = b.mode === "file" ? null : b.mode;
    if (server) {
      try {
        const j = await S.api("/api/theses");
        if (j.stocks) {
          saved = j;
          followSaved();
        }
      } catch (e) {
        toast("err", e.message);
      }
    }
    if (S.current === "theses") render();
  }
  async function post(ric, force) {
    return S.api("/api/theses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ric, theses: doc.stocks[ric] || [], base: bases[ric] ?? version(ric), by: S.userName(), force: !!force })
    });
  }
  async function save() {
    menuOpen = false;
    if (!server) {
      download();
      saved = clone(doc);
      bases = {};
      dirty = false;
      clearDraft();
      toast("ok", "Downloaded theses.json. Put it in the dashboard's inputs folder (replacing the old one) so everyone gets it with the next update.");
      return refreshChrome();
    }
    const todo = edited();
    if (!todo.length) {
      bases = {};
      dirty = false;
      clearDraft();
      refreshChrome();
      return toast("ok", "Nothing to save: no changes.");
    }
    if (!S.userName()) return toast("err", "Add your name (asked when you save) so the team can see who saved what.");
    const done = [], conflicts = [], errors = [];
    for (const ric of todo) {
      let j;
      try {
        j = await post(ric);
      } catch (e) {
        errors.push(e.message);
        break;
      }
      if (j.conflict) {
        conflicts.push(j);
        continue;
      }
      if (!j.ok) {
        errors.push(`${tickerOf(ric)}: ${j.error || "not saved."}`);
        continue;
      }
      saved = j.doc;
      delete bases[ric];
      done.push(tickerOf(ric));
    }
    followSaved();
    render();
    if (errors.length) toast("err", errors.join(" ") + (done.length ? ` (Saved: ${done.join(", ")}.)` : " Nothing was saved; your edits are kept in this browser."));
    else if (done.length) toast("ok", `Saved ${done.join(", ")} ${server === "cloud" ? "for the fund" : "to inputs/theses.json"} at ${saved.saved}.`);
    if (conflicts.length) setTimeout(() => resolve(conflicts), done.length || errors.length ? 2500 : 0);
  }
  function resolve(conflicts) {
    const c = conflicts[0], ric = c.ric, rest = conflicts.slice(1);
    const next = () => rest.length ? resolve(rest) : null;
    toast("warn", `${tickerOf(ric)} was saved by ${c.by || "someone"} at ${c.at || "?"} after you started editing it. Keep their version, or save yours over it?`, [
      ["Use theirs", async () => {
        if (c.theirs?.length) doc.stocks[ric] = clone(c.theirs);
        else delete doc.stocks[ric];
        delete bases[ric];
        await fetchLatest();
        render();
        toast("ok", `${tickerOf(ric)}: showing ${c.by || "their"} version.`);
        next();
      }],
      ["Keep mine", async () => {
        try {
          const j = await post(ric, true);
          if (!j.ok) return toast("err", j.error || "Not saved.");
          saved = j.doc;
          delete bases[ric];
          followSaved();
          render();
          toast("ok", `Saved your version of ${tickerOf(ric)} at ${saved.saved}.`);
          next();
        } catch (e) {
          toast("err", e.message);
        }
      }]
    ]);
  }
  function download() {
    const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), download: "theses.json" });
    document.body.append(a);
    a.click();
    a.remove();
  }
  function loadFile(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result);
        if (!j || typeof j.stocks !== "object") throw new Error("no 'stocks' section");
        doc = j;
        doc.stocks = doc.stocks || {};
        for (const r2 of /* @__PURE__ */ new Set([...Object.keys(doc.stocks), ...Object.keys(saved.stocks || {})]))
          if (!same(doc.stocks[r2], saved.stocks?.[r2]) && !(r2 in bases)) bases[r2] = version(r2);
        changed(null);
        render();
        toast("ok", `Loaded ${file.name}. Check it, then Save.`);
      } catch (e) {
        toast("err", `${file.name} isn't a theses file (${e.message}).`);
      }
    };
    r.readAsText(file);
  }
  const theses = (ric) => doc.stocks[ric] || [];
  const tickerOf = (ric) => S.byRic.get(ric)?.ticker || ric.split(".")[0];
  const uid = (p) => p + Math.random().toString(36).slice(2, 8);
  const newDriver = () => ({ id: uid("d"), short: "", text: "", effect: "", component: "", side: "", type: "", mispricing: "", factor: "", sign: "" });
  const newThesis = () => ({
    id: uid("t"),
    title: "",
    role: "",
    analyst: "",
    date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
    returns: {},
    mispricing: { type: "", text: "" },
    drivers: [],
    checkpoints: []
  });
  const fmtRet = (v) => (v > 0 ? "+" : "") + v.toFixed(1).replace("-", "−") + "% a year";
  const shortOf = (d) => d.short || (d.text || "New driver").split(/\s+/).slice(0, 5).join(" ") + ((d.text || "").split(/\s+/).length > 5 ? "…" : "");
  const FACTORS = [
    ...S.data.settings.macro_factors.map((f) => [f, S.data.settings.macro_names[f]]),
    ...S.data.settings.style_factors.filter((f) => f !== "Market").map((f) => [f, S.data.settings.style_names[f]])
  ];
  const findT = (id) => theses(current).find((t) => t.id === id);
  function factorNote(s, d) {
    if (!d.factor || !s) return null;
    const model = s.macro?.beta && d.factor in s.macro.beta ? "macro" : s.style?.beta && d.factor in s.style.beta ? "style" : null;
    const name = S.data.settings.macro_names[d.factor] || S.data.settings.style_names[d.factor] || d.factor;
    if (!model) return `Market data: no ${name} exposure measured for this stock.`;
    const m = s[model], beta = m.beta[d.factor], p = m.p[d.factor], stable = m.stable?.[d.factor];
    const windows = S.data.meta[model + "_stability_windows"] || 5;
    const need = Math.ceil(S.data.settings.macro_reliable_stable_share * windows);
    const detail = `β ${S.fmt(beta)}, p ${S.fmt(p, 2, false)}, clear in ${stable ?? "–"} of ${windows} windows`;
    if (!(p < S.data.settings.macro_reliable_p && stable >= need)) return `Market data: no reliable link to ${name} (${detail}).`;
    const agrees = Math.sign(beta) === (String(d.sign).trim() === "-" ? -1 : 1);
    return `Market data ${agrees ? "agrees" : "disagrees"}: the stock moves ${beta > 0 ? "with" : "against"} ${name} (${detail}).`;
  }
  function select(options, value, onChange, label, blank = "–") {
    const e = S.el(
      "select",
      { "aria-label": label, "data-key": label },
      S.el("option", { value: "", text: blank }),
      ...options.map((o) => S.el("option", { value: o, text: o }))
    );
    e.value = value || "";
    if (S.DEMO) e.disabled = true;
    e.addEventListener("change", () => onChange(e.value));
    return e;
  }
  function textInput(value, onInput, attrs = {}) {
    const tag = attrs.rows ? "textarea" : "input";
    const e = S.el(tag, { ...attrs, ...tag === "input" ? { type: attrs.type || "text" } : {} });
    e.value = value ?? "";
    if (S.DEMO) e.readOnly = true;
    const grow = () => {
      if (tag === "textarea") {
        e.style.height = "auto";
        e.style.height = e.scrollHeight + 2 + "px";
      }
    };
    e.addEventListener("input", () => {
      onInput(e.value);
      grow();
    });
    setTimeout(grow, 0);
    return e;
  }
  const field = (label, el) => S.el("label", { class: "ins-field" }, S.el("span", { class: "ins-label", text: label }), el);
  let toastEl, toastTimer;
  function toast(kind, text, actions) {
    if (!toastEl) return;
    toastEl.className = "th-toast th-ui msg " + kind;
    toastEl.replaceChildren(S.el("span", { text }));
    clearTimeout(toastTimer);
    if (actions?.length) {
      toastEl.append(S.el("span", { class: "th-toast-actions" }, ...actions.map(([label, fn], i) => S.el("button", { class: "btn" + (i ? "" : " primary"), text: label, onclick: () => {
        toastEl.hidden = true;
        fn();
      } }))));
    } else toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 7e3);
    toastEl.hidden = false;
  }
  let mapEl, canvasEl, linksSvg, inspectorEl, levelBtns, zoomer, titleEl, rightEl, catsEl, catsBtn, helpEl, newBtn, pageBtn;
  let animOn = false;
  let layout = null, level = 0, programmatic = false, lastPointer = null;
  function render() {
    if (!fetched) fetchLatest();
    const key = decodeURIComponent(String(S.tabs.theses?.sub || "fund"));
    if (/\/dcf$/i.test(key)) {
      tview = "dcf";
      setCurrent(ricFromKey(key) || current || defaultStock());
    } else {
      tview = "map";
      setCurrent(/^(home|fund)$/i.test(key) ? null : ricFromKey(key));
    }
    if (tview === "dcf" && !current) tview = "map";
    if (S.tabs.theses) S.tabs.theses.sub = subKey();
    panel.classList.toggle("full", tview === "map");
    if (tview === "dcf") return renderDcfPage();
    renderCanvas();
  }
  function renderCanvas() {
    mapEl = S.el("div", { class: "th-map full", tabindex: 0, "aria-label": "Theses: click a stock to grow its thesis tree. Arrow keys move the view, + and − zoom, 0 fits it, Escape steps back; Tab moves between boxes, Enter opens or edits one" });
    canvasEl = S.el("div", { class: "th-canvas" });
    linksSvg = document.createElementNS(NS, "svg");
    linksSvg.setAttribute("class", "th-links");
    canvasEl.append(linksSvg);
    levelBtns = S.el(
      "div",
      { class: "seg th-levels", role: "group", "aria-label": "How far the tree grows" },
      ...LEVEL_NAMES.map((t, i) => S.el("button", { "aria-pressed": "false", text: t, title: `Grow the tree to the ${t} level`, onclick: () => goLevel(i) }))
    );
    titleEl = S.el("div", { class: "th-title" });
    newBtn = S.el("button", { class: "btn primary", text: "+ New thesis", onclick: addThesis });
    pageBtn = S.el("button", {
      class: "btn",
      text: "Stock page ↗",
      title: "Open this stock's full page: valuation, returns, earnings, quality and factors",
      onclick: () => S.openStockPage && current && S.openStockPage(current)
    });
    const tl = S.el("div", { class: "th-ui th-tl" }, titleEl, S.el(
      "div",
      { class: "th-tools" },
      levelBtns,
      S.el(
        "div",
        { class: "seg th-zooms", role: "group", "aria-label": "Zoom" },
        S.el("button", { text: "−", title: "Zoom out (− key)", "aria-label": "Zoom out", onclick: () => zoomBy(1 / ZOOM_STEP) }),
        S.el("button", { text: "Fit", title: "Fit the view (0 key)", onclick: () => frame(true) }),
        S.el("button", { text: "+", title: "Zoom in (+ key)", "aria-label": "Zoom in", onclick: () => zoomBy(ZOOM_STEP) })
      ),
      newBtn,
      pageBtn
    ));
    rightEl = S.el("div", { class: "th-ui th-tr" });
    catsBtn = S.el("button", { class: "btn th-cats-btn", onclick: () => {
      catsOpen = !catsOpen;
      drawCatalysts();
    } });
    catsEl = S.el("section", { class: "th-ui th-cats-drawer card" });
    helpEl = S.el(
      "div",
      { class: "th-ui th-help card", hidden: true },
      S.el("h3", { text: "How to read and edit the theses" }),
      S.el("p", { text: "Every stock sits on the map by sector (the fund's sector teams). Click a sector's name to zoom to it; click a stock to grow its thesis tree. Opening another stock folds the one before. Escape, a click on the empty map, or the path at the top steps back." }),
      S.el("p", { text: "The tree reads left to right: each thesis, its drivers, what each driver leads to, and which part of the shareholder's return it argues for (EPS growth, dividend yield or the multiple), then their sum. Overview, Drivers, Outcomes and Detail choose how far it grows." }),
      S.el("p", { text: "Click any box in the tree to edit it in the side panel. A driver has a short name, the driver itself, its outcome and four labels; the panel suggests labels from the words you type. Return contributions (% a year) are optional." }),
      S.el("p", { text: "Catalysts (bottom) list what must hold and what would break each thesis, by date. Edits stay in this browser until you Save (⚙ menu). Save shares each changed stock with the fund, with your name. If someone else saved the same stock after you started editing it, you choose whose version to keep." }),
      S.el("button", { class: "btn", text: "Close", onclick: () => {
        helpEl.hidden = true;
      } })
    );
    toastEl = S.el("div", { class: "th-toast th-ui", hidden: true });
    inspectorEl = S.el("aside", { class: "th-inspector th-ui", "aria-label": "Edit" });
    mapEl.append(canvasEl, tl, rightEl, S.el("div", { class: "th-bottom th-ui" }, catsBtn), catsEl, helpEl, toastEl, inspectorEl);
    panel.replaceChildren(S.el("div", { class: "th-mapview" }, S.el("div", { class: "th-zone" }, mapEl)));
    setupZoom();
    drawPortfolio();
    refreshChrome();
    drawMap(true);
    renderInspector();
    drawCatalysts();
    frame(false);
    requestAnimationFrame(() => {
      if (mapEl.isConnected) frame(false);
    });
    const lv = /[?&]level=(\d)/.exec(location.search);
    if (lv && !opened && current) {
      opened = true;
      goLevel(+lv[1], false);
    }
  }
  let opened = false;
  const CONS = S.data.views || null;
  const weightOf = (ric) => S.isHeld(ric) ? S.fundWeight(ric) : 0;
  const byWeight = (a, b) => weightOf(b) - weightOf(a) || tickerOf(a).localeCompare(tickerOf(b));
  const byTicker = (a, b) => tickerOf(a).localeCompare(tickerOf(b));
  const signCls = (v) => S.isNum(v) ? v > 0 ? " pos" : v < 0 ? " neg" : "" : "";
  const teamOf = (ric) => CONS?.stocks?.[ric]?.team ? S.teamName(CONS.stocks[ric].team) : S.teamOf(S.byRic.get(ric));
  function stockOrder() {
    const held = S.held().map((s) => s.ric).sort(byWeight);
    const cond = Object.entries(CONS?.stocks || {}).filter(([r, b]) => b?.conditional && !S.isHeld(r) && S.byRic.has(r)).map(([r]) => r).sort(byTicker);
    const others = Object.keys(doc.stocks).filter((r) => !S.isHeld(r) && !cond.includes(r) && theses(r).length).sort(byTicker);
    if (current && !held.includes(current) && !cond.includes(current) && !others.includes(current)) others.push(current);
    return { held, cond, others, all: [...held, ...cond, ...others] };
  }
  function defaultStock() {
    const held = S.held().map((s) => s.ric).sort(byWeight);
    return held.find((r) => theses(r).length) || held[0] || Object.keys(doc.stocks)[0] || S.data.universe[0]?.ric || null;
  }
  function setCurrent(ric) {
    if (ric === current) return;
    current = ric || null;
    selected = null;
    editCatalysts = false;
    catsOpen = false;
    if (current) focusSector = teamOf(current);
  }
  const subKey = () => tview === "dcf" ? tickerOf(current) + "/dcf" : current ? tickerOf(current) : "fund";
  function go(v, ric = current, push = true) {
    const inPlace = v === "map" && tview === "map" && mapEl?.isConnected && S.current === "theses";
    if (!inPlace) setCurrent(ric);
    tview = v;
    const key = inPlace ? ric ? tickerOf(ric) : "fund" : subKey();
    if (S.tabs.theses) S.tabs.theses.sub = key;
    const h = "#theses/" + encodeURIComponent(key);
    if (S.current === "theses" && location.hash !== h) history[push ? "pushState" : "replaceState"](null, "", location.search + h);
    if (inPlace) openTree(ric);
    else render();
    S.refreshSubs();
  }
  const openStock = (ric, push = true) => go("map", ric, push);
  const COLW = 214, BOXH = 62, BOXGAP = 10, HEADH = 46, COLGAP = 44, ROWGAP = 60, ORIGIN = 36, TREE_GAP = 96;
  let plan = null, focusSector = null;
  function sectorGroups() {
    const { held, cond, others } = stockOrder();
    const groups = [...S.TEAMS.map(([t]) => t), "Other"].map((team) => ({ team, rics: [...held, ...cond].filter((r) => teamOf(r) === team) })).filter((g) => g.rics.length);
    if (others.length) groups.push({ team: "Other stocks", rics: others });
    return groups;
  }
  function portfolioPlan() {
    const groups = sectorGroups();
    const perRow = Math.max(1, Math.min(4, groups.length));
    const cols = [];
    let rowY = ORIGIN;
    for (let i = 0; i < groups.length; i += perRow) {
      let rowH = 0;
      groups.slice(i, i + perRow).forEach((g, j) => {
        const x = ORIGIN + j * (COLW + COLGAP);
        const items = g.rics.map((ric, k) => ({ ric, x, y: rowY + HEADH + k * (BOXH + BOXGAP) }));
        const h = HEADH + g.rics.length * (BOXH + BOXGAP) - BOXGAP;
        cols.push({ team: g.team, x, y: rowY, w: COLW, h, items });
        rowH = Math.max(rowH, h);
      });
      rowY += rowH + ROWGAP;
    }
    return { cols, w: ORIGIN * 2 + perRow * (COLW + COLGAP) - COLGAP, h: rowY - ROWGAP + ORIGIN };
  }
  const stockItem = (ric) => plan?.cols.flatMap((c) => c.items).find((i) => i.ric === ric) || null;
  const colOf = (ric) => plan?.cols.find((c) => c.items.some((i) => i.ric === ric)) || null;
  function drawPortfolio() {
    canvasEl.querySelectorAll(".pnode, .psec").forEach((n) => n.remove());
    plan = portfolioPlan();
    const open = current ? colOf(current) : null;
    canvasEl.classList.toggle("focus", !!current);
    plan.cols.forEach((c) => {
      const faded = !!open && c !== open;
      const w = d3.sum(c.items, (i) => weightOf(i.ric));
      canvasEl.append(S.el(
        "button",
        {
          class: "psec" + (faded ? " faded" : "") + (!current && focusSector === c.team ? " on" : ""),
          style: `left:${c.x}px;top:${c.y}px;width:${c.w}px`,
          tabindex: faded ? -1 : 0,
          title: `Zoom to ${c.team}`,
          onclick: (e) => {
            e.stopPropagation();
            focusOn(c.team);
          }
        },
        S.el("span", { text: c.team.replace(/ and /g, " & ") }),
        S.el("span", { class: "n", text: `${c.items.length}${w ? " · " + S.pct(w, 0) : ""}` })
      ));
      c.items.forEach((it) => {
        const ric = it.ric, b = CONS?.stocks?.[ric], n = theses(ric).length, up = b?.to_target;
        const fl = S.dcf ? S.dcf.of(ric).flags.length : 0, cond = b?.conditional && !S.isHeld(ric);
        const facts = [S.isHeld(ric) ? S.pct(weightOf(ric), 1) : cond ? "conditional buy" : "not held", n ? `● ${n} ${n > 1 ? "theses" : "thesis"}` : "no map yet"];
        canvasEl.append(S.el(
          "button",
          {
            class: "pnode" + (ric === current ? " open" : "") + (faded ? " faded" : "") + (cond ? " cond" : "") + (n ? " has" : ""),
            style: `left:${it.x}px;top:${it.y}px;width:${COLW}px;height:${BOXH}px`,
            tabindex: faded ? -1 : 0,
            "aria-pressed": String(ric === current),
            title: `${tickerOf(ric)} · ${S.byRic.get(ric)?.name || ""}
${ric === current ? "Click to fold its tree" : "Click to grow its thesis tree"}` + (fl ? `
⚑ ${fl} DCF challenge${fl > 1 ? "s" : ""}` : ""),
            onclick: (e) => {
              e.stopPropagation();
              go("map", ric === current ? null : ric);
            }
          },
          S.el("span", { class: "pk-row" }, S.el("b", { text: tickerOf(ric) }), S.el("span", { class: "pu" + signCls(up), text: S.isNum(up) ? S.consPct(up) : "" })),
          S.el("span", { class: "ps" }, facts.join(" · "), fl ? S.el("span", { class: "pf", text: `  ⚑ ${fl}` }) : null)
        ));
      });
    });
  }
  function mapOffset(L = level) {
    const it = current ? stockItem(current) : null;
    if (!it || !layout) return { x: 0, y: 0 };
    return { x: it.x + COLW + TREE_GAP, y: it.y + BOXH / 2 - layout.dims[L].h / 2 };
  }
  function frameBox(x0, y0, x1, y1, animate = true, beside = false) {
    if (!zoomer || !mapEl?.isConnected) return;
    const vw = mapEl.clientWidth - (selected ? 380 : 0), vh = mapEl.clientHeight, TOP = topSpace(), PAD = 40;
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const below = { left: 0, top: TOP, width: vw, height: vh - TOP - BOTTOM };
    const tl = mapEl.querySelector(".th-tl"), right = tl ? tl.offsetLeft + tl.offsetWidth + 16 : 0;
    const side = { left: right, top: 16, width: vw - right, height: vh - 16 - BOTTOM };
    const kOf = (r2) => Math.max(0.15, Math.min(1.25, (r2.width - PAD * 2) / w, (r2.height - PAD) / h));
    const r = beside && kOf(side) > kOf(below) ? side : below, k = kOf(r);
    const t = d3.zoomIdentity.translate(r.left + (r.width - w * k) / 2 - x0 * k, r.top + Math.max(0, (r.height - h * k) / 2) - y0 * k).scale(k);
    programmatic = true;
    if (!animate || still()) {
      d3.select(mapEl).call(zoomer.transform, t);
      programmatic = false;
      return;
    }
    d3.select(mapEl).transition().duration(700).ease(d3.easeCubicInOut).call(zoomer.transform, t).on("end interrupt", () => {
      programmatic = false;
    });
  }
  function frame(animate = true) {
    if (!plan) return;
    if (current && layout) {
      const col = colOf(current), o = mapOffset(level), d = layout.dims[level];
      if (col) return frameBox(col.x - 10, Math.min(col.y, o.y), o.x + d.w, Math.max(col.y + col.h, o.y + d.h), animate);
    }
    const c = focusSector && plan.cols.find((x) => x.team === focusSector);
    if (c) return frameBox(c.x - 20, c.y - 10, c.x + c.w + 20, c.y + c.h + 10, animate, true);
    frameBox(0, 0, plan.w, plan.h, animate, true);
  }
  function openTree(ric) {
    if (ric !== current) {
      setCurrent(ric);
      level = 0;
    }
    if (!ric && S.tabs.theses) S.tabs.theses.sub = "fund";
    drawPortfolio();
    drawMap(true);
    refreshChrome();
    renderInspector();
    drawCatalysts();
    frame(true);
  }
  function focusOn(team) {
    const again = !current && focusSector === team;
    focusSector = again ? null : team;
    if (current) return go("map", null);
    drawPortfolio();
    refreshChrome();
    frame(true);
  }
  function stepBack() {
    if (selected) {
      selected = null;
      markSelected();
      renderInspector();
      return;
    }
    if (current) return go("map", null);
    if (focusSector) {
      focusSector = null;
      drawPortfolio();
      refreshChrome();
      frame(true);
    }
  }
  let dcfBox = null;
  function renderDcfPage() {
    const s = S.byRic.get(current), list = theses(current);
    const totals = Object.fromEntries(COMPONENTS.map((c) => [c, d3.sum(list, (t) => +(t.returns?.[c] || 0))]));
    const [target, note] = returnRows(current, totals);
    toastEl = S.el("div", { class: "th-toast msg", hidden: true });
    dcfBox = S.el("div", { class: "th-dcfbody" });
    panel.replaceChildren(S.el(
      "div",
      { class: "page wide th-dcfpage" },
      dcfRail(),
      S.el(
        "div",
        { class: "th-dcfmain" },
        S.el(
          "div",
          { class: "th-dcfhead" },
          S.el("div", {}, S.el("span", { class: "tk-big", text: tickerOf(current) }), S.el("span", { class: "tk-name", text: s?.name || current })),
          S.el("div", { class: "tk-meta", text: `${s?.sector || ""}${S.isHeld(current) ? ` · weight ${S.pct(S.fundWeight(current), 1)}` : " · not held"}` }),
          target,
          note
        ),
        toastEl,
        dcfBox
      )
    ));
    panel.querySelector(".th-rail .on")?.scrollIntoView({ block: "nearest" });
    drawDcfPage();
  }
  function dcfRail() {
    const groups = sectorGroups(), all = groups.flatMap((g) => g.rics);
    const mark = (ric) => {
      const c = S.dcf ? S.dcf.of(ric) : null;
      return c?.flags.length ? S.el("span", { class: "rf", text: `⚑ ${c.flags.length}` }) : c?.entered ? S.el("span", { class: "re", text: "●", title: "DCF numbers entered" }) : null;
    };
    const move = (e, ric) => {
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = all[(all.indexOf(ric) + d + all.length) % all.length];
      go("dcf", next);
      panel.querySelector(`.th-rail [data-ric="${CSS.escape(next)}"]`)?.focus();
    };
    return S.el("nav", { class: "th-rail", "aria-label": "Stocks" }, ...groups.flatMap((g) => [
      S.el("div", { class: "th-rail-head", text: g.team.replace(/ and /g, " & ") }),
      ...g.rics.map((ric) => {
        const cond = CONS?.stocks?.[ric]?.conditional && !S.isHeld(ric);
        return S.el("button", {
          class: "th-rail-item" + (ric === current ? " on" : "") + (cond ? " cond" : ""),
          "data-ric": ric,
          "aria-current": ric === current ? "true" : null,
          title: `${S.byRic.get(ric)?.name || ""}${cond ? " (conditional buy)" : ""}`,
          onclick: () => go("dcf", ric),
          onkeydown: (e) => move(e, ric)
        }, S.el("b", { text: tickerOf(ric) }), mark(ric));
      })
    ]));
  }
  function drawDcfPage() {
    if (!dcfBox?.isConnected || !S.dcf || !current) return;
    const fk = document.activeElement?.dataset?.fk;
    dcfBox.replaceChildren(...S.dcf.panel(current, { toast }));
    S.dcf.layout(dcfBox);
    if (fk) dcfBox.querySelector(`[data-fk="${fk}"]`)?.focus();
  }
  function returnRows(ric, totals) {
    const b = CONS?.stocks?.[ric], own = S.data.consensus?.[ric];
    const chip = (label, value, extra = {}) => S.el(
      "span",
      { class: "chip-num" + (extra.cls ? " " + extra.cls : ""), title: extra.title || null },
      `${label} `,
      S.el("b", { class: extra.v != null ? signCls(extra.v).trim() || null : null, text: value }),
      extra.after || ""
    );
    const row = (label, sub, ...chips) => S.el(
      "div",
      { class: "th-rrow" },
      S.el("span", { class: "th-rlabel", title: `${label}: ${sub}` }, S.el("b", { text: label }), S.el("span", { text: sub })),
      ...chips.filter(Boolean)
    );
    const consTp = b?.cons_tp ?? own?.tp, consUp = b ? b.cons_to_target : own?.up;
    const target = row(
      "Target price",
      "price return",
      b?.target ? chip(
        b.target_from === "consensus" ? "Fund target (consensus)" : "Fund target",
        S.consPct(b.to_target),
        {
          after: ` to A$${b.target.toFixed(2)}`,
          cls: b.target_from === "consensus" ? "cons" : "",
          v: b.to_target,
          title: b.target_from === "consensus" ? `Consensus, because of ${b.why || "no team target"} (the fund's rule)` : "The sector team's target price"
        }
      ) : chip("Fund target", "none"),
      consTp && b?.target_from !== "consensus" ? chip("Consensus", S.isNum(consUp) ? S.consPct(consUp) : "–", { after: ` to A$${consTp.toFixed(2)}`, title: "Mean broker target price", v: consUp }) : null,
      b ? chip("Conviction", b.conviction > 0 ? b.conviction.toFixed(2) : "not set", { title: "Uncertainty confidence, 0 to 1, on the cover sheet" }) : null,
      b?.conditional && !S.isHeld(ric) ? S.el("span", { class: "chip-num cond", title: "Pitched, not yet bought: the fund buys only at the conditional entry price", text: "Conditional buy · not held" }) : null
    );
    const day = (d) => (/* @__PURE__ */ new Date(d + "T00:00")).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
    const who = [b?.editor ? `edited by ${b.editor}` : b?.edited ? "edited" : null, b?.edited ? `on ${day(b.edited)}` : null].filter(Boolean).join(" ");
    const meta = [who, b?.revision ? `review by ${day(b.revision)}` : null, b?.target_from === "consensus" && b?.why ? `using consensus: ${b.why}` : null].filter(Boolean).join(" · ");
    const note = b && (b.notes || meta) ? S.el(
      "div",
      {
        class: "th-tnote",
        title: [b.notes, meta].filter(Boolean).join("\n") + "\n(click to show it all)",
        onclick: (e) => e.currentTarget.classList.toggle("full")
      },
      b.notes ? S.el("span", { class: "th-tnote-text", text: b.notes }) : null,
      meta ? S.el("span", { class: "th-tnote-meta", text: meta }) : null
    ) : null;
    const parts = COMPONENTS.filter((c) => totals[c]);
    const argue = row(
      "Our theses argue",
      "a year",
      ...parts.length ? [
        ...parts.map((c) => chip(c, fmtRet(totals[c]).replace(" a year", ""))),
        S.el(
          "span",
          { class: "chip-num total", title: "A simple sum of the theses' contributions. An IRR (e.g. a pitch's 15.6%) also compounds, so it differs a little." },
          "= ",
          S.el("b", { text: fmtRet(d3.sum(parts, (c) => totals[c])) })
        )
      ] : [S.el("span", { class: "note", text: theses(ric).length ? "no return contributions entered yet" : "no map yet" })]
    );
    const dcf = S.dcf ? S.dcf.row(ric, () => go("dcf", ric)) : null;
    return [target, note, argue, dcf];
  }
  function refreshChrome() {
    if (!titleEl) return;
    const s = current && S.byRic.get(current), list = current ? theses(current) : [];
    const totals = Object.fromEntries(COMPONENTS.map((c) => [c, d3.sum(list, (t) => +(t.returns?.[c] || 0))]));
    if (current) {
      const b = CONS?.stocks?.[current], parts = COMPONENTS.filter((c) => totals[c]), nf = S.dcf ? S.dcf.of(current).flags.length : 0;
      const mini = factsOpen ? null : [
        b?.target ? `target ${S.consPct(b.to_target)}` : null,
        parts.length ? `theses ${fmtRet(d3.sum(parts, (c) => totals[c]))}` : null,
        nf ? `⚑ ${nf} DCF` : null
      ].filter(Boolean).join(" · ");
      const where = crumbs(S.el("button", { class: "th-tk", title: "Frame this tree", onclick: () => frame(true) }, S.el("span", { class: "tk-big", text: tickerOf(current) })));
      where.append(...[
        S.el("span", { class: "tk-name", text: s?.name || current }),
        S.el("span", { class: "tk-meta", text: `${s?.sector || ""}${S.isHeld(current) ? ` · weight ${S.pct(S.fundWeight(current), 1)}` : " · not held"} · ${list.length} ${list.length === 1 ? "thesis" : "theses"}` }),
        mini ? S.el("span", { class: "tk-mini", text: mini }) : null,
        S.el("button", {
          class: "th-fold",
          "aria-expanded": String(factsOpen),
          text: factsOpen ? "▴ Hide" : "▾ Key facts",
          title: factsOpen ? "Hide the key facts (target, returns, DCF): more room for the tree" : "Show the key facts: target price, what our theses argue, DCF assumptions",
          onclick: () => {
            factsOpen = !factsOpen;
            try {
              localStorage.setItem(FACTS_KEY, factsOpen ? "1" : "0");
            } catch {
            }
            refreshChrome();
            frame(true);
          }
        })
      ].filter(Boolean));
      titleEl.replaceChildren(...[where, ...factsOpen ? returnRows(current, totals) : []].filter(Boolean));
    } else {
      const { held } = stockOrder(), mapped = held.filter((r) => theses(r).length).length;
      const flags = S.dcf ? d3.sum(held, (r) => S.dcf.of(r).flags.length) : 0;
      const col = focusSector && plan?.cols.find((c) => c.team === focusSector);
      titleEl.replaceChildren(
        crumbs(),
        S.el(
          "div",
          {},
          S.el("span", { class: "tk-big", text: col ? col.team : "Theses" }),
          S.el("span", { class: "tk-name", text: col ? `${col.items.length} stock${col.items.length === 1 ? "" : "s"}` : "every holding, by sector" })
        ),
        S.el("div", { class: "tk-meta", text: `${mapped} of ${held.length} holdings have a thesis · ${flags} DCF challenge${flags === 1 ? "" : "s"}` }),
        S.el("p", { class: "note th-hint", text: "Click a stock to grow its thesis tree; click a sector's name to zoom in." })
      );
    }
    [levelBtns, newBtn, pageBtn, catsBtn].forEach((b) => {
      if (b) b.hidden = !current;
    });
    titleEl.closest(".th-tl")?.classList.toggle("narrow", !current);
    titleEl.closest(".th-tl")?.classList.toggle("open", !!current);
    const file = S.el("input", { type: "file", accept: ".json,application/json", hidden: true });
    file.addEventListener("change", () => file.files[0] && loadFile(file.files[0]));
    const menu = S.el(
      "div",
      { class: "th-menu card", hidden: !menuOpen },
      S.el("div", { class: "th-menu-status" + (dirty ? " unsaved" : ""), text: dirty ? "● Unsaved changes" : doc.saved ? `Saved ${doc.saved}` : "Nothing saved yet" }),
      S.el("button", { class: "btn" + (dirty ? " primary" : ""), text: server === "cloud" ? "Save for the fund" : server ? "Save to inputs/theses.json" : "Save (download theses.json)", onclick: save }),
      dirty ? S.el("button", { class: "btn", text: "Discard unsaved changes", onclick: () => {
        if (!confirm("Discard every unsaved change to the theses?")) return;
        doc = clone(saved);
        bases = {};
        dirty = false;
        clearDraft();
        selected = null;
        menuOpen = false;
        render();
      } }) : null,
      S.el("button", { class: "btn", text: "Download theses.json", onclick: () => {
        download();
        menuOpen = false;
        refreshChrome();
      } }),
      S.el("button", { class: "btn", text: "Load a theses.json…", onclick: () => file.click() }),
      S.el("button", { class: "btn", text: "Copy link to this map", title: "A link that opens this stock's map, to send to the team", onclick: copyLink }),
      S.el("button", { class: "btn", text: "How to read this", onclick: () => {
        helpEl.hidden = false;
        menuOpen = false;
        refreshChrome();
      } }),
      null
    );
    const cog = S.el("button", {
      class: "btn th-cog" + (dirty ? " dirty" : ""),
      title: "Save and settings",
      "aria-label": "Save and settings",
      onclick: (e) => {
        e.stopPropagation();
        menuOpen = !menuOpen;
        refreshChrome();
      }
    }, "⚙", dirty ? S.el("i", { class: "dot" }) : null);
    rightEl.replaceChildren(cog, menu, file);
    if (catsBtn) catsBtn.textContent = catsOpen ? "▾ Hide catalysts" : `▴ Catalysts (${d3.sum(list, (t) => (t.checkpoints || []).length)})`;
  }
  document.addEventListener("click", (e) => {
    if (menuOpen && rightEl && !rightEl.contains(e.target)) {
      menuOpen = false;
      refreshChrome();
    }
  });
  function crumbs(tail) {
    const team = current ? teamOf(current) : focusSector;
    const link = (text, fn, on, title) => S.el("button", { class: "th-crumb" + (on ? " on" : ""), text, title, onclick: fn });
    const sep = () => S.el("span", { class: "th-crumb-sep", text: "›", "aria-hidden": "true" });
    const toFund = () => {
      focusSector = null;
      if (current) go("map", null);
      else {
        drawPortfolio();
        refreshChrome();
        frame(true);
      }
    };
    const parts = [link("Fund", toFund, !team, "Every stock")];
    if (team) parts.push(sep(), link(team, () => {
      if (current) go("map", null);
      else frame(true);
    }, !current, `Every ${team} stock`));
    if (current) parts.push(sep(), tail || link(tickerOf(current), () => frame(true), true, "Frame this tree"));
    const back = team ? S.el("button", { class: "btn th-back", text: "‹ Back to fund", title: "Every stock, by sector (Escape steps back one level)", onclick: toFund }) : null;
    return S.el("div", { class: "th-where" }, back, S.el("nav", { class: "th-crumbs", "aria-label": "Where you are" }, ...parts));
  }
  function ricFromKey(key) {
    if (!key) return null;
    const k = decodeURIComponent(String(key)).trim().toUpperCase().replace(/\/DCF$/, "");
    if (S.byRic.has(k) || doc.stocks[k]) return k;
    return S.data.universe.find((s) => s.ticker === k)?.ric || Object.keys(doc.stocks).find((r) => r.split(".")[0] === k) || null;
  }
  window.addEventListener("popstate", () => {
    const [tab, ...rest] = location.hash.slice(1).split("/"), sub = rest.join("/");
    if (tab !== "theses") {
      if (S.tabs[tab] && tab !== S.current) S.show(tab, sub ? decodeURIComponent(sub) : void 0);
      return;
    }
    const key = sub ? decodeURIComponent(sub) : "fund";
    if (S.current === "theses" && tview === "map" && mapEl?.isConnected && !/\/dcf$/i.test(key)) {
      const ric = /^(home|fund)$/i.test(key) ? null : ricFromKey(key);
      if (S.tabs.theses) S.tabs.theses.sub = ric ? tickerOf(ric) : "fund";
      if (ric !== current) openTree(ric);
      return S.refreshSubs();
    }
    S.show("theses", key);
  });
  function copyLink() {
    const url = location.href.split("#")[0] + "#theses/" + encodeURIComponent(tickerOf(current));
    menuOpen = false;
    refreshChrome();
    const done = () => toast("ok", `Link to ${tickerOf(current)}'s map copied. Anyone with the link can open it.`);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => prompt("Copy this link:", url));
    else prompt("Copy this link:", url);
  }
  const ZOOM_STEP = 1.25;
  function zoomBy(f) {
    if (!zoomer || !mapEl) return;
    lastPointer = [mapEl.clientWidth / 2, mapEl.clientHeight / 2];
    const sel = d3.select(mapEl);
    (still() ? sel : sel.transition().duration(180)).call(zoomer.scaleBy, f, lastPointer);
  }
  function mapKeys(e) {
    if (e.target.closest(".th-ui, input, textarea, select") || e.altKey || e.metaKey || e.ctrlKey) return;
    const k = d3.zoomTransform(mapEl).k, step = e.shiftKey ? 200 : 60;
    const pan = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (pan) {
      e.preventDefault();
      programmatic = true;
      d3.select(mapEl).call(zoomer.translateBy, pan[0] / k, pan[1] / k);
      programmatic = false;
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomBy(ZOOM_STEP);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomBy(1 / ZOOM_STEP);
    } else if (e.key === "0") {
      e.preventDefault();
      frame(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      stepBack();
    }
  }
  function keepInView(e) {
    const n = e.target.closest?.(".mnode");
    mapEl.scrollLeft = 0;
    mapEl.scrollTop = 0;
    if (!n) return;
    const r = n.getBoundingClientRect(), m = mapEl.getBoundingClientRect(), pad = 32;
    const top = m.top + topSpace(), right = m.right - (selected ? 380 : 0) - pad, bottom = m.bottom - 60;
    const dx = r.left < m.left + pad ? m.left + pad - r.left : r.right > right ? right - r.right : 0;
    const dy = r.top < top ? top - r.top : r.bottom > bottom ? Math.max(top - r.top, bottom - r.bottom) : 0;
    if (!dx && !dy) return;
    const k = d3.zoomTransform(mapEl).k;
    programmatic = true;
    d3.select(mapEl).call(zoomer.translateBy, dx / k, dy / k);
    programmatic = false;
  }
  const W = { thesis: 300, drv: 260, out: 260, comp: 220, total: 200 };
  const WIDER = [{}, {}, { drv: 300, out: 340 }, { drv: 330, out: 330 }];
  const X = [
    { thesis: 0, comp: 440, total: 760 },
    { thesis: 0, drv: 360, comp: 720, total: 1010 },
    { thesis: 0, drv: 360, out: 720, comp: 1120, total: 1400 },
    { thesis: 0, drv: 360, out: 760, comp: 1160, total: 1440 }
  ];
  const visibleAt = (n, L) => n.kind !== "drv" && n.kind !== "out" ? true : n.kind === "drv" ? L >= 1 : L >= 2;
  const widthAt = (n, L) => WIDER[L][n.kind] || W[n.kind];
  function mk(kind, children, onClick) {
    const n = S.el("div", { class: "mnode " + kind, tabindex: 0, role: onClick ? "button" : null }, ...children);
    n.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick && onClick();
    });
    n.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target === n) {
        e.preventDefault();
        onClick && onClick();
      }
    });
    canvasEl.append(n);
    return n;
  }
  function drawMap(first) {
    canvasEl.querySelectorAll(".mnode, .th-empty").forEach((n) => n.remove());
    if (!current) {
      layout = null;
      linksSvg.innerHTML = "";
      return;
    }
    const list = theses(current), s = S.byRic.get(current);
    if (!list.length) {
      layout = { nodes: [], dims: [0, 1, 2, 3].map(() => ({ w: 640, h: 150 })) };
      const o = mapOffset(0), it = stockItem(current);
      canvasEl.append(S.el(
        "div",
        { class: "th-empty", style: `left:${o.x}px;top:${(it ? it.y : 0) - 30}px` },
        S.el(
          "div",
          {},
          S.el("b", { text: "For illustrative purposes only" }),
          S.el("span", { text: "This demo has full theses and DCF assumptions for NCK, ALL and CSL. Pick one of those to see its thesis tree." })
        ),
        S.el("button", { class: "btn primary", text: "+ Start the first thesis", onclick: addThesis })
      ));
      linksSvg.innerHTML = "";
      return;
    }
    const nodes = [];
    const sel = (t, d) => () => {
      selected = { t: t.id, d: d ? d.id : null };
      markSelected();
      renderInspector();
    };
    list.forEach((t, ti) => {
      const rets = Object.entries(t.returns || {}).filter(([, v]) => S.isNum(v));
      const mp = t.mispricing || {};
      nodes.push({ kind: "thesis", t, el: mk("thesis", [
        S.el("div", { class: "kick", text: `Thesis ${ti + 1}` + (t.analyst ? ` · ${t.analyst}` : "") }),
        S.el("div", { class: "ttl", text: t.title || "Untitled thesis" }),
        t.role ? S.el("div", { class: "role d3", text: t.role }) : null,
        rets.length ? S.el("div", { class: "rets" }, ...rets.map(([c, v]) => S.el("span", { class: "chip-num" }, `${c} `, S.el("b", { text: fmtRet(v) })))) : null,
        mp.type || mp.text ? S.el(
          "div",
          { class: "mp d2" },
          S.el("b", { text: "Mispriced: " }),
          mp.type || "",
          mp.text ? S.el("div", { class: "mp-text d3", text: mp.text }) : null
        ) : null
      ], sel(t)) });
      t.drivers.forEach((d) => {
        const chips = [d.component, d.side, d.type].filter(Boolean);
        const note = factorNote(s, d);
        nodes.push({ kind: "drv", t, d, el: mk("drv", [
          S.el("div", { class: "short u2", text: shortOf(d) }),
          S.el("div", { class: "full d3" }, S.el("b", { text: shortOf(d) + ". " }), d.text || ""),
          chips.length || d.mispricing ? S.el(
            "div",
            { class: "chips d2" },
            ...chips.map((c, k) => S.el("span", { class: "chip-tag" + (k === 0 && COMPONENTS.includes(c) ? " comp" : ""), text: c })),
            d.mispricing ? S.el("span", { class: "chip-tag d3", text: d.mispricing }) : null
          ) : null,
          note ? S.el("div", { class: "fnote d3", text: note }) : null
        ], sel(t, d)) });
        const on = { kind: "out", t, d, el: mk("out", [
          S.el("div", { class: "txt clamp u2", text: d.effect || "Outcome not written yet" }),
          S.el("div", { class: "txt d3", text: d.effect || "Outcome not written yet" })
        ], sel(t, d)) };
        if (!d.effect) on.el.classList.add("blank");
        nodes.push(on);
      });
    });
    const order = (c) => {
      const i = COMPONENTS.indexOf(c);
      return i < 0 ? 99 : i;
    };
    const used = [...new Set(list.flatMap((t) => t.drivers.map((d) => d.component || "No component yet").concat(Object.keys(t.returns || {}))))].sort((a, b) => order(a) - order(b));
    used.forEach((c) => {
      const v = d3.sum(list, (t) => +(t.returns?.[c] || 0)), n = d3.sum(list, (t) => t.drivers.filter((d) => (d.component || "No component yet") === c).length);
      const cn = { kind: "comp", comp: c, el: mk("comp", [
        S.el("div", { class: "nm", text: c }),
        S.el("div", { class: "val", text: v ? fmtRet(v) : `${n} driver${n === 1 ? "" : "s"}` }),
        S.el("div", { class: "by d3", text: list.map((t, i) => S.isNum(t.returns?.[c]) ? `Thesis ${i + 1}: ${fmtRet(t.returns[c])}` : null).filter(Boolean).join(" · ") })
      ]) };
      if (!COMPONENTS.includes(c)) cn.el.classList.add("unknown");
      nodes.push(cn);
    });
    const total = d3.sum(list, (t) => d3.sum(Object.values(t.returns || {}).map(Number).filter(Number.isFinite)));
    nodes.push({ kind: "total", el: mk("total", [
      S.el("div", { class: "nm", text: "Return our theses argue" }),
      S.el("div", { class: "val", text: total ? fmtRet(total) : "–" })
    ]) });
    nodes.forEach((n) => {
      n.h = [];
      n.cy = [];
    });
    [0, 1, 2, 3].forEach((L) => {
      canvasEl.className = "th-canvas lv" + L;
      nodes.forEach((n) => {
        n.el.style.width = widthAt(n, L) + "px";
        n.h[L] = visibleAt(n, L) ? n.el.offsetHeight : 0;
      });
    });
    const PAD = 36, theseN = nodes.filter((n) => n.kind === "thesis"), comps = nodes.filter((n) => n.kind === "comp");
    const tot = nodes.find((n) => n.kind === "total");
    const feeds = (c, tn) => tn.t.drivers.some((d) => (d.component || "No component yet") === c.comp) || S.isNum(tn.t.returns?.[c.comp]);
    const dims = [0, 1, 2, 3].map((L) => {
      const rowGap = [0, 10, 14, 16][L], groupGap = [34, 34, 46, 52][L];
      let y = PAD;
      if (L === 0) {
        theseN.forEach((tn) => {
          tn.cy[0] = y + tn.h[0] / 2;
          y += tn.h[0] + groupGap;
        });
        comps.forEach((c) => {
          const f = theseN.filter((tn) => feeds(c, tn));
          c.cy[0] = f.length ? d3.mean(f, (n) => n.cy[0]) : PAD;
        });
      } else {
        list.forEach((t) => {
          const tn = theseN.find((n) => n.t === t);
          const rows = t.drivers.map((d) => {
            const a = nodes.find((n) => n.kind === "drv" && n.d === d), b = nodes.find((n) => n.kind === "out" && n.d === d);
            return { a, b, h: Math.max(a.h[L], b.h[L]) };
          });
          const rowsH = d3.sum(rows, (r) => r.h) + rowGap * Math.max(0, rows.length - 1);
          const gh = Math.max(rowsH, tn.h[L]);
          let ry = y + (gh - rowsH) / 2;
          rows.forEach((r) => {
            r.a.cy[L] = r.b.cy[L] = ry + r.h / 2;
            ry += r.h + rowGap;
          });
          tn.cy[L] = y + gh / 2;
          y += gh + groupGap;
        });
        comps.forEach((c) => {
          const f = nodes.filter((n) => n.kind === "drv" && (n.d.component || "No component yet") === c.comp);
          const own = theseN.filter((tn) => feeds(c, tn));
          c.cy[L] = f.length ? d3.mean(f, (n) => n.cy[L]) : own.length ? d3.mean(own, (n) => n.cy[L]) : PAD;
        });
      }
      [...comps].sort((a, b) => a.cy[L] - b.cy[L]).reduce((prev, c) => {
        c.cy[L] = Math.max(c.cy[L], prev + c.h[L] / 2 + 18);
        return c.cy[L] + c.h[L] / 2;
      }, -Infinity);
      tot.cy[L] = comps.length ? d3.mean(comps, (c) => c.cy[L]) : PAD + tot.h[L] / 2;
      nodes.forEach((n) => {
        if (!visibleAt(n, L)) n.cy[L] = (theseN.find((tn) => tn.t === n.t) || tot).cy[L];
      });
      const bottom = Math.max(y - groupGap, ...nodes.filter((n) => visibleAt(n, L)).map((n) => n.cy[L] + n.h[L] / 2)) + PAD;
      const right = Math.max(...nodes.filter((n) => visibleAt(n, L)).map((n) => X[L][n.kind] + widthAt(n, L))) + PAD;
      return { w: right + PAD, h: bottom };
    });
    layout = { nodes, dims };
    if (first) growFromStock();
    else applyLevel();
  }
  function growFromStock() {
    const it = stockItem(current);
    if (!it || still()) {
      animOn = !still();
      return applyLevel();
    }
    const L = level;
    canvasEl.className = "th-canvas lv" + L + " focus";
    layout.nodes.forEach((n) => {
      n.el.style.left = it.x + COLW - 30 + "px";
      n.el.style.width = widthAt(n, L) + "px";
      n.el.style.top = it.y + BOXH / 2 - n.h[L] / 2 + "px";
      n.el.style.opacity = "0";
    });
    linksSvg.innerHTML = "";
    void canvasEl.offsetWidth;
    animOn = true;
    applyLevel();
  }
  function applyLevel() {
    if (!layout) return;
    const L = level, o = mapOffset(L);
    canvasEl.className = "th-canvas lv" + L + (current ? " focus" : "") + (animOn && !still() ? " anim" : "");
    levelBtns.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === L)));
    const { nodes } = layout;
    nodes.forEach((n) => {
      n.x = o.x + X[L][n.kind];
      n.w = widthAt(n, L);
      n.el.style.left = n.x + "px";
      n.el.style.width = n.w + "px";
      n.el.style.top = o.y + n.cy[L] - n.h[L] / 2 + "px";
      n.el.style.opacity = "";
    });
    const at = (n, side) => ({ x: side === "r" ? n.x + n.w : n.x, y: o.y + n.cy[L] });
    const paths = [];
    const curve = (a, b, cls, w) => paths.push({ d: `M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x - 3},${b.y}`, cls, w });
    const it = stockItem(current);
    if (it) nodes.filter((n) => n.kind === "thesis").forEach((tn) => curve({ x: it.x + COLW, y: it.y + BOXH / 2 }, at(tn, "l"), "lk stem t-" + tn.t.id, 1.8));
    const compOf = (c) => nodes.find((n) => n.kind === "comp" && n.comp === c);
    const tot = nodes.find((n) => n.kind === "total");
    nodes.filter((n) => n.kind === "thesis").forEach((tn) => {
      const drivers = nodes.filter((n) => n.kind === "drv" && n.t === tn.t);
      if (L === 0) {
        const counts = d3.rollup(drivers, (v) => v.length, (n) => n.d.component || "No component yet");
        Object.keys(tn.t.returns || {}).forEach((c) => {
          if (!counts.has(c)) counts.set(c, 1);
        });
        counts.forEach((cnt, c) => compOf(c) && curve(at(tn, "r"), at(compOf(c), "l"), "lk t-" + tn.t.id, 1.4 + cnt * 0.5));
        return;
      }
      drivers.forEach((dn) => {
        const cls = `lk t-${tn.t.id} d-${dn.d.id}`;
        curve(at(tn, "r"), at(dn, "l"), cls, 1.4);
        const cn = compOf(dn.d.component || "No component yet");
        if (L === 1) {
          if (cn) curve(at(dn, "r"), at(cn, "l"), cls, 1.4);
          return;
        }
        const on = nodes.find((n) => n.kind === "out" && n.d === dn.d);
        curve(at(dn, "r"), at(on, "l"), cls, 1.4);
        if (cn) curve(at(on, "r"), at(cn, "l"), cls, 1.4);
      });
    });
    if (tot) nodes.filter((n) => n.kind === "comp").forEach((cn) => curve(at(cn, "r"), at(tot, "l"), "lk", 1.6));
    linksSvg.innerHTML = '<defs><marker id="th-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8a8984"/></marker></defs>' + paths.map((p) => `<path class="${p.cls}" d="${p.d}" stroke-width="${p.w}" marker-end="url(#th-arrow)"/>`).join("");
    markSelected();
  }
  function markSelected() {
    if (!layout) return;
    layout.nodes.forEach((n) => n.el.classList.toggle("sel", !!selected && n.t?.id === selected.t && (selected.d ? n.d?.id === selected.d : n.kind === "thesis")));
    linksSvg.querySelectorAll("path.lk").forEach((p) => p.classList.toggle("hot", !!selected && (selected.d ? p.classList.contains("d-" + selected.d) : p.classList.contains("t-" + selected.t))));
  }
  const TOP_MIN = 118, BOTTOM = 56;
  const topSpace = () => {
    const tl = mapEl?.querySelector(".th-tl");
    return tl && mapEl.isConnected ? Math.max(TOP_MIN, tl.offsetTop + tl.offsetHeight + 14) : TOP_MIN;
  };
  function setupZoom() {
    zoomer = d3.zoom().scaleExtent([0.12, 6]).filter((e) => !e.target.closest(".th-ui") && (!e.ctrlKey || e.type === "wheel") && !e.button).on("zoom", (e) => {
      const t = e.transform;
      canvasEl.style.transform = `translate(${t.x}px,${t.y}px) scale(${t.k})`;
      mapEl.style.backgroundSize = `${22 * t.k}px ${22 * t.k}px`;
      mapEl.style.backgroundPosition = `${t.x}px ${t.y}px`;
      if (e.sourceEvent) lastPointer = d3.pointer(e.sourceEvent, mapEl);
    });
    d3.select(mapEl).call(zoomer).on("dblclick.zoom", null);
    mapEl.addEventListener("keydown", mapKeys);
    mapEl.addEventListener("focusin", keepInView);
    mapEl.addEventListener("scroll", () => {
      mapEl.scrollLeft = 0;
      mapEl.scrollTop = 0;
    });
    mapEl.addEventListener("click", (e) => {
      if (e.target === mapEl || e.target === canvasEl || e.target === linksSvg) stepBack();
    });
  }
  function goLevel(L, animate = true) {
    if (!layout) return;
    level = L;
    animOn = true;
    applyLevel();
    frame(animate);
  }
  let redrawTimer;
  const redraw = () => {
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => {
      drawMap(false);
      refreshChrome();
      drawCatalysts();
    }, 140);
  };
  function addThesis() {
    const t = newThesis();
    t.drivers.push(newDriver());
    (doc.stocks[current] = doc.stocks[current] || []).push(t);
    selected = { t: t.id, d: null };
    changed();
    drawMap(false);
    renderInspector();
    goLevel(level);
  }
  function renderInspector() {
    if (!inspectorEl) return;
    const t = selected && findT(selected.t);
    if (!t) {
      inspectorEl.classList.remove("open");
      inspectorEl.replaceChildren();
      selected = null;
      return;
    }
    const ti = theses(current).indexOf(t);
    const d = selected.d ? t.drivers.find((x) => x.id === selected.d) : null;
    const close = S.el("button", { class: "remove", text: "×", "aria-label": "Close", onclick: () => {
      selected = null;
      markSelected();
      renderInspector();
    } });
    const head = S.el("div", { class: "ins-head" }, S.el("b", { text: d ? `Driver ${t.drivers.indexOf(d) + 1} of thesis ${ti + 1}` : `Thesis ${ti + 1}` }), close);
    inspectorEl.replaceChildren(head, ...d ? driverFields(t, d) : thesisFields(t, ti));
    inspectorEl.classList.add("open");
  }
  function thesisFields(t, ti) {
    const mp = t.mispricing = t.mispricing || { type: "", text: "" };
    const set = (k, v) => {
      t[k] = v;
      changed();
      redraw();
    };
    const rets = S.el("div", { class: "ins-rets" }, ...COMPONENTS.map((c) => S.el(
      "label",
      {},
      S.el("span", { class: "ins-hint", text: c }),
      textInput(
        t.returns?.[c] ?? "",
        (v) => {
          t.returns = t.returns || {};
          if (v === "" || isNaN(+v)) delete t.returns[c];
          else t.returns[c] = +v;
          changed();
          redraw();
        },
        { type: "number", step: "0.1", placeholder: "–" }
      )
    )));
    return [
      field("Title", textInput(t.title, (v) => set("title", v), { rows: 2, placeholder: "e.g. The market prices a fall in volume as a loss of earnings power" })),
      field("What it underwrites", textInput(t.role, (v) => set("role", v), { rows: 2, placeholder: "e.g. Defends the dividend and the multiple" })),
      S.el("div", { class: "ins-2" }, field("Analyst", textInput(t.analyst, (v) => set("analyst", v))), field("Date", textInput(t.date, (v) => set("date", v), { type: "date" }))),
      field("Return argued (% a year, optional)", rets),
      field("What the market misprices", select(TAX.mispricings.map((m) => m.name), mp.type, (v) => {
        mp.type = v;
        changed();
        redraw();
      }, "mispricing type", "Type of mispricing…")),
      textInput(mp.text, (v) => {
        mp.text = v;
        changed();
        redraw();
      }, { rows: 3, placeholder: "What exactly is mispriced, and the number that shows it" }),
      S.el(
        "div",
        { class: "ins-actions" },
        S.el("button", { class: "btn primary", text: "+ Add driver", onclick: () => {
          const d = newDriver();
          t.drivers.push(d);
          selected = { t: t.id, d: d.id };
          changed();
          drawMap(false);
          renderInspector();
        } }),
        S.el("button", { class: "btn", text: "Delete thesis", onclick: () => {
          if (!confirm(`Delete thesis ${ti + 1}${t.title ? ` ("${t.title}")` : ""}? You can still Discard before saving.`)) return;
          doc.stocks[current].splice(ti, 1);
          if (!doc.stocks[current].length) delete doc.stocks[current];
          selected = null;
          changed();
          render();
        } })
      )
    ];
  }
  function driverFields(t, d) {
    const i = t.drivers.indexOf(d);
    const sgBox = S.el("div", { class: "ins-suggest" });
    const selects = {};
    const relabel = (k, v) => {
      d[k] = v;
      if (selects[k]) selects[k].value = v;
      changed();
      redraw();
      drawSuggest();
    };
    function drawSuggest() {
      const sg = window.SMIF_SUGGEST(`${d.short} ${d.text} ${d.effect}`);
      const keys = [["component", "Return"], ["side", "Side"], ["type", "Driver type"], ["mispricing", "Mispricing"]].filter(([k]) => sg[k]);
      const differs = keys.filter(([k]) => sg[k].name !== d[k]);
      sgBox.replaceChildren(
        S.el("div", { class: "ins-label", text: "Suggested labels" }),
        ...!keys.length ? [S.el("div", { class: "ins-hint", text: "Describe the driver and its outcome: suggestions come from the words you use." })] : keys.map(([k, label]) => S.el(
          "div",
          { class: "sg-row" + (sg[k].name === d[k] ? " same" : "") },
          S.el("span", { class: "sg-k", text: label }),
          S.el("b", { text: sg[k].name }),
          sg[k].name === d[k] ? S.el("span", { class: "sg-ok", text: "✓" }) : S.el("button", { class: "chip", text: "Use", onclick: () => relabel(k, sg[k].name) }),
          S.el("div", { class: "sg-why", text: sg[k].words.length ? "matched: " + sg[k].words.slice(0, 4).join(", ") : "from the driver type" })
        )),
        differs.length > 1 ? S.el("button", { class: "btn", style: "margin-top:6px", text: "Use all", onclick: () => differs.forEach(([k]) => relabel(k, sg[k].name)) }) : ""
      );
    }
    const sel = (k, opts, blank) => selects[k] = select(opts, d[k], (v) => relabel(k, v), k, blank);
    const move = (dir) => {
      const j = i + dir;
      if (j < 0 || j >= t.drivers.length) return;
      t.drivers.splice(i, 1);
      t.drivers.splice(j, 0, d);
      changed();
      drawMap(false);
      renderInspector();
    };
    const out = [
      field("Short name", textInput(d.short, (v) => {
        d.short = v;
        changed();
        redraw();
        drawSuggest();
      }, { placeholder: "2 to 5 words, shown when zoomed out" })),
      field("Driver", textInput(d.text, (v) => {
        d.text = v;
        changed();
        redraw();
        drawSuggest();
      }, { rows: 3, placeholder: "e.g. About 65% of the range is made to order on a 35% deposit" })),
      field("Outcome", textInput(d.effect, (v) => {
        d.effect = v;
        changed();
        redraw();
        drawSuggest();
      }, { rows: 3, placeholder: "What it leads to, e.g. customers fund the inventory" })),
      S.el("div", { class: "ins-2" }, field("Return component", sel("component", COMPONENTS, "Choose…")), field("Side", sel("side", TAX.sides.map((x) => x.name), "Choose…"))),
      S.el("div", { class: "ins-2" }, field("Driver type", sel("type", TAX.types.map((x) => x.name), "Choose…")), field("Mispricing", sel("mispricing", TAX.mispricings.map((x) => x.name), "Choose…"))),
      sgBox,
      S.el(
        "details",
        { class: "factor-link", ...d.factor ? { open: true } : {} },
        S.el("summary", { text: "Link a market factor (optional)" }),
        select(FACTORS.map((f) => f[1]), FACTORS.find((f) => f[0] === d.factor)?.[1] || "", (v) => {
          d.factor = (FACTORS.find((f) => f[1] === v) || [""])[0];
          changed();
          redraw();
        }, "factor", "No factor"),
        select(["+", "-"], d.sign, (v) => {
          d.sign = v;
          changed();
          redraw();
        }, "sign", "Needs it to…")
      ),
      S.el(
        "div",
        { class: "ins-actions" },
        S.el("button", { class: "btn", text: "↑", title: "Move up", onclick: () => move(-1) }),
        S.el("button", { class: "btn", text: "↓", title: "Move down", onclick: () => move(1) }),
        S.el("button", { class: "btn primary", text: "+ Driver below", onclick: () => {
          const nd = newDriver();
          t.drivers.splice(i + 1, 0, nd);
          selected = { t: t.id, d: nd.id };
          changed();
          drawMap(false);
          renderInspector();
        } }),
        S.el("button", { class: "btn", text: "Delete", onclick: () => {
          t.drivers.splice(i, 1);
          selected = { t: t.id, d: null };
          changed();
          drawMap(false);
          renderInspector();
        } })
      ),
      S.el("button", { class: "linkish", text: "← Back to the thesis", onclick: () => {
        selected = { t: t.id, d: null };
        markSelected();
        renderInspector();
      } })
    ];
    drawSuggest();
    return out;
  }
  const whenKey = (w) => {
    const d = Date.parse("1 " + w);
    return Number.isFinite(d) ? d : Infinity;
  };
  function drawCatalysts() {
    if (!catsEl) return;
    catsEl.classList.toggle("open", catsOpen);
    refreshChrome();
    if (!catsOpen) {
      catsEl.replaceChildren();
      return;
    }
    const list = theses(current);
    const btn = S.el("button", { class: "btn", text: editCatalysts ? "Done" : "Edit catalysts", onclick: () => {
      editCatalysts = !editCatalysts;
      drawCatalysts();
    } });
    catsEl.replaceChildren(S.el(
      "div",
      { class: "th-cats-head" },
      S.el("h3", { text: "Catalysts: what must hold, and what would break it" }),
      S.el("div", { class: "controls", style: "margin:0" }, list.length ? btn : null, S.el("button", { class: "remove", text: "×", "aria-label": "Close", onclick: () => {
        catsOpen = false;
        drawCatalysts();
      } }))
    ));
    if (!list.length) {
      catsEl.append(S.el("p", { class: "note", text: "Add a thesis first." }));
      return;
    }
    if (editCatalysts) {
      list.forEach((t, ti) => {
        const cps = t.checkpoints = t.checkpoints || [];
        catsEl.append(
          S.el("div", { class: "th-sub", text: `Thesis ${ti + 1}: ${t.title || "Untitled"}` }),
          S.el(
            "table",
            { class: "plain th-table" },
            S.el("thead", {}, S.el("tr", {}, ...["When", "Event", "Must be true", "Would break it", ""].map((h) => S.el("th", { class: "l", text: h })))),
            S.el("tbody", {}, ...cps.map((c, i) => S.el(
              "tr",
              {},
              ...["when", "event", "must", "breaks"].map((k) => S.el(
                "td",
                { class: "l" },
                textInput(c[k], (v) => {
                  c[k] = v;
                  changed();
                }, k === "must" || k === "breaks" ? { rows: 1 } : { placeholder: k === "when" ? "e.g. Feb 2027" : "" })
              )),
              S.el("td", {}, S.el("button", { class: "remove", text: "×", "aria-label": "Remove", onclick: () => {
                cps.splice(i, 1);
                changed();
                drawCatalysts();
              } }))
            )))
          ),
          S.el("button", { class: "btn", style: "margin:6px 0 12px", text: "+ Add checkpoint", onclick: () => {
            cps.push({ when: "", event: "", must: "", breaks: "" });
            changed();
            drawCatalysts();
          } })
        );
      });
      return;
    }
    const all = list.flatMap((t, ti) => (t.checkpoints || []).map((c) => ({ ...c, ti })));
    if (!all.length) {
      catsEl.append(S.el("p", { class: "note", text: "No checkpoints yet: click Edit catalysts." }));
      return;
    }
    const whens = [...new Set(all.map((c) => c.when || "Any time"))].sort((a, b) => whenKey(a) - whenKey(b));
    const cell = (w, k) => S.el("td", { class: "l" + (k === "breaks" ? " breaks" : "") }, ...all.filter((c) => (c.when || "Any time") === w && c[k]).map((c) => S.el("div", { class: "cat-item" }, list.length > 1 ? S.el("span", { class: "cat-n", text: `(${c.ti + 1})` }) : null, c[k])));
    catsEl.append(
      S.el("div", { style: "overflow-x:auto" }, S.el(
        "table",
        { class: "plain th-cat-table" },
        S.el("thead", {}, S.el("tr", {}, S.el("th", { class: "l" }), ...whens.map((w) => S.el("th", { class: "l", text: w })))),
        S.el(
          "tbody",
          {},
          S.el("tr", {}, S.el("th", { class: "l rowh", text: "Event" }), ...whens.map((w) => cell(w, "event"))),
          S.el("tr", {}, S.el("th", { class: "l rowh", text: "Must be true" }), ...whens.map((w) => cell(w, "must"))),
          S.el("tr", {}, S.el("th", { class: "l rowh breaks", text: "Would break it" }), ...whens.map((w) => cell(w, "breaks")))
        )
      )),
      list.length > 1 ? S.el("p", { class: "note", text: "(1), (2): which thesis the checkpoint tests." }) : null
    );
  }
  if (S.dcf) S.dcf.onChange(() => {
    if (S.current !== "theses") return;
    if (tview === "dcf") {
      drawDcfPage();
      const r = panel.querySelector(".th-rail");
      if (r) {
        const top = r.scrollTop;
        r.replaceWith(dcfRail());
        panel.querySelector(".th-rail").scrollTop = top;
      }
    } else if (mapEl?.isConnected) {
      drawPortfolio();
      refreshChrome();
    }
  });
  S.openTheses = (ric) => {
    selected = null;
    S.show("theses", tickerOf(ric));
  };
  S.register("theses", render, {
    subs: () => {
      const d = current || defaultStock();
      return [
        { id: current ? tickerOf(current) : "fund", label: "Theses", title: "Every stock by sector: click one to grow its thesis tree" },
        ...d ? [{ id: tickerOf(d) + "/dcf", label: "DCF assumptions", title: `${tickerOf(d)}'s DCF assumptions against the market` }] : []
      ];
    },
    initial: "fund"
  });
})();
