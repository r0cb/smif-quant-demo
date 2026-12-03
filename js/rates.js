(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const isNum = S.isNum;
  const MT = S.data.meta.macro_team || {};
  const PF = MT.rates_prefill || {};
  let doc = S.data.assumptions && "current" in S.data.assumptions ? S.data.assumptions : { current: null, history: [] };
  let server, fetched = false, message = null;
  const results = window.SMIF_RATES.results;
  const STATUS = new Map((MT.status || []).map((r) => [r.id, r]));
  const SRC = { rba: "RBA", abs: "ABS", fred: "FRED", yahoo: "Yahoo", damodaran: "Damodaran" };
  const fromSeries = (...ids) => {
    for (const id of ids) {
      const r = STATUS.get(id);
      if (r && isNum(r.value)) return { value: +r.value.toFixed(r.id === "dam_vol_multiplier" ? 2 : 3), hint: `${SRC[r.source] || r.source}, ${r.last}`, id };
    }
    return { value: null, hint: "no data" };
  };
  const LATEST = {
    gov_yield: fromSeries("au_10y"),
    default_spread: { ...fromSeries("dam_au_default_spread"), note: "0 while Australia is rated Aaa" },
    div_yield: { value: isNum(PF.div_yield) ? +PF.div_yield.toFixed(2) : null, hint: PF.div_yield_window ? `S&P/ASX 200, trailing 12 months (${PF.div_yield_window})` : "no data" },
    buyback_yield: { value: 0, hint: "no free source; ASX buybacks are small" },
    growth_5y: { value: isNum(PF.growth_1y) ? +PF.growth_1y.toFixed(1) : null, hint: isNum(PF.growth_1y) ? `ASX 300 consensus EPS growth for the next year (${PF.growth_stocks} stocks): a 5-year view is usually lower` : "no data" },
    terminal_g: { value: null, hint: "blank = the risk-free rate (Damodaran's default)" },
    mature_erp: fromSeries("dam_mature_erp"),
    vol_multiplier: fromSeries("dam_vol_multiplier"),
    payout: { value: 70, hint: "used only for the value sensitivity" }
  };
  const latestInputs = () => Object.fromEntries(Object.entries(LATEST).map(([k, x]) => [k, x.value]));
  let state = doc.current ? { v: { ...doc.current.inputs }, method: doc.current.method, beta: doc.current.beta } : { v: latestInputs(), method: "country", beta: "blume" };
  const p2 = (x, d = 2) => isNum(x) ? x.toFixed(d).replace("-", "−") + "%" : "–";
  const METHOD = { implied: "implied method", country: "mature market + country method" };
  async function fetchLatest() {
    fetched = true;
    const b = await S.backend();
    server = b.mode === "file" ? null : b.mode;
    if (!server) return;
    try {
      const j = await S.api("/api/assumptions");
      if (j && "current" in j) doc = j;
    } catch (e) {
      message = ["err", e.message];
    }
  }
  S.adoptedRates = () => doc.current || null;
  S.ratesLatest = async () => {
    if (!fetched) await fetchLatest();
    return doc.current || null;
  };
  async function adopt(analyst, note) {
    if (S.DEMO) {
      S.demoNote();
      return;
    }
    const version = { inputs: state.v, method: state.method, beta: state.beta, analyst, note };
    if (server) {
      try {
        const j = await S.api("/api/assumptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(version) });
        if (!j.ok) {
          message = ["err", j.error || "Not saved."];
          return;
        }
        doc = j.doc;
        S.data.assumptions = j.doc;
        S.dcf?.refresh?.();
        message = ["ok", `Adopted: risk-free ${p2(doc.current.results.rf)}, ERP ${p2(doc.current.results.erp)}. ` + (server === "cloud" ? "Saved for the fund (every earlier version is kept in the history below)." : "Saved to inputs/fund_assumptions.json.")];
      } catch (e) {
        message = ["err", e.message];
      }
    } else {
      const now = (/* @__PURE__ */ new Date()).toISOString().slice(0, 16).replace("T", " ");
      const res = results(state.v, state.method);
      const cur = { ...version, adopted: now, results: { rf: res.rf, erp: res.erp, coe_market: res.coe } };
      doc = { format: "SMIF fund assumptions v1", current: cur, history: doc.current ? [doc.current, ...doc.history] : doc.history };
      const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), download: "fund_assumptions.json" });
      document.body.append(a);
      a.click();
      a.remove();
      message = ["ok", "Downloaded fund_assumptions.json: put it in the dashboard's inputs folder so everyone gets it with the next update."];
    }
  }
  S.renderRates = async function(panel) {
    if (!fetched) await fetchLatest();
    const page = S.el("div", { class: "page" });
    const cur = doc.current;
    page.append(
      S.el("h2", { text: "Macro: rates" }),
      S.el("p", { class: "lead", text: "The fund's discount rates, built Damodaran's way: a risk-free rate plus an equity risk premium (ERP). The analysts set the inputs below and Adopt makes them the fund's numbers." })
    );
    const headTiles = S.el("div", { class: "tiles rt-tiles" });
    page.append(S.el(
      "div",
      { class: "card rt-head" + (cur ? "" : " none") },
      S.el("h3", { text: "The fund's numbers" }),
      headTiles,
      S.el("div", { class: "rt-meta", text: cur ? `Adopted ${cur.adopted}${cur.analyst ? " by " + cur.analyst : ""}, ${METHOD[cur.method] || cur.method} for the ERP.${cur.note ? " " + cur.note : ""}` : "Nothing adopted yet: these come from the latest data in the boxes below. Check them, then Adopt." })
    ));
    if (cur) headTiles.append(
      S.tile("Risk-free rate", p2(cur.results.rf), "10-year bond less default spread"),
      S.tile("Equity risk premium", p2(cur.results.erp), METHOD[cur.method] || cur.method),
      S.tile("Market cost of equity", p2(cur.results.coe_market), "risk-free + ERP (beta 1)")
    );
    if (message) page.append(S.el("div", { class: "msg " + message[0], text: message[1] }));
    page.append(S.howTo(
      "1. Risk-free rate: the Australian 10-year government bond yield, less Australia's default spread. Damodaran only counts a government bond as risk-free if the government can't default; Australia is rated Aaa, so the spread is 0 and the risk-free rate is the bond yield.",
      "2. Equity risk premium, two methods (pick the one the fund uses). Implied: the expected return r at which today's market price equals the present value of its cash flows (dividends + buybacks) growing for five years, then growing at the terminal rate forever; ERP = r − risk-free. Mature market + country: Damodaran's ERP for a mature market plus a country risk premium (the default spread × how much more volatile shares are than bonds). At Aaa the country premium is 0.",
      "Each box starts from the fund's adopted numbers (or, before anything is adopted, the latest data). The line under a box shows the latest value from the data pipeline and where it comes from; click it to use it.",
      "Cost of equity = risk-free + beta × ERP. Betas are plain 3-year weekly betas against the ASX 300; Blume's adjustment (0.67 × beta + 0.33) pulls them toward 1."
    ));
    const rfCard = S.el("div", { class: "card" }, S.el("h3", { text: "1. Risk-free rate (A$)" }));
    const erpCard = S.el("div", { class: "card" }, S.el("h3", { text: "2. Equity risk premium" }));
    page.append(S.el("div", { class: "grid-2" }, rfCard, erpCard));
    const adoptCard = S.el("div", { class: "card" }, S.el("h3", { text: "3. What these inputs give" }));
    const holdCard = S.el("div", { class: "card" });
    const histCard = S.el("div", { class: "card" }, S.el("h3", { text: "History" }));
    page.append(adoptCard, holdCard);
    const lines = {};
    const box = (key, label, unit, card, opt = {}) => {
      const L = LATEST[key] || {};
      const inp = S.el("input", { type: "number", step: opt.step || "0.01", value: state.v[key] ?? "", placeholder: opt.placeholder || "", "aria-label": label });
      inp.addEventListener("input", () => {
        state.v[key] = inp.value === "" ? null : +inp.value;
        update();
      });
      const use = S.el("button", {
        class: "linkish",
        text: isNum(L.value) ? `latest ${L.value}${unit === "%" ? "%" : unit === "x" ? "×" : ""}` : "latest: –",
        title: "Use the latest value",
        onclick: () => {
          state.v[key] = L.value;
          inp.value = L.value ?? "";
          update();
        }
      });
      card.append(S.el(
        "div",
        { class: "rt-box" },
        S.el("label", { text: label }),
        S.el("div", { class: "rt-in" }, inp, S.el("span", { class: "unit", text: unit })),
        S.el("div", { class: "rt-hint" }, use, ` · ${[L.hint, L.note].filter(Boolean).join(": ")}`)
      ));
    };
    const line = (card, key) => {
      const e = S.el("div", { class: "rt-line" });
      card.append(e);
      lines[key] = e;
    };
    box("gov_yield", "Australian 10-year government bond yield", "%", rfCard);
    box("default_spread", "Australia's default spread", "%", rfCard);
    line(rfCard, "rf");
    const methodSeg = S.el(
      "div",
      { class: "seg", role: "group", "aria-label": "ERP method the fund uses" },
      ...[["implied", "Implied (ASX)"], ["country", "Mature market + country"]].map(([k, t]) => S.el("button", { "aria-pressed": String(state.method === k), text: t, onclick: (e) => {
        state.method = k;
        methodSeg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.target)));
        update();
      } }))
    );
    erpCard.append(S.el("div", { class: "controls", style: "margin-bottom:8px" }, S.el("span", { class: "note", text: "The fund uses:" }), methodSeg));
    const imp = S.el("div", { class: "rt-method", "data-m": "implied" }, S.el("div", { class: "rt-sub", text: "Implied ERP for the ASX" }));
    const ctry = S.el("div", { class: "rt-method", "data-m": "country" }, S.el("div", { class: "rt-sub", text: "Mature market ERP + country risk premium" }));
    erpCard.append(imp, ctry);
    box("div_yield", "Dividend yield", "%", imp);
    box("buyback_yield", "Buyback yield", "%", imp);
    box("growth_5y", "Expected growth in cash flows, years 1-5", "%", imp, { step: "0.1" });
    box("terminal_g", "Terminal growth", "%", imp, { placeholder: "= risk-free" });
    line(imp, "implied");
    box("mature_erp", "Mature market ERP (Damodaran)", "%", ctry);
    box("vol_multiplier", "Equity / bond volatility multiplier", "x", ctry, { step: "0.01" });
    line(ctry, "country");
    const liveTiles = S.el("div", { class: "tiles" });
    const who = S.el("input", { type: "text", placeholder: "Your name", "aria-label": "Analyst", value: S.userName(false) });
    const why = S.el("textarea", { rows: 2, placeholder: "Why these numbers (e.g. country method: Damodaran's 4.23% with Australia at Aaa; implied method cross-checks at 4.26%)" });
    adoptCard.append(
      liveTiles,
      S.el("div", { class: "controls" }, S.el("label", { class: "slider" }, "Analyst", who)),
      why,
      S.el(
        "div",
        { class: "controls", style: "margin-top:8px" },
        S.el("button", { class: "btn primary", text: server ? "Adopt as the fund's numbers" : "Adopt (download the file)", onclick: async () => {
          await adopt(who.value.trim() || (server === "cloud" ? S.userName() : ""), why.value.trim());
          S.renderRates(panel);
        } }),
        S.el("button", { class: "btn", text: "Reset boxes to the latest data", onclick: () => {
          state.v = latestInputs();
          S.renderRates(panel);
        } }),
        cur ? S.el("button", { class: "btn", text: "Reset boxes to the adopted numbers", onclick: () => {
          state = { v: { ...cur.inputs }, method: cur.method, beta: cur.beta };
          S.renderRates(panel);
        } }) : null
      )
    );
    const betaSeg = S.el(
      "div",
      { class: "seg", role: "group", "aria-label": "Beta" },
      ...[["blume", "Blume-adjusted beta"], ["raw", "Raw beta"]].map(([k, t]) => S.el("button", {
        "aria-pressed": String(state.beta === k),
        text: t,
        onclick: (e) => {
          state.beta = k;
          betaSeg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.target)));
          update();
        }
      }))
    );
    const payoutBox = S.el("div", {});
    box("payout", "Payout ratio (for the sensitivity)", "%", payoutBox, { step: "1" });
    const tableBox = S.el("div", { style: "overflow-x:auto" });
    holdCard.append(
      S.el("h3", { text: "4. What it means for the holdings" }),
      S.el("p", { class: "sub", text: "Each holding's cost of equity = risk-free + beta × ERP, at the inputs above. The last column is a rough value sensitivity: if the cost of equity rises 0.5 points with cash flows unchanged, value falls by about 0.5 / (payout × forward earnings yield). Long-duration (high P/E) stocks move most." }),
      S.el("div", { class: "controls" }, betaSeg, payoutBox),
      tableBox
    );
    const hist = [cur, ...doc.history || []].filter(Boolean);
    const notes = (MT.notes || []).filter((n) => /risk-free|equity risk|cost of|beta/i.test(n.section || ""));
    if (hist.length) histCard.append(S.el(
      "table",
      { class: "plain" },
      S.el("thead", {}, S.el("tr", {}, ...["Adopted", "By", "Method", "Risk-free", "ERP", "Market CoE", "Note"].map((h, i) => S.el("th", { class: i < 3 || i === 6 ? "l" : "", text: h })))),
      S.el("tbody", {}, ...hist.map((h) => S.el(
        "tr",
        { style: "cursor:default" },
        S.el("td", { class: "l", text: h.adopted }),
        S.el("td", { class: "l", text: h.analyst || "–" }),
        S.el("td", { class: "l", text: h.method }),
        S.el("td", { text: p2(h.results?.rf) }),
        S.el("td", { text: p2(h.results?.erp) }),
        S.el("td", { text: p2(h.results?.coe_market) }),
        S.el("td", { class: "l note", text: h.note || "" })
      )))
    ));
    if (notes.length) histCard.append(
      S.el("div", { class: "rt-sub", style: "margin-top:12px", text: "Macro_Notes" }),
      S.el("ul", { class: "note" }, ...notes.map((n) => S.el("li", { text: `${n.date || ""} · ${n.section} · ${n.value || ""}: ${n.note} (${n.author || "–"})` })))
    );
    if (hist.length || notes.length) page.append(histCard);
    function update() {
      const r = results(state.v, state.method);
      const v = state.v, spread = v.default_spread || 0;
      lines.rf.textContent = `Risk-free = ${p2(v.gov_yield)} − ${p2(spread)} = ${p2(r.rf)}`;
      lines.implied.textContent = isNum(r.r) ? `Solve for r: today's price = PV of cash flows starting at ${p2((v.div_yield || 0) + (v.buyback_yield || 0))} of the price, growing ${p2(v.growth_5y, 1)} a year for 5 years, then ${p2(r.tg)} forever → r = ${p2(r.r)}; ERP = ${p2(r.r)} − ${p2(r.rf)} = ${p2(r.erpImplied)}` : "Implied ERP: fill the dividend yield and growth (the terminal growth must be below the expected return).";
      lines.country.textContent = `Country risk premium = default spread ${p2(spread)} (box 1) × ${isNum(v.vol_multiplier) ? v.vol_multiplier.toFixed(2) : "1"} = ${p2(r.crp)}; ERP = ${p2(v.mature_erp)} + ${p2(r.crp)} = ${p2(r.erpCountry)}`;
      imp.classList.toggle("on", state.method === "implied");
      ctry.classList.toggle("on", state.method === "country");
      const vs = (x, a) => cur && isNum(x) && isNum(a) ? `${x - a >= 0 ? "+" : "−"}${Math.abs(x - a).toFixed(2)} pts vs the fund's` : null;
      const tiles = [
        S.tile("Risk-free rate", p2(r.rf), vs(r.rf, cur?.results.rf) || "10-year bond less default spread"),
        S.tile("Equity risk premium", p2(r.erp), vs(r.erp, cur?.results.erp) || (state.method === "implied" ? `implied (country method: ${p2(r.erpCountry)})` : `country (implied: ${p2(r.erpImplied)})`)),
        S.tile("Market cost of equity", p2(r.coe), vs(r.coe, cur?.results.coe_market) || "risk-free + ERP (beta 1)")
      ];
      liveTiles.replaceChildren(...tiles);
      if (!cur) headTiles.replaceChildren(...tiles.map((t) => t.cloneNode(true)));
      drawHoldings(tableBox, r);
    }
    function drawHoldings(boxEl, r) {
      const payout = (isNum(state.v.payout) ? state.v.payout : 70) / 100;
      const rows = S.held().map((s) => {
        const raw = s.risk?.["Beta (3y)"], blume = isNum(raw) ? 0.67 * raw + 0.33 : NaN;
        const beta = state.beta === "raw" ? raw : blume;
        const coe = r.rf + beta * r.erp, ey = s.m?.["Earnings yield (FY1)"];
        const sens = isNum(ey) && ey > 0 ? -0.5 / (payout * ey * 100) : NaN;
        return { s, w: S.weights().get(s.ric) || 0, raw, blume, coe, sens };
      }).sort((a, b) => b.w - a.w);
      const wsum = d3.sum(rows.filter((x) => isNum(x.coe)), (x) => x.w);
      const pc = d3.sum(rows.filter((x) => isNum(x.coe)), (x) => x.w * x.coe) / wsum;
      const ps = d3.sum(rows.filter((x) => isNum(x.sens)), (x) => x.w * x.sens) / d3.sum(rows.filter((x) => isNum(x.sens)), (x) => x.w);
      const pct = (x) => isNum(x) ? (x * 100).toFixed(1).replace("-", "−") + "%" : "–";
      boxEl.replaceChildren(S.el(
        "table",
        { class: "plain" },
        S.el("thead", {}, S.el("tr", {}, ...["Holding", "Weight", "Beta (3y)", "Blume beta", "Cost of equity", "Value if CoE +0.5 pts"].map((h, i) => S.el("th", { class: i ? "" : "l", text: h })))),
        S.el(
          "tbody",
          {},
          ...rows.map((x) => S.el(
            "tr",
            { class: "stock-link", title: "Open the full stock page", onclick: () => S.openStock(x.s.ric) },
            S.el("td", { class: "l" }, S.el("b", { text: x.s.ticker }), " ", S.el("span", { class: "note", text: x.s.name })),
            S.el("td", { text: S.pct(x.w, 1) }),
            S.el("td", { text: S.fmt(x.raw, 2, false) }),
            S.el("td", { text: S.fmt(x.blume, 2, false) }),
            S.el("td", { text: p2(x.coe) }),
            S.el("td", { text: pct(x.sens) })
          )),
          S.el(
            "tr",
            { class: "total-row", style: "cursor:default" },
            S.el("td", { class: "l" }, S.el("b", { text: "Portfolio (weighted)" })),
            S.el("td", { text: "100%" }),
            S.el("td"),
            S.el("td"),
            S.el("td", {}, S.el("b", { text: p2(pc) })),
            S.el("td", {}, S.el("b", { text: pct(ps) }))
          )
        )
      ));
    }
    panel.replaceChildren(page);
    update();
  };
})();
