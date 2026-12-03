window.SMIF = (function() {
  const data = window.SMIF_DATA;
  const S = { data, byRic: /* @__PURE__ */ new Map(), listeners: [] };
  S.DEMO = true;
  S.demoNote = () => {
  };
  if (!data) return S;
  data.universe.forEach((s) => S.byRic.set(s.ric, s));
  const STORE = "smifdemo.holdings.v1";
  S.workbookHoldings = data.holdings.map((h) => ({ ric: h.ric, weight: h.weight * 100 })).concat(data.cash ? [{ ric: "CASH", weight: data.cash * 100 }] : []);
  function loadHoldings() {
    try {
      const saved = null;
      if (Array.isArray(saved) && saved.length) return { list: saved, edited: true };
    } catch (e) {
    }
    return { list: S.workbookHoldings.map((h) => ({ ...h })), edited: false };
  }
  const loaded = loadHoldings();
  S.holdings = loaded.list;
  S.edited = loaded.edited;
  S.setHoldings = function(list, edited) {
    if (S.DEMO) {
      S.demoNote();
      S.listeners.forEach((fn) => fn());
      return;
    }
    S.holdings = list;
    S.edited = edited;
    try {
      if (edited) localStorage.setItem(STORE, JSON.stringify(list));
      else localStorage.removeItem(STORE);
    } catch (e) {
    }
    S.listeners.forEach((fn) => fn());
  };
  S.onHoldingsChange = (fn) => S.listeners.push(fn);
  S.weights = function() {
    const rows = S.holdings.filter((h) => h.ric !== "CASH" && S.byRic.has(h.ric) && h.weight > 0);
    const tot = d3.sum(rows, (h) => h.weight);
    return new Map(rows.map((h) => [h.ric, h.weight / tot]));
  };
  S.fundWeight = (ric) => {
    const h = S.holdings.find((x) => x.ric === ric);
    return h ? h.weight / 100 : 0;
  };
  S.cashWeight = () => d3.sum(S.holdings.filter((h) => h.ric === "CASH"), (h) => h.weight) / 100;
  S.held = () => [...S.weights().keys()].map((r) => S.byRic.get(r));
  S.isHeld = (ric) => S.weights().has(ric);
  function weighted(pairs) {
    const ok = pairs.filter(([v, w]) => Number.isFinite(v) && w > 0);
    const tw = d3.sum(ok, (p) => p[1]);
    return tw > 0 ? d3.sum(ok, (p) => p[0] * p[1]) / tw : NaN;
  }
  S.exposure = function(get) {
    const w = S.weights();
    const port = weighted([...w].map(([r, wt]) => [get(S.byRic.get(r)), wt]));
    const bench = weighted(data.universe.map((s) => [get(s), s.bw]));
    const covered = d3.sum([...w].filter(([r]) => Number.isFinite(get(S.byRic.get(r)))), (p) => p[1]);
    return { portfolio: port, benchmark: bench, active: port - bench, coverage: covered };
  };
  S.contributions = function(get) {
    const w = S.weights();
    const rows = [...w].map(([r, wt]) => ({ s: S.byRic.get(r), w: wt, v: get(S.byRic.get(r)) })).filter((d) => Number.isFinite(d.v));
    const tw = d3.sum(rows, (d) => d.w);
    rows.forEach((d) => d.c = d.v * d.w / tw);
    return rows.sort((a, b) => b.c - a.c);
  };
  S.q = (s, key) => s.q?.[key];
  S.extQ = (s) => S.q(s, "Extended Q");
  S.styleZ = (s, f) => s.style?.z?.[f];
  S.macroZ = (s, f) => s.macro?.z?.[f];
  S.pillars = Object.keys(data.settings.pillars);
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  S.isNum = isNum;
  const tidy = (x, d) => {
    const t = x.toFixed(d);
    return /^-0(\.0+)?$/.test(t) ? t.slice(1) : t;
  };
  S.fmt = (v, d = 2, sign = true) => isNum(v) ? (sign && +tidy(v, d) > 0 ? "+" : "") + tidy(v, d).replace("-", "−") : "–";
  S.pct = (v, d = 1, sign = false) => isNum(v) ? (sign && +tidy(v * 100, d) > 0 ? "+" : "") + tidy(v * 100, d).replace("-", "−") + "%" : "–";
  S.metricFormat = {
    "ROE": (v) => isNum(v) ? v.toFixed(1) + "%" : "–",
    "EBIT margin": (v) => isNum(v) ? v.toFixed(1) + "%" : "–",
    "ROIC": (v) => isNum(v) ? v.toFixed(1) + "%" : "–",
    "CFO / EBITDA": (v) => isNum(v) ? v.toFixed(2) + "x" : "–",
    "Accruals": (v) => S.pct(v, 1),
    "CFO / Net income": (v) => isNum(v) ? v.toFixed(2) + "x" : "–",
    "Debt / Equity": (v) => isNum(v) ? v.toFixed(0) + "%" : "–",
    "Net debt / EBITDA": (v) => isNum(v) ? v.toFixed(2) + "x" : "–",
    "Interest cover": (v) => isNum(v) ? v.toFixed(1) + "x" : "–",
    "ROE volatility": (v) => isNum(v) ? v.toFixed(1) + " pp" : "–",
    "FCF yield": (v) => S.pct(v, 1),
    "Earnings yield (FY1)": (v) => S.pct(v, 1),
    "EBIT / EV": (v) => S.pct(v, 1),
    "EV / EBIT": (v) => isNum(v) ? v.toFixed(1) + "x" : "–",
    "P/E (FY1)": (v) => isNum(v) ? v.toFixed(1) + "x" : "–",
    "PEG": (v) => isNum(v) ? v.toFixed(2) : "–",
    "EPS growth (FY1)": (v) => S.pct(v, 1, true),
    "Revenue growth (FY1)": (v) => S.pct(v, 1, true),
    "Net debt / market cap": (v) => S.pct(v, 0)
  };
  S.fmtMetric = (k, v) => (S.metricFormat[k] || ((x) => S.fmt(x)))(v);
  const DIV = d3.scaleLinear().domain([-2, 0, 2]).range(["#e66767", "#383835", "#3987e5"]).interpolate(d3.interpolateLab).clamp(true);
  S.div = (v, span = 2) => isNum(v) ? DIV(v * 2 / span) : "#202120";
  S.inkOn = (fill) => {
    const c = d3.lab(fill);
    return c.l > 62 ? "#0b0b0b" : "#ffffff";
  };
  S.verdictStyle = {
    "Supported": { color: "#0ca30c", icon: "✓" },
    "Weak": { color: "#fab219", icon: "~" },
    "Contradicted": { color: "#d03b3b", icon: "✕" },
    "Not visible": { color: "#898781", icon: "–" },
    "No data": { color: "#898781", icon: "?" },
    "Unknown factor": { color: "#898781", icon: "?" },
    "Not measured": { color: "#5a5955", icon: "·" }
  };
  S.el = function(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== void 0 && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    children.flat().forEach((c) => c != null && e.append(c instanceof Node ? c : document.createTextNode(c)));
    return e;
  };
  S.howTo = (...paras) => S.el(
    "details",
    { class: "howto" },
    S.el("summary", { text: "How to read this" }),
    ...paras.map((p) => S.el("p", { text: p }))
  );
  S.qarpCaution = function(short) {
    const head = S.el("b", { text: "⚠ An indicator, not a verdict: these scores can be biased." });
    if (short) return S.el("p", { class: "caution", title: "They compare each stock with its peers, rest on past accounts and analysts' forecasts, and can't see why a stock is cheap. Use them to choose what to research, not as a reason to buy or sell. The full list is on the Screener's map." }, S.el("b", { text: "⚠ An indicator, not a verdict: scores can be biased." }));
    return S.el(
      "div",
      { class: "caution", role: "note" },
      head,
      S.el(
        "ul",
        {},
        S.el("li", { text: "Relative, not absolute: value compares each stock with its own sector and quality with its industry peers, so a whole sector that is expensive (or cheap) still looks average here." }),
        S.el("li", { text: "Backward-looking and forecast-based: quality uses reported accounts, value uses analysts' next-year forecasts. One-off items, acquisitions or a commodity peak can flatter both, and forecasts can be wrong." }),
        S.el("li", { text: "Cheap for a reason: a low price can reflect real problems the numbers don't show yet (a value trap), and high quality is often already in the price." }),
        S.el("li", { text: "Choices, not facts: the quality / value weighting, the top-20 cut-off, which metrics count (banks use ROE only) and the clipping of extreme values are all judgement calls. Change them and the list changes." }),
        S.el("li", { text: "Gaps: a stock missing some data is scored on what is available, which can push it up or down." })
      ),
      S.el("div", { text: "Use the map to decide what to research next, never as a reason to buy or sell on its own." })
    );
  };
  S.stockPicker = function(opts) {
    const MAX = 40;
    const input = opts.input || S.el("input", {
      type: "search",
      class: "sp-input",
      placeholder: opts.placeholder || "Ticker or name",
      "aria-label": opts.label || "Stock"
    });
    for (const [k, v] of Object.entries({ autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list" })) input.setAttribute(k, v);
    input.removeAttribute("list");
    const list = S.el("div", { class: "sp-list" + (opts.input ? " sp-float" : ""), role: "listbox", hidden: true });
    const wrap = opts.input ? null : S.el("div", { class: "sp-wrap" }, input, list);
    if (opts.input) document.body.append(list);
    let items = [], at = -1;
    const held = opts.isHeld || ((s) => S.isHeld(s.ric));
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      at = -1;
    };
    const pick = (s) => {
      close();
      input.value = "";
      input.blur();
      opts.onPick(s);
    };
    const mark = () => [...list.children].forEach((el, i) => {
      el.classList.toggle("on", i === at);
      if (i === at) el.scrollIntoView({ block: "nearest" });
    });
    function show() {
      const q = input.value.trim().toUpperCase().replace(/\.AX$/, "");
      if (!q) {
        close();
        return;
      }
      const starts = opts.stocks.filter((s) => s.ticker.toUpperCase().startsWith(q));
      const names = opts.stocks.filter((s) => !starts.includes(s) && (s.name || "").toUpperCase().includes(q));
      const rank = (arr) => arr.sort((a, b) => held(b) - held(a) || a.ticker.localeCompare(b.ticker));
      items = [...rank(starts), ...rank(names)].slice(0, MAX);
      list.replaceChildren(...items.length ? items.map((s, i) => S.el(
        "div",
        {
          class: "sp-item",
          role: "option",
          onmousedown: (e) => {
            e.preventDefault();
            pick(s);
          },
          onmouseenter: () => {
            at = i;
            mark();
          }
        },
        S.el("b", { text: s.ticker }),
        S.el("span", { class: "sp-name", text: s.name || "" }),
        held(s) ? S.el("span", { class: "sp-held", text: "held" }) : null
      )) : [S.el("div", { class: "sp-none", text: "No match" })]);
      at = items.length ? 0 : -1;
      mark();
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (opts.input) {
        const r = input.getBoundingClientRect(), w = list.offsetWidth;
        list.style.top = `${r.bottom + 4}px`;
        list.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
      } else {
        list.classList.remove("right");
        if (list.getBoundingClientRect().right > innerWidth - 8) list.classList.add("right");
      }
    }
    input.addEventListener("input", show);
    input.addEventListener("focus", () => {
      if (input.value) show();
    });
    input.addEventListener("blur", () => setTimeout(close, 120));
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && items.length) {
        e.preventDefault();
        at = Math.min(items.length - 1, at + 1);
        mark();
      } else if (e.key === "ArrowUp" && items.length) {
        e.preventDefault();
        at = Math.max(0, at - 1);
        mark();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (items[at]) pick(items[at]);
        else if (input.value.trim() && opts.onMiss) opts.onMiss();
      } else if (e.key === "Escape") {
        close();
        if (opts.input) input.blur();
      }
    });
    if (opts.input) addEventListener("resize", close);
    return wrap;
  };
  S.tile = (label, value, delta) => S.el(
    "div",
    { class: "tile" },
    S.el("div", { class: "label", text: label }),
    S.el("div", { class: "value", text: value }),
    delta ? S.el("div", { class: "delta", text: delta }) : null
  );
  const tip = document.getElementById("tooltip");
  S.tip = {
    show(event, head, sub, rows, hint) {
      tip.replaceChildren(
        S.el("div", { class: "t-head", text: head }),
        sub ? S.el("div", { class: "t-sub", text: sub }) : "",
        ...rows.map(([k, v]) => S.el("div", { class: "t-row" }, S.el("span", { text: k }), S.el("b", { text: v }))),
        hint ? S.el("div", { class: "t-hint", text: hint }) : ""
      );
      tip.classList.add("show");
      S.tip.move(event);
    },
    move(event) {
      const pad = 14, r = tip.getBoundingClientRect();
      let x = event.clientX + pad, y = event.clientY + pad;
      if (x + r.width > innerWidth - 8) x = event.clientX - r.width - pad;
      if (y + r.height > innerHeight - 8) y = event.clientY - r.height - pad;
      tip.style.left = x + "px";
      tip.style.top = y + "px";
    },
    hide() {
      tip.classList.remove("show");
    }
  };
  S.STOCK_HINT = "Click for the full stock page ↗";
  S.stockTip = (event, s) => S.tip.show(event, s.ticker, s.name, [
    ["Extended Q", S.fmt(S.extQ(s))],
    ["QMJ exposure", S.fmt(S.styleZ(s, "QMJ"))],
    ["Weight", S.isHeld(s.ric) ? S.pct(S.fundWeight(s.ric), 1) : "not held"],
    ["Sector", s.sector || "–"]
  ], S.STOCK_HINT);
  S.barRow = function(label, v, span = 2, extra, valueText) {
    const w = Math.min(Math.abs(v || 0) / span, 1) * 50;
    const fill = S.el("div", { class: "fill", style: `background:${S.div(v, span)};width:${w}%;left:${v >= 0 ? 50 : 50 - w}%` });
    return S.el(
      "div",
      { class: "bar-row" },
      S.el("div", { class: "lbl", text: label, title: label }),
      S.el("div", { class: "track" }, S.el("div", { class: "mid" }), isNum(v) ? fill : ""),
      S.el("div", { class: "val", text: valueText ?? S.fmt(v) }),
      extra ? S.el("div", { class: "extra", text: extra }) : ""
    );
  };
  const drawer = document.getElementById("drawer");
  S.closeStock = () => {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") S.closeStock();
  });
  S.priceChips = function(ric) {
    const p = data.meta?.latest_prices?.stocks?.[ric];
    if (!p) return [];
    const [day, close, closeWeek, , vwap, vwapWeek] = p;
    const asAt = (/* @__PURE__ */ new Date(day + "T00:00")).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
    const chip = (label, value, change, title) => {
      const dir = !S.isNum(change) || change === 0 ? "" : change > 0 ? "up" : "down";
      return S.el(
        "span",
        { class: "px-chip" + (dir ? " " + dir : ""), title },
        S.el("span", { class: "lbl", text: label }),
        S.el("b", { text: S.isNum(value) ? `A$${value.toFixed(2)}` : "–" }),
        S.isNum(change) ? S.el("span", { class: "chg", text: `${dir === "up" ? "▲" : dir === "down" ? "▼" : "■"} ${S.pct(Math.abs(change), 1)} w/w` }) : null
      );
    };
    return [
      chip("Last", close, closeWeek, `Last traded price, ${asAt} (Yahoo Finance, as at the latest data update), against a week earlier`),
      chip("Last week's VWAP", vwap, vwapWeek, `Volume-weighted average price over the last ${data.meta.latest_prices.vwap_days || 5} trading days to ${asAt}, against the five trading days before. The Theses tab's upside to each target is measured from it.`)
    ];
  };
  S.stockHeader = function(s) {
    const held = S.isHeld(s.ric);
    return [
      S.el("div", { class: "d-ticker-row" }, S.el("div", { class: "d-ticker", text: s.ticker }), ...S.priceChips(s.ric)),
      S.el("div", { class: "d-name", text: s.name }),
      S.el("div", { class: "d-meta", text: `${s.sector || "–"} · ${s.group || ""}` + (held ? ` · weight ${S.pct(S.fundWeight(s.ric), 1)} vs ASX 300 ${S.pct(s.bw, s.bw < 1e-3 ? 2 : 1)}` : ` · not held (ASX 300 weight ${S.pct(s.bw, 2)})`) })
    ];
  };
  S.openStock = (ric) => S.openStockPage ? S.openStockPage(ric) : S.peekStock(ric);
  S.peekStock = function(ric) {
    const s = S.byRic.get(ric);
    if (!s) return;
    const content = [
      S.el("button", { class: "close", "aria-label": "Close", text: "×", onclick: S.closeStock }),
      ...S.stockHeader(s),
      S.openStockPage ? S.el("button", {
        class: "btn primary",
        style: "margin:0 0 12px",
        text: "Open the full stock page ↗",
        onclick: () => {
          S.closeStock();
          S.openStockPage(ric);
        }
      }) : null,
      ...S.stockBody(s, { checks: true })
    ];
    drawer.replaceChildren(...content.filter(Boolean));
    drawer.scrollTop = 0;
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
  };
  S.stockBody = function(s, opts = {}) {
    const ric = s.ric;
    const content = [
      S.el(
        "div",
        { class: "tiles" },
        S.tile("Extended Q", S.fmt(S.extQ(s)), S.isNum(s.q?.Rank) ? `rank ${s.q.Rank} · decile ${s.q.Decile}` : "not scored"),
        S.tile("QMJ exposure", S.fmt(S.styleZ(s, "QMJ")), "returns-based quality"),
        S.tile("Value z", S.fmt(s.v?.["Value z"]), s.v?.Quadrant || ""),
        S.tile("12-1m momentum", S.pct(s.risk?.["Momentum 12-1m"], 0, true), `volatility ${S.pct(s.risk?.Volatility, 0)}`)
      )
    ];
    if (opts.checks && s.ck && S.checkTiles) content.push(S.el("h4", { text: "Sense checks (Screener)" }), S.checkTiles(s, true));
    if (s.px && s.px.length > 2) content.push(S.el("h4", { text: "Price, last 52 weeks" }), sparkline(s.px));
    content.push(S.el("h4", { text: "Quality pillars (vs peers)" }));
    S.pillars.forEach((p) => content.push(S.barRow(p, S.q(s, p))));
    const info = data.settings.info_metrics || [];
    content.push(S.el("h4", { text: `Metrics in the score (peer group: ${s.peer || "–"})` }));
    Object.entries(s.mz || {}).filter(([k]) => !info.includes(k)).forEach(([k, z]) => content.push(S.barRow(k, z, 2, `value ${S.fmtMetric(k, s.m?.[k])}`)));
    content.push(S.el("h4", { text: "Other quality metrics (shown for information, not scored)" }));
    info.forEach((k) => content.push(S.barRow(
      k,
      s.mz?.[k],
      2,
      S.isNum(s.m?.[k]) ? `value ${S.fmtMetric(k, s.m[k])}` : "no data yet"
    )));
    const extra = ["FCF yield", "EV / EBIT", "P/E (FY1)", "PEG", "EPS growth (FY1)", "Net debt / market cap"];
    content.push(S.el("div", {
      class: "note",
      style: "margin-top:8px",
      text: extra.map((k) => `${k} ${S.fmtMetric(k, s.m?.[k])}`).join(" · ") + (s.m?.["Net cash"] ? " · net cash" : "")
    }));
    if (s.style?.z) {
      content.push(S.el("h4", { text: "Style exposure (z vs own sector)" }));
      data.settings.style_factors.forEach((f) => content.push(S.barRow(
        data.settings.style_names[f],
        s.style.z[f],
        2,
        `beta ${S.fmt(s.style.beta[f])} · p ${S.fmt(s.style.p[f], 2, false)}` + (s.style.stable?.[f] != null ? ` · stable in ${s.style.stable[f]}/${data.meta.style_stability_windows} windows` : "")
      )));
    }
    if (s.macro?.z) {
      content.push(S.el("h4", { text: "Macro exposure (z vs ASX 300)" }));
      data.settings.macro_factors.forEach((f) => content.push(S.barRow(
        data.settings.macro_names[f],
        s.macro.z[f],
        2,
        `beta ${S.fmt(s.macro.beta[f])} · p ${S.fmt(s.macro.p[f], 2, false)}` + (s.macro.stable?.[f] != null ? ` · stable in ${s.macro.stable[f]}/${data.meta.macro_stability_windows} windows` : "") + (f !== "Market" && s.macro.reliable?.[f] ? " · reliable" : "")
      )));
      content.push(S.el("div", { class: "note", text: `R² ${S.fmt(s.macro.r2, 2, false)}: share of weekly moves the macro factors explain.` }));
    }
    const cb = S.consOf(ric);
    if (cb) {
      content.push(S.el("h4", { text: "Price target and conviction" }));
      content.push(S.el("div", { class: "note", text: S.consLine(cb) }));
    }
    const th = data.theses?.stocks?.[ric] || [];
    if (th.length) {
      content.push(S.el("h4", { text: th.length > 1 ? `Theses (${th.length})` : "Thesis" }));
      th.forEach((t, i) => content.push(S.el(
        "div",
        { class: "note", style: "margin-bottom:6px" },
        S.el("b", { style: "color:var(--ink)", text: `${i + 1}. ${t.title || "Untitled"}` }),
        t.mispricing?.type ? ` · ${t.mispricing.type}` : "",
        t.analyst ? ` · ${t.analyst}` : ""
      )));
      content.push(S.el("button", { class: "btn", text: "Open in Theses →", onclick: () => S.openTheses && S.openTheses(ric) }));
    }
    return content;
  };
  function verdictLine(d) {
    const v = S.verdictStyle[d.verdict] || S.verdictStyle["No data"];
    return S.el(
      "div",
      { class: "bar-row", style: "grid-template-columns: 1fr auto" },
      S.el("div", { class: "lbl", text: `${d.driver} → ${d.factor} (${d.sign})` }),
      S.el("span", { class: "verdict" }, S.el("span", { class: "ic", style: `background:${v.color}`, text: v.icon }), d.verdict)
    );
  }
  S.verdictLine = verdictLine;
  function sparkline(px) {
    const w = 400, h = 56, x = d3.scaleLinear([0, px.length - 1], [2, w - 2]);
    const y = d3.scaleLinear(d3.extent(px.filter(isNum)), [h - 4, 4]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", "100%").attr("height", h);
    const line = d3.line().defined(isNum).x((_, i) => x(i)).y((v) => y(v)).curve(d3.curveMonotoneX);
    const up = px[px.length - 1] >= px[0];
    svg.append("path").attr("d", line(px)).attr("fill", "none").attr("stroke", up ? "#3987e5" : "#e66767").attr("stroke-width", 2).attr("stroke-linecap", "round");
    const last = px[px.length - 1];
    svg.append("circle").attr("cx", x(px.length - 1)).attr("cy", y(last)).attr("r", 4).attr("fill", up ? "#3987e5" : "#e66767").attr("stroke", "#151615").attr("stroke-width", 2);
    const wrap = S.el("div");
    wrap.append(svg.node(), S.el("div", { class: "note", text: `A$${last?.toFixed(2)} · ${S.pct(last / px[0] - 1, 0, true)} over 52 weeks` }));
    return wrap;
  }
  S.hbars = function(container, rows, opts = {}) {
    const fmt = opts.format || ((v) => S.fmt(v));
    const W = Math.max(320, container.clientWidth || 600), rowH = 26, M = { l: opts.left || 64, r: 64, t: 6, b: 6 };
    const H = M.t + M.b + rows.length * rowH;
    const m = opts.span || (d3.max(rows, (r) => Math.abs(r.value)) || 1) * 1.05;
    const x = d3.scaleLinear([-m, m], [M.l + 52, W - M.r]);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", opts.label || "bar chart");
    svg.append("line").attr("class", "zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", H);
    const g = svg.selectAll("g.r").data(rows).join("g").attr("class", "r clickable").attr("transform", (d, i) => `translate(0,${M.t + i * rowH})`).on("pointerenter", (e, d) => {
      d3.select(e.currentTarget).select("path").attr("opacity", 0.8);
      S.tip.show(e, d.label, d.sub, d.tip || [["Value", fmt(d.value)]], d.ric ? S.STOCK_HINT : null);
    }).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", (e) => {
      d3.select(e.currentTarget).select("path").attr("opacity", 1);
      S.tip.hide();
    }).on("click", (e, d) => d.ric && S.openStock(d.ric));
    g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rowH);
    g.append("path").attr("fill", (d) => opts.color ? opts.color(d) : S.div(d.value, m)).attr("d", (d) => {
      const x0 = x(0), x1 = x(d.value), y = (rowH - 14) / 2, h = 14, r = Math.min(1.5, Math.abs(x1 - x0));
      if (Math.abs(x1 - x0) < 0.5) return "";
      return x1 > x0 ? `M${x0},${y}H${x1 - r}Q${x1},${y} ${x1},${y + r}V${y + h - r}Q${x1},${y + h} ${x1 - r},${y + h}H${x0}Z` : `M${x0},${y}H${x1 + r}Q${x1},${y} ${x1},${y + r}V${y + h - r}Q${x1},${y + h} ${x1 + r},${y + h}H${x0}Z`;
    });
    g.append("text").attr("x", M.l - 10).attr("y", rowH / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).attr("fill", "#f0efec").text((d) => d.label);
    g.append("text").attr("y", rowH / 2 + 4).attr("font-size", 11.5).attr("fill", "#c3c2b7").attr("x", (d) => d.value >= 0 ? x(Math.max(d.value, 0)) + 6 : x(Math.min(d.value, 0)) - 6).attr("text-anchor", (d) => d.value >= 0 ? "start" : "end").text((d) => d.text ?? fmt(d.value));
    container.replaceChildren(svg.node());
  };
  S.lollipops = function(box, rows, opts = {}) {
    const same = opts.same ?? 0.03, fmt = opts.fmt || ((v) => S.fmt(v));
    const W = Math.max(320, box.clientWidth || 480), M = { l: 240, r: 64, t: 10, b: 28 };
    const rowH = Math.max(56, Math.min(110, ((opts.matchHeight || 0) - M.t - M.b) / rows.length || 0));
    const H = M.t + M.b + rows.length * rowH;
    const m = Math.max(opts.span ?? 0.2, d3.max(rows, (d) => Math.abs(d.value || 0)) * 1.25);
    const x = d3.scaleLinear([-m, m], [M.l, W - M.r]);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", opts.label || "Portfolio tilts");
    svg.append("g").selectAll("line").data(x.ticks(5)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("g").selectAll("text").data(x.ticks(5)).join("text").attr("class", "tick").attr("x", x).attr("y", H - 8).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 1));
    const g = svg.selectAll("g.r").data(rows).join("g").attr("class", "r" + (opts.onPick ? " clickable" : "")).attr("transform", (d, i) => `translate(0,${M.t + i * rowH})`).on("click", (e, d) => opts.onPick && opts.onPick(d.key)).on("pointerenter", (e, d) => S.tip.show(
      e,
      d.label,
      d.meaning,
      opts.tip ? opts.tip(d) : [["Value", fmt(d.value)]],
      opts.onPick ? "Click to see which holdings create it" : null
    )).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide);
    g.append("rect").attr("width", W).attr("height", rowH - 2).attr("rx", 2).attr("fill", (d) => d.key === opts.selected ? "rgba(255,255,255,0.05)" : "transparent");
    const mid = rowH / 2;
    g.append("text").attr("x", 12).attr("y", mid - 3).attr("font-size", 13.5).attr("font-weight", (d) => d.key === opts.selected ? 600 : 400).attr("fill", "#f0efec").text((d) => d.label);
    g.append("text").attr("x", 12).attr("y", mid + 14).attr("font-size", 12).attr("fill", "#898781").text((d) => d.meaning || "");
    const col = (d) => !S.isNum(d.value) || Math.abs(d.value) < same ? "#898781" : S.div(d.value, m);
    g.filter((d) => S.isNum(d.value)).append("line").attr("x1", x(0)).attr("x2", (d) => x(d.value)).attr("y1", mid).attr("y2", mid).attr("stroke", col).attr("stroke-width", 3);
    g.filter((d) => S.isNum(d.value)).append("circle").attr("cx", (d) => x(d.value)).attr("cy", mid).attr("r", 8).attr("fill", col).attr("stroke", "#151615").attr("stroke-width", 2);
    g.append("text").attr("x", W - 8).attr("y", mid + 5).attr("text-anchor", "end").attr("font-size", 14).attr("font-weight", 600).attr("fill", "#f0efec").text((d) => fmt(d.value));
    box.replaceChildren(svg.node());
  };
  S.tilts = function(box, factors, names, getFor, opts = {}) {
    const rows = factors.map((f) => ({ f, ...S.exposure(getFor(f)) }));
    const W = Math.max(320, box.clientWidth || 480), rowH = 44, M = { l: 130, r: 56, t: 10, b: 24 };
    const H = M.t + M.b + rows.length * rowH;
    const m = Math.max(opts.minSpan ?? 0.6, d3.max(rows, (r) => Math.max(Math.abs(r.portfolio), Math.abs(r.benchmark)))) * 1.15;
    const x = d3.scaleLinear([-m, m], [M.l, W - M.r]);
    const svg = d3.create("svg").attr("width", W).attr("height", H);
    svg.append("g").selectAll("line").data(x.ticks(5)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("g").selectAll("text").data(x.ticks(5)).join("text").attr("class", "tick").attr("x", x).attr("y", H - 6).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 1));
    const g = svg.selectAll("g.r").data(rows).join("g").attr("class", "r clickable").attr("transform", (d, i) => `translate(0,${M.t + i * rowH})`).on("click", (e, d) => opts.onPick && opts.onPick(d.f)).on("pointerenter", (e, d) => S.tip.show(e, names[d.f], null, [
      ["Portfolio", S.fmt(d.portfolio)],
      ["ASX 300", S.fmt(d.benchmark)],
      ["Difference", S.fmt(d.active)],
      ...opts.tip ? opts.tip(d) : []
    ])).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide);
    g.append("rect").attr("width", W).attr("height", rowH).attr("fill", (d) => d.f === opts.selected ? "rgba(255,255,255,0.05)" : "transparent");
    g.append("text").attr("x", 10).attr("y", rowH / 2 + 4).attr("font-size", 12.5).attr("fill", (d) => d.f === opts.selected ? "#f0efec" : "#c3c2b7").text((d) => names[d.f]);
    g.append("rect").attr("y", rowH / 2 - 8).attr("height", 16).attr("rx", 1.5).attr("x", (d) => Math.min(x(0), x(d.portfolio))).attr("width", (d) => Math.abs(x(d.portfolio) - x(0))).attr("fill", (d) => S.div(d.portfolio, m));
    g.append("line").attr("x1", (d) => x(d.benchmark)).attr("x2", (d) => x(d.benchmark)).attr("y1", rowH / 2 - 12).attr("y2", rowH / 2 + 12).attr("stroke", "#c3c2b7").attr("stroke-width", 2);
    g.append("text").attr("x", W - 6).attr("y", rowH / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).attr("fill", "#f0efec").text((d) => S.fmt(d.portfolio));
    box.replaceChildren(svg.node());
  };
  S.heatTable = function(container, columns, rows, opts = {}) {
    let sortCol = opts.sortCol ?? 0, asc = false;
    const table = S.el("table", { class: "heat" });
    function draw() {
      const c = columns[sortCol];
      const sorted = [...rows].sort((a, b) => {
        const va = c.sortGet ? c.sortGet(a) : c.get(a), vb = c.sortGet ? c.sortGet(b) : c.get(b);
        const na = S.isNum(va) ? va : -Infinity, nb = S.isNum(vb) ? vb : -Infinity;
        return asc ? na - nb : nb - na;
      });
      const head = S.el(
        "tr",
        {},
        S.el("th", { text: opts.nameLabel || "Stock", scope: "col" }),
        ...columns.map((col, i) => S.el("th", {
          scope: "col",
          text: col.label,
          title: col.title || "Sort by " + col.label,
          "aria-sort": i === sortCol ? asc ? "ascending" : "descending" : null,
          onclick: () => {
            asc = sortCol === i ? !asc : false;
            sortCol = i;
            draw();
          }
        }))
      );
      const body = sorted.map((s) => S.el(
        "tr",
        { class: "stock-link", title: "Open the full stock page", onclick: () => S.openStock(s.ric) },
        S.el("td", { class: "name" }, s.ticker, S.el("span", { class: "go", text: "↗" }), S.el("small", { text: opts.sub ? opts.sub(s) : s.sector || "" })),
        ...columns.map((col) => cell(col, col.get(s), col.bold && col.bold(s), col.suffix && col.suffix(s), col.faded && col.faded(s)))
      ));
      const foot = (opts.footer || []).map((f) => S.el(
        "tr",
        { class: "total" },
        S.el("td", { class: "name", text: f.label }),
        ...columns.map((col) => cell(col, f.get(col)))
      ));
      table.replaceChildren(S.el("thead", {}, head), S.el("tbody", {}, ...body, ...foot));
    }
    function cell(col, v, bold, suffix, faded) {
      const txt = col.format ? col.format(v) : S.fmt(v);
      if (col.color === false || !S.isNum(v)) return S.el("td", { text: txt, style: col.color === false ? "color:var(--ink-2)" : "color:var(--muted)" });
      const bg = S.div(col.shade ? col.shade(v) : v, col.span || 2);
      const td = S.el("td", { text: txt, style: `background:${bg};color:${S.inkOn(bg)}${bold ? ";font-weight:700" : ""}${faded ? ";opacity:.32" : ""}` });
      if (suffix != null && suffix !== "") td.append(S.el("sup", { text: " " + suffix, style: "opacity:.75;font-size:10px;font-weight:400" }));
      return td;
    }
    draw();
    container.replaceChildren(table);
  };
  S.tabs = {};
  S.register = (name, render, opts = {}) => {
    S.tabs[name] = { render, dirty: true, ...opts, sub: opts.initial ?? null };
  };
  S.subOf = (name) => S.tabs[name]?.sub;
  S.onHoldingsChange(() => Object.values(S.tabs).forEach((t) => t.dirty = true));
  S.TEAMS = [
    ["Consumer", ["Consumer Discretionary", "Consumer Staples"]],
    ["Financials", ["Financials"]],
    ["Health Care", ["Health Care"]],
    ["Industrials", ["Industrials"]],
    ["IT and Comms", ["IT", "Communication Services"]],
    ["Materials and Energy", ["Materials", "Energy"]],
    ["Real Estate and Utilities", ["Real Estate", "Utilities"]]
  ];
  const TEAM_OF = new Map(S.TEAMS.flatMap(([team, sectors]) => sectors.map((sec) => [sec, team])));
  S.teamOf = (s) => TEAM_OF.get(s?.sector) || "Other";
  const words = (t) => String(t || "").toLowerCase().replace(/&/g, " and ").replace(/healthcare/g, "health care").split(/[^a-z]+/).filter((w) => w && w !== "and").sort().join(" ");
  S.teamName = (t) => (S.TEAMS.find(([name]) => words(name) === words(t)) || [t || "Other"])[0];
  S.consOf = (ric) => data.views?.stocks?.[ric] || null;
  S.consPct = (v, d = 0) => S.isNum(v) ? (v > 0 ? "+" : "") + (v * 100).toFixed(d).replace("-", "−") + "%" : "–";
  S.consLine = (b) => [
    `Conviction ${b.conviction > 0 ? b.conviction.toFixed(2) : "not set (c = 0)"}`,
    b.target ? `fund target A$${b.target.toFixed(2)} (${b.target_from === "team" ? "sector team" : "consensus: " + (b.why || "no team target")}, ${Math.round(b.months)} months): ${S.consPct(b.to_target)} from A$${S.isNum(b.price) ? b.price.toFixed(2) : "–"} (last week's VWAP), ${S.consPct(b.ret, 1)} a year with dividends` : "no target price",
    b.cons_tp ? `consensus target A$${b.cons_tp.toFixed(2)} (${S.consPct(b.cons_to_target)})` : "no consensus target"
  ].join(" · ");
  let backend = null;
  S.backend = () => backend || (backend = (async () => {
    if (!location.protocol.startsWith("http")) return { mode: "file" };
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      if (r.ok) {
        const st = await r.json();
        return { mode: st.mode || "local", status: st };
      }
    } catch (e) {
    }
    return { mode: "file" };
  })());
  S.backend = () => Promise.resolve({ mode: "file" });
  S.refreshBackend = () => S.backend();
  S.api = async function(path, opts = {}) {
    if (S.DEMO) throw new Error("This is a read-only demo, so nothing is saved.");
    let r;
    try {
      r = await fetch(path, { cache: "no-store", ...opts });
    } catch (e) {
      throw new Error("Couldn't reach the dashboard's server, so nothing was saved. Check the connection and try again.");
    }
    if (r.status === 401) throw new Error("You've been signed out. Reload the page and enter the password: your unsaved edits are kept in this browser.");
    try {
      return await r.json();
    } catch (e) {
      return { ok: false, error: `Unexpected reply from the server (${r.status}).` };
    }
  };
  S.userName = function(ask = true) {
    let name = "";
    try {
      name = localStorage.getItem("smifdemo.user.name") || "";
    } catch (e) {
    }
    if (!name && ask) {
      name = (prompt("Your name, so the team can see who saved this (asked once on this browser):") || "").trim().slice(0, 80);
      try {
        if (name) localStorage.setItem("smifdemo.user.name", name);
      } catch (e) {
      }
    }
    return name;
  };
  const DEV = "smifdemo.dev";
  S.isDev = () => false;
  S.setDev = (on) => {
    try {
      if (on) localStorage.setItem(DEV, "1");
      else localStorage.removeItem(DEV);
    } catch (e) {
    }
  };
  S.backend().then((b) => {
    if (b.status?.test) {
      document.body.classList.add("is-test");
      document.body.append(S.el("a", {
        class: "test-badge",
        href: "#inputs/developer",
        title: "Open the developer panel",
        text: `TEST SITE · ${b.status.branch}`,
        onclick: (e) => {
          e.preventDefault();
          S.show && S.show("inputs", "developer");
        }
      }));
      if (!S.isDev()) {
        S.setDev(true);
        S.refreshSubs && S.refreshSubs();
      }
    }
    if (b.mode !== "cloud") return;
    S.api("/api/theses").then((j) => {
      if (j && j.stocks) data.theses = j;
    }).catch(() => {
    });
    S.api("/api/assumptions").then((j) => {
      if (j && "current" in j) data.assumptions = j;
    }).catch(() => {
    });
    watchForNewData();
  });
  S.watchForNewData = watchForNewData;
  function watchForNewData() {
    const loaded2 = data.meta?.built;
    let dismissed = null, busy = false;
    const bar = S.el("div", { class: "newdata-banner", role: "status", hidden: true });
    document.body.append(bar);
    const check = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const s = await (await fetch(`data/update_status.json?ts=${Date.now()}`, { cache: "no-store" })).json();
        if (s?.built && s.built !== loaded2 && s.built !== dismissed && ["ok", "ok_with_warnings"].includes(s.state)) {
          bar.replaceChildren(
            S.el("span", { text: `New data was published (${s.built}${s.by ? ", by " + s.by : ""}).` }),
            S.el("button", { class: "btn primary", text: "Reload", onclick: () => location.reload() }),
            S.el("button", { class: "btn", text: "Later", onclick: () => {
              dismissed = s.built;
              bar.hidden = true;
            } })
          );
          bar.hidden = false;
        }
      } catch (e) {
      }
      busy = false;
    };
    setInterval(check, 3 * 6e4);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) check();
    });
  }
  return S;
})();
