(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-screener");
  const isNum = S.isNum, CK = S.data.meta.checks || {};
  const SHARE = "smifdemo.qarp.share";
  const startShare = () => {
    const st = S.data.settings, w = st.qarp_quality_weight;
    try {
      const v = parseFloat(localStorage.getItem(SHARE));
      if (v >= 0 && v <= 1) return v;
    } catch (e) {
    }
    return isNum(st.qarp_quality_share) ? st.qarp_quality_share : isNum(w) ? w / (1 + w) : 0.5;
  };
  const state = {
    q: startShare(),
    preset: "overview",
    universe: "all",
    team: "All",
    sector: "All",
    search: "",
    decile: 10,
    maxFlags: 5,
    minCheap: 0,
    fcf: false,
    roe: false,
    sortKey: "qarp",
    asc: false,
    lastView: "table"
  };
  S.qarpShare = () => state.q;
  const view = () => {
    const t = S.tabs.screener;
    if (!t.sub) t.sub = state.lastView;
    return t.sub;
  };
  const ck = (s) => s.ck || {};
  const qz = (s) => s.v?.["Quality z"], vz = (s) => s.v?.["Value z"];
  const score = (s) => isNum(qz(s)) && isNum(vz(s)) ? state.q * qz(s) + (1 - state.q) * vz(s) : NaN;
  const pctOf = (x) => `${+(x * 100).toFixed(1)}%`;
  const shareText = () => `quality ${pctOf(state.q)} · value ${pctOf(1 - state.q)}`;
  function parseShare(text) {
    const t = String(text).trim().replace(/\s+/g, "");
    let m;
    if (m = t.match(/^(\d+(?:\.\d+)?|\.\d+)%$/)) return +m[1] / 100;
    if (m = t.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/)) return +m[2] > 0 ? +m[1] / +m[2] : NaN;
    if (m = t.match(/^(\d+(?:\.\d+)?|\.\d+)$/)) return +m[1] <= 1 ? +m[1] : +m[1] / 100;
    return NaN;
  }
  const pctFmt = (v) => S.pct(v, 1, true);
  const has = (k) => S.data.universe.some((s) => isNum(ck(s)[k]));
  const needs = (k, sheet, hint) => has(k) ? hint : `needs ${sheet} sheet`;
  const PEY = CK.pe_years || 5;
  const premFmt = (v) => isNum(v) ? (v >= 0 ? "+" : "−") + Math.abs(v * 100).toFixed(0) + "%" : "–";
  const COLS = {
    stock: { label: "Stock", group: "Stock", hint: "", kind: "stock", sort: (s) => s.ticker },
    sector: { label: "Sector", group: "Stock", hint: "", kind: "text", get: (s) => s.sector || "", sort: (s) => s.sector || "" },
    extq: { label: "Ext Q", group: "Quality", hint: "vs peers, z", title: "Extended Q: quality vs peers (z-score). Above 0 = better than the average peer.", get: S.extQ, heat: true },
    decile: { label: "Decile", group: "Quality", hint: "1 = top 10%", title: "Extended Q decile across the ASX 300 (1 = top 10%)", get: (s) => s.q?.Decile, fmt: (v) => isNum(v) ? String(v) : "–" },
    qarp: { label: "QARP", group: "Value", hint: "quality + value", title: "Quality share × quality z + value share × value z: the two shares add to 100% (set them with the Quality weight slider)", get: score, heat: true },
    qz: { label: "Quality z", group: "Quality", hint: "vs ASX 300", get: qz, heat: true },
    vz: { label: "Value z", group: "Value", hint: "cheapness, z", title: "Cheapness vs sector: forward earnings yield, EBIT / EV and FCF yield", get: vz, heat: true },
    roe: { label: "ROE", group: "Quality", hint: "latest year", get: (s) => s.m?.ROE, fmt: (v) => S.fmtMetric("ROE", v) },
    fcf: { label: "FCF yield", group: "Value", hint: "FCF / mkt cap", get: (s) => s.m?.["FCF yield"], fmt: (v) => S.fmtMetric("FCF yield", v) },
    evebit: { label: "EV / EBIT", group: "Value", hint: "lower = cheaper", get: (s) => s.m?.["EV / EBIT"], fmt: (v) => S.fmtMetric("EV / EBIT", v) },
    pe1: { label: "P/E FY1", group: "Value", hint: "next fin. year", get: (s) => s.m?.["P/E (FY1)"], fmt: (v) => S.fmtMetric("P/E (FY1)", v) },
    peg: { label: "PEG", group: "Value", hint: "P/E ÷ growth", get: (s) => s.m?.PEG, fmt: (v) => S.fmtMetric("PEG", v) },
    mom: { label: "12-1m mom.", group: "Other", hint: "price return", title: "Price return over the last 12 months, skipping the latest month", get: (s) => s.risk?.["Momentum 12-1m"], fmt: pctFmt },
    pe: { label: "Fwd P/E", group: "Value", hint: has("pe") ? "next 12 months" : "FY1 until PE_History", title: "12-month-forward P/E (the FY1 P/E until the PE_History sheet is in the workbook)", get: (s) => ck(s).pe ?? s.m?.["P/E (FY1)"], fmt: (v) => isNum(v) ? v.toFixed(1) + "x" : "–" },
    pehist: {
      label: `P/E vs own ${PEY}y`,
      group: "Sense checks",
      hint: needs("pe_pct", "PE_History", "vs own median"),
      kind: "range",
      flag: "val",
      get: (s) => ck(s).pe_prem,
      title: `Today's forward P/E vs its own median over the last ${PEY} years (+20% = 20% above its usual P/E). Bar = its own range (5th to 95th percentile), tick = median, dot = today. The flags use today's percentile within that range (in the cell's tooltip).`
    },
    tsr: {
      label: "5y TSR p.a.",
      group: "Sense checks",
      hint: "with dividends",
      flag: "tsr",
      kind: "bar",
      span: 0.3,
      get: (s) => ck(s).tsr_pa,
      fmt: pctFmt,
      title: "Total shareholder return a year over 5 years (dividends included). High = popular, already rewarded; low = out of favour."
    },
    tsrx: { label: "vs index", group: "Sense checks", hint: "a year, vs ASX 200", title: `5y TSR a year minus the ${CK.tsr_index_name || "index"}'s`, get: (s) => ck(s).tsr_x, fmt: pctFmt },
    gimp: { label: "Implied g", group: "Sense checks", hint: "price needs, 10y", title: "Yearly earnings growth for 10 years that today's price needs (reverse DCF)", get: (s) => ck(s).g_imp, fmt: (v) => S.pct(v, 1) },
    gcon: { label: "Consensus g", group: "Sense checks", hint: "analysts, 1 year", title: "Consensus EPS growth (FY1 to FY2, or FY0 to FY1)", get: (s) => ck(s).g_con, fmt: pctFmt },
    gap: {
      label: "Growth gap",
      group: "Sense checks",
      hint: "needs − forecast",
      flag: "growth",
      kind: "bar",
      span: 0.3,
      get: (s) => ck(s).g_gap,
      fmt: (v) => isNum(v) ? S.pp(v * 100) : "–",
      title: "Implied growth minus consensus growth. Positive = the price needs more growth than analysts forecast; very negative = less."
    },
    mcm: { label: "Margin vs 10y", group: "Sense checks", hint: needs("mc_m", "Screen_Data", "now − own median"), title: "EBIT margin now minus its own 10-year median", get: (s) => ck(s).mc_m, fmt: S.pp },
    mcr: { label: "ROE vs 10y", group: "Sense checks", hint: "now − own median", title: "ROE now minus its own 10-year median", get: (s) => ck(s).mc_r, fmt: S.pp },
    mc: {
      label: "Mid-cycle",
      group: "Sense checks",
      hint: "both, vs peers",
      flag: "mc",
      get: (s) => ck(s).mc,
      fmt: (v) => S.fmt(v),
      title: "Margin and ROE vs their own 10-year medians, each compared within peers and averaged. High = earnings above normal; low = below."
    },
    short: {
      label: "Short %",
      group: "Sense checks",
      hint: "% shares · 13w trend",
      kind: "short",
      flag: "short",
      get: (s) => ck(s).si,
      title: "% of shares sold short (ASIC). Arrow = direction over 13 weeks."
    },
    short13: { label: "13w change", group: "Sense checks", hint: "pp", get: (s) => ck(s).si13, fmt: S.pp },
    flags: { label: "Stretched", group: "Sense checks", hint: "amber ⚑ of 5", kind: "flags", get: (s) => ck(s).n, title: "How many of the five checks say the stock looks stretched (amber flags)" },
    cheap: { label: "Cheap", group: "Sense checks", hint: "green ⚑ of 4", kind: "cheap", get: (s) => ck(s).nc, title: "How many of four checks say the stock looks unusually cheap (green flags). Short interest has none." },
    held: { label: "Held", group: "Other", hint: "", kind: "held", get: (s) => S.isHeld(s.ric) ? 1 : 0 }
  };
  S.pillars.forEach((p, i) => COLS["p" + i] = { label: p, group: "Quality", hint: "pillar, z", get: (s) => S.q(s, p), heat: true });
  const PRESETS = {
    overview: { label: "Overview", sort: "qarp", cols: ["stock", "sector", "extq", "qarp", "pe", "pehist", "tsr", "gap", "mc", "short", "flags", "cheap", "held"] },
    quality: { label: "Quality", sort: "extq", cols: ["stock", "sector", "extq", "decile", ...S.pillars.map((_, i) => "p" + i), "roe", "held"] },
    value: { label: "Value / QARP", sort: "qarp", cols: ["stock", "sector", "qarp", "qz", "vz", "fcf", "evebit", "pe1", "peg", "mom", "held"] },
    checks: { label: "Sense checks", sort: "flags", cols: ["stock", "pehist", "pe", "tsr", "tsrx", "gimp", "gcon", "gap", "mcm", "mcr", "mc", "short", "short13", "flags", "cheap"] }
  };
  const passes = (s) => {
    if (state.universe === "held" && !S.isHeld(s.ric)) return false;
    if (state.universe === "not" && S.isHeld(s.ric)) return false;
    if (state.team !== "All" && S.teamOf(s) !== state.team) return false;
    if (state.sector !== "All" && s.sector !== state.sector) return false;
    if (state.search) {
      const q = state.search.toLowerCase();
      if (!s.ticker.toLowerCase().includes(q) && !(s.name || "").toLowerCase().includes(q)) return false;
    }
    if (state.decile < 10 && !(s.q?.Decile <= state.decile)) return false;
    if (state.maxFlags < 5 && !((ck(s).n ?? 0) <= state.maxFlags)) return false;
    if (state.minCheap > 0 && !((ck(s).nc ?? 0) >= state.minCheap)) return false;
    if (state.fcf && !(s.m?.["FCF yield"] > 0.05)) return false;
    if (state.roe && !(s.m?.ROE > 10)) return false;
    return true;
  };
  function render() {
    let sub = view();
    if (sub.startsWith("stock:")) {
      S.openStockPage(sub.slice(6));
      return;
    }
    if (sub === "lab" && !S.renderLab) sub = S.tabs.screener.sub = "table";
    if (sub === "lab") {
      S.renderLab(panel);
      return;
    }
    state.lastView = sub;
    const page = S.el("div", { class: "page wide" });
    const covered = (k) => S.data.universe.filter((s) => isNum(ck(s)[k])).length;
    page.append(
      S.el("h2", { text: "Screener" }),
      S.el("p", { class: "lead", text: "Every ASX 300 stock on one page. Quality and value say whether a business is good and cheap. Five sense checks then ask whether it already looks stretched (amber): dear against its own history, already popular, priced for more growth than analysts expect, earning above its normal level, or heavily shorted. Four of them also mark the opposite end (green): cheap against its own history, out of favour, priced for less growth than forecast, or earning below its normal level. Click a stock for its charts." }),
      S.howTo(
        `Each check flags the most stretched stocks (amber ⚑): forward P/E above the ${S.ordinal(CK.pe_expensive ?? 0.9)} percentile of its own last ${PEY} years; the top ${Math.round((CK.tsr_share ?? 0.1) * 100)}% by 5-year total return; the top ${Math.round((CK.growth_share ?? 0.1) * 100)}% by growth gap; the top ${Math.round((CK.mc_share ?? 0.1) * 100)}% by mid-cycle score; and the top ${Math.round((CK.short_share ?? 0.1) * 100)}% by short interest, or short interest up ${CK.short_rising_pp ?? 2} percentage points or more in 13 weeks` + (CK.short_rising_above_median ? " for a stock already above the median short level" : "") + ". The Stretched column counts them. A flag is a question to ask, not a sell signal.",
        `Green flags mark the cheap end of the first four checks: forward P/E at or below the ${S.ordinal(CK.pe_cheap ?? 0.1)} percentile of its own last ${PEY} years; the bottom ${Math.round((CK.tsr_low_share ?? 0.1) * 100)}% by 5-year total return (out of favour); the bottom ${Math.round((CK.growth_low_share ?? 0.1) * 100)}% by growth gap (the price needs far less growth than analysts forecast); and the bottom ${Math.round((CK.mc_low_share ?? 0.1) * 100)}% by mid-cycle score (earnings well below their own normal). The Cheap column counts them. A green flag is a reason to look, not a buy signal: a stock can be cheap because something is wrong. Short interest has no green flag, because low short interest is normal.`,
        `Growth gap: the yearly earnings growth for 10 years that today's price needs, assuming a ${ratePct(CK.cost_of_equity || 0.09)} required return (where it comes from: see below) and an exit at the typical ASX 300 forward P/E (${isNum(CK.exit_pe) ? CK.exit_pe.toFixed(1) + "x" : "–"}), minus consensus EPS growth for the next year. The two cover different periods, so read it as "how much is priced in", not a forecast.`,
        "Earnings vs mid-cycle: today's EBIT margin and ROE against their own 10-year medians. Each gap is compared within peers so that margins and ROE count equally. Banks use ROE only.",
        "QARP score = quality weight × quality z + value weight × value z, where the two weights add to 100% (the slider sets quality's; the seesaw shows the split; click either percentage to type a weight such as 70%, 0.7 or 7/10). At 50% each counts equally. The Map view plots every stock on quality and value; the slider changes which stocks make the top 20, not where the dots sit.",
        `Coverage today: valuation vs history ${covered("pe_pct")}, 5-year TSR ${covered("tsr_pa")}, growth gap ${covered("g_gap")}, mid-cycle ${covered("mc")}, short interest ${covered("si")} of ${S.data.universe.length} stocks. Short interest is ASIC's daily data (to ${CK.short_to || "–"}), which runs about 4 trading days behind.`
      )
    );
    const growthPara = [...page.querySelectorAll("details.howto p")].find((p) => p.textContent.startsWith("Growth gap:"));
    if (growthPara) growthPara.after(costOfEquityLine());
    page.append(controls(), S.el("div", { id: "scr-body" }));
    panel.replaceChildren(page);
    draw();
  }
  function ratePct(v) {
    return isNum(v) ? (v * 100).toFixed(2).replace(/\.?0+$/, "") + "%" : "–";
  }
  function costOfEquityLine() {
    const src = CK.cost_of_equity_source || { rate: CK.cost_of_equity, source: "default", why: "older data file" };
    const pctOf2 = (v) => isNum(v) ? v.toFixed(2).replace(/\.?0+$/, "") + "%" : "–";
    const p = S.el("p", { class: "coe-source" });
    if (src.source === "adopted") {
      const method = src.method === "implied" ? "implied from today's market prices" : "Damodaran's country method";
      p.append(`Cost of equity used: ${ratePct(src.rate)} = risk-free rate ${pctOf2(src.rf)} (Australian 10-year bond) + equity risk premium ${pctOf2(src.erp)} (${method}), as adopted on Macro › Rates${src.analyst ? " by " + src.analyst : ""}${src.adopted ? " on " + src.adopted : ""}. `);
    } else {
      const why = src.why === "nothing adopted yet" ? "the fund hasn't adopted one on Macro › Rates yet" : src.why === "older data file" ? "this data was built before the growth gap was linked to Macro › Rates" : src.why;
      p.append(`Cost of equity used: ${ratePct(src.rate)}, a fixed default (COST_OF_EQUITY in smif/settings.py), because ${why}. `);
    }
    const latest = S.data.assumptions?.current?.results?.coe_market;
    if (isNum(latest) && isNum(src.rate) && Math.abs(latest / 100 - src.rate) > 5e-5)
      p.append(`The fund has since adopted ${pctOf2(latest)}; the growth gap switches to it at the next data update. `);
    p.append(S.el("a", {
      href: "#macro/rates",
      text: src.source === "adopted" ? "See how it's built on Macro › Rates →" : "Set the fund's rate on Macro › Rates →",
      onclick: (e) => {
        e.preventDefault();
        S.show("macro", "rates");
      }
    }));
    return p;
  }
  function seg(options, value, onPick, label) {
    return S.el("div", { class: "seg", role: "group", "aria-label": label }, ...options.map(([v, t]) => S.el("button", { "aria-pressed": String(v === value), text: t, onclick: () => onPick(v) })));
  }
  function seesaw(onPick) {
    const NS = "http://www.w3.org/2000/svg", W = 184, H = 44, PX = 92, PY = 30, HALF = 58, MAX_TILT = 7;
    const HINT = "Click and type a weight: 70, 70%, 0.7 or 7/10 (numbers up to 1 are fractions). The other side gets the rest.";
    const mk = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      parent.append(e);
      return e;
    };
    const svg = document.createElementNS(NS, "svg");
    Object.entries({ width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "seesaw", "aria-hidden": "true" }).forEach(([k, v]) => svg.setAttribute(k, v));
    mk("path", { d: `M${PX} ${PY + 1} L${PX - 9} ${H - 1} L${PX + 9} ${H - 1} Z`, class: "ss-pivot" }, svg);
    const beam = mk("g", { class: "ss-beam", style: `transform-origin:${PX}px ${PY}px` }, svg);
    mk("line", { x1: PX - HALF - 4, y1: PY, x2: PX + HALF + 4, y2: PY, class: "ss-bar" }, beam);
    const qBox = mk("rect", { class: "ss-q" }, beam), vBox = mk("rect", { class: "ss-v" }, beam);
    const place = (box, cx, share) => {
      const z = 4 + 10 * share;
      Object.entries({ x: cx - z / 2, y: PY - 1.5 - z, width: z, height: z }).forEach(([k, v]) => box.setAttribute(k, v));
    };
    const wrap = S.el("span", { class: "seesaw-wrap", style: `width:${W}px;height:${H}px` }, svg);
    const field = (x, name, toQuality) => {
      const input = S.el("input", {
        type: "text",
        inputmode: "decimal",
        class: "ss-in",
        spellcheck: "false",
        autocomplete: "off",
        "aria-label": `${name} weight in the QARP score, as a percentage or a fraction`,
        title: HINT
      });
      const bad = (on) => {
        input.classList.toggle("bad", on);
        input.setAttribute("aria-invalid", String(on));
      };
      const commit = () => {
        const x2 = parseShare(input.value);
        if (!(isNum(x2) && x2 >= 0 && x2 <= 1)) {
          bad(true);
          return false;
        }
        bad(false);
        if (Math.abs(toQuality(x2) - state.q) > 1e-9) onPick(toQuality(x2));
        else set();
        return true;
      };
      input.addEventListener("focus", () => input.select());
      input.addEventListener("input", () => bad(false));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (commit()) input.select();
        } else if (e.key === "Escape") {
          bad(false);
          set();
          input.blur();
        }
      });
      input.addEventListener("blur", () => {
        if (!commit()) {
          bad(false);
          set();
        }
      });
      wrap.append(S.el("label", { class: "ss-field", style: `left:${x}px` }, S.el("span", { text: name }), input));
      return input;
    };
    const qIn = field(PX - HALF, "Quality", (x) => x), vIn = field(PX + HALF, "Value", (x) => 1 - x);
    function set() {
      const q = state.q, v = 1 - q;
      if (document.activeElement !== qIn || !qIn.classList.contains("bad")) qIn.value = pctOf(q);
      if (document.activeElement !== vIn || !vIn.classList.contains("bad")) vIn.value = pctOf(v);
      place(qBox, PX - HALF, q);
      place(vBox, PX + HALF, v);
      beam.style.transform = `rotate(${(-(q - 0.5) / 0.5 * MAX_TILT).toFixed(2)}deg)`;
    }
    set();
    return { el: wrap, set };
  }
  function controls() {
    const teamSectors = state.team === "All" ? null : new Set(S.TEAMS.find(([t]) => t === state.team)?.[1] || []);
    const sectors = ["All", ...[...new Set(S.data.universe.map((s) => s.sector).filter((x) => x && (!teamSectors || teamSectors.has(x))))].sort()];
    const sel = (opts, value, onChange, label) => {
      const e = S.el("select", { "aria-label": label }, ...opts.map(([v, t]) => S.el("option", { value: v, text: t })));
      e.value = String(value);
      e.addEventListener("change", () => onChange(e.value));
      return e;
    };
    const search = S.el("input", { type: "search", placeholder: "Ticker or name", value: state.search, "aria-label": "Search", class: "search" });
    search.addEventListener("input", () => {
      state.search = search.value.trim();
      draw();
    });
    const nInput = S.el("input", {
      type: "range",
      min: 0,
      max: 100,
      step: 1,
      value: Math.round(state.q * 100),
      "aria-label": "Quality weight in the QARP score (value gets the rest)",
      "aria-valuetext": shareText()
    });
    const setShare = (q) => {
      state.q = Math.min(1, Math.max(0, q));
      try {
        localStorage.setItem(SHARE, String(state.q));
      } catch (e) {
      }
      nInput.value = Math.round(state.q * 100);
      nInput.setAttribute("aria-valuetext", shareText());
      scale.set();
      draw();
    };
    const scale = seesaw(setShare);
    nInput.addEventListener("input", () => setShare(+nInput.value / 100));
    const chip = (k, t) => S.el("button", {
      class: "chip",
      "aria-pressed": String(state[k]),
      text: t,
      onclick: (e) => {
        state[k] = !state[k];
        e.target.setAttribute("aria-pressed", state[k]);
        draw();
      }
    });
    return S.el(
      "div",
      {},
      S.el(
        "div",
        { class: "controls" },
        view() === "table" ? S.el("label", { class: "slider" }, "Columns", seg(
          Object.entries(PRESETS).map(([k, p]) => [k, p.label]),
          state.preset,
          (v) => {
            state.preset = v;
            state.sortKey = PRESETS[v].sort;
            state.asc = false;
            render();
          },
          "Columns"
        )) : null,
        S.el("span", { class: "qarp-weight" }, S.el("label", { class: "slider" }, "Quality weight", nInput), scale.el)
      ),
      S.el(
        "div",
        { class: "controls" },
        seg([["all", "ASX 300"], ["held", "Holdings"], ["not", "Not held"]], state.universe, (v) => {
          state.universe = v;
          render();
        }, "Universe"),
        S.el("label", { class: "slider" }, "Team", sel(
          [["All", "All teams"], ...S.TEAMS.map(([t]) => [t, t])],
          state.team,
          (v) => {
            state.team = v;
            state.sector = "All";
            render();
          },
          "Sector team"
        )),
        S.el("label", { class: "slider" }, "Sector", sel(sectors.map((x) => [x, x]), state.sector, (v) => {
          state.sector = v;
          draw();
        }, "Sector")),
        S.el("label", { class: "slider" }, "Ext Q decile", sel(
          [[10, "any"], ...[1, 2, 3, 4, 5].map((d) => [d, `top ${d * 10}%`])],
          state.decile,
          (v) => {
            state.decile = +v;
            draw();
          },
          "Extended Q decile"
        )),
        S.el("label", { class: "slider" }, "Stretched", sel(
          [[5, "any"], [0, "none"], [1, "1 or fewer"], [2, "2 or fewer"], [3, "3 or fewer"]],
          state.maxFlags,
          (v) => {
            state.maxFlags = +v;
            draw();
          },
          "Most amber flags allowed"
        )),
        S.el("label", { class: "slider" }, "Cheap", sel(
          [[0, "any"], [1, "1 or more"], [2, "2 or more"], [3, "3 or more"]],
          state.minCheap,
          (v) => {
            state.minCheap = +v;
            draw();
          },
          "Fewest green flags"
        )),
        chip("fcf", "FCF yield > 5%"),
        chip("roe", "ROE > 10%"),
        search
      )
    );
  }
  function draw() {
    const body = document.getElementById("scr-body");
    if (!body) return;
    if (view() === "map") body.replaceChildren(mapCard());
    else body.replaceChildren(tableCard());
  }
  function sortValue(c, s) {
    return c.sort ? c.sort(s) : c.get(s);
  }
  function sorted(rows) {
    const c = COLS[state.sortKey] || COLS.qarp;
    return rows.sort((a, b) => {
      const va = sortValue(c, a), vb = sortValue(c, b);
      if (typeof va === "string" || typeof vb === "string")
        return state.asc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
      const na = isNum(va), nb = isNum(vb);
      if (!na || !nb) return na ? -1 : nb ? 1 : 0;
      return state.asc ? va - vb : vb - va;
    });
  }
  function tableCard() {
    const cols = PRESETS[state.preset].cols;
    if (!cols.includes(state.sortKey)) state.sortKey = cols.find((k) => k !== "stock" && k !== "sector") || "qarp";
    const rows = sorted(S.data.universe.filter(passes));
    const bands = [];
    cols.forEach((k) => {
      const g = COLS[k].group || "";
      if (bands.length && bands[bands.length - 1].g === g) bands[bands.length - 1].n++;
      else bands.push({ g, n: 1 });
    });
    const groupRow = S.el("tr", { class: "groups" }, ...bands.map((b, i) => S.el("th", {
      colspan: b.n,
      class: (i === 0 ? "l sticky " : "") + "grp grp-" + b.g.toLowerCase().replace(/\s+/g, "-"),
      text: b.g === "Stock" ? "" : b.g
    })));
    const head = S.el("tr", { class: "cols" }, ...cols.map((k) => {
      const c = COLS[k];
      return S.el(
        "th",
        {
          class: k === "stock" ? "l sticky" : c.kind === "text" ? "l" : "",
          title: c.title || "Sort by " + c.label,
          scope: "col",
          "aria-sort": state.sortKey === k ? state.asc ? "ascending" : "descending" : null,
          onclick: () => {
            state.asc = state.sortKey === k ? !state.asc : k === "stock" || k === "sector";
            state.sortKey = k;
            draw();
          }
        },
        S.el("span", { class: "lbl" }, c.label, state.sortKey === k ? S.el("span", { class: "arrow", text: state.asc ? " ▲" : " ▼" }) : null),
        c.hint ? S.el("small", { text: c.hint }) : null
      );
    }));
    const body = S.el("tbody", {}, ...rows.map((s) => S.el("tr", { class: "stock-link", title: "Open the full stock page", onclick: () => S.openStockPage(s.ric) }, ...cols.map((k) => cellFor(k, s)))));
    const table = S.el("table", { class: "screen" }, S.el("thead", {}, groupRow, head), body);
    const flagged = rows.filter((s) => (ck(s).n ?? 0) > 0).length, cheapN = rows.filter((s) => (ck(s).nc ?? 0) > 0).length;
    return S.el(
      "div",
      { class: "card" },
      S.el(
        "div",
        { class: "scr-top" },
        S.el("p", { class: "sub", style: "margin:0", text: `${rows.length} of ${S.data.universe.length} stocks · ${flagged} with an amber flag · ${cheapN} with a green flag · sorted by ${COLS[state.sortKey].label}. Click a column to sort, a row to open the stock.` }),
        S.el("button", { class: "btn", text: "Download CSV", onclick: () => downloadCsv(cols, rows) })
      ),
      legend(cols),
      S.el("div", { class: "scr-scroll" }, table)
    );
  }
  function legend(cols) {
    const has2 = (k) => cols.includes(k);
    const items = [];
    if (cols.some((k) => COLS[k].flag)) items.push(
      S.el("span", { class: "key" }, S.el("span", { class: "lg-flag", text: "⚑" }), "amber cell = looks stretched on that check"),
      S.el("span", { class: "key" }, S.el("span", { class: "lg-flag cheap", text: "⚑" }), "green cell = looks unusually cheap")
    );
    if (has2("pehist")) items.push(S.el("span", { class: "key" }, legendRange(), `own ${PEY}-year P/E range, | median, ● today (amber or green if flagged), then today vs the median`));
    if (has2("tsr") || has2("gap")) items.push(S.el("span", { class: "key" }, S.el("span", { class: "lg-bar" }), "small bar = size and sign of the number beside it"));
    if (has2("short")) items.push(S.el("span", { class: "key" }, "▲ ▼ ·", "short interest up, down or flat (0.5pp) over 13 weeks"));
    if (has2("flags")) items.push(S.el(
      "span",
      { class: "key" },
      S.el("span", { class: "flagdots" }, ...[1, 1, 0, 0, 0].map((on) => S.el("i", { class: on ? "on" : "" }))),
      "one box per check: valuation, TSR, growth, mid-cycle, short (green boxes: the first four)"
    ));
    if (cols.some((k) => COLS[k].heat)) items.push(S.el("span", { class: "key" }, S.el("span", { class: "ramp" }), "z-score: red below average, blue above"));
    return items.length ? S.el("div", { class: "legend scr-legend" }, ...items) : "";
  }
  function legendRange() {
    const svg = d3.create("svg").attr("width", 44).attr("height", 12).attr("class", "range");
    svg.append("line").attr("x1", 3).attr("x2", 41).attr("y1", 6).attr("y2", 6).attr("stroke", "#5a5955").attr("stroke-width", 3);
    svg.append("line").attr("x1", 20).attr("x2", 20).attr("y1", 1).attr("y2", 11).attr("stroke", "#c3c2b7").attr("stroke-width", 1.5);
    svg.append("circle").attr("cx", 33).attr("cy", 6).attr("r", 3.5).attr("fill", "#3987e5");
    return svg.node();
  }
  function cellFor(k, s) {
    const c = COLS[k], v = c.get ? c.get(s) : null;
    const flagged = c.flag && ck(s).flags?.[c.flag], cheap = c.flag && ck(s).cheap?.[c.flag];
    const td = S.el("td", { class: (flagged ? "flagged" : cheap ? "cheapflag" : "") + (c.kind === "text" ? " l" : "") });
    if (c.kind === "stock") {
      td.className = "l sticky name";
      td.append(S.el("b", { text: s.ticker }), S.el("span", { class: "go", text: "↗" }), S.el("span", { class: "nm", text: s.name }));
      return td;
    }
    if (flagged) td.append(S.el("span", { class: "flag-ic", text: "⚑", title: "Amber flag: looks stretched" }));
    if (cheap) td.append(S.el("span", { class: "flag-ic cheap", text: "⚑", title: "Green flag: looks unusually cheap" }));
    if (c.kind === "text") td.textContent = v;
    else if (c.kind === "range") td.append(rangeBar(s));
    else if (c.kind === "bar") td.append(miniBar(v, c.span), S.el("span", { text: c.fmt(v) }));
    else if (c.kind === "short") {
      const d = ck(s).si13;
      td.append(
        S.el("span", { text: isNum(v) ? v.toFixed(1) + "%" : "–" }),
        S.el("span", { class: "dir", text: !isNum(d) ? "" : d >= 0.5 ? " ▲" : d <= -0.5 ? " ▼" : " ·", title: isNum(d) ? `${S.pp(d)} over 13 weeks` : "" })
      );
    } else if (c.kind === "flags") td.append(flagDots(s, "flags"));
    else if (c.kind === "cheap") td.append(flagDots(s, "cheap"));
    else if (c.kind === "held") {
      if (v) td.append(S.el("span", { class: "held-dot", title: "held" }));
    } else if (c.heat && isNum(v)) {
      const bg = S.div(v, 2);
      td.style.cssText = `background:${bg};color:${S.inkOn(bg)}`;
      td.append(S.fmt(v));
    } else td.append(c.fmt ? c.fmt(v) : S.fmt(v));
    return td;
  }
  function rangeBar(s) {
    const c = ck(s);
    if (!isNum(c.pe_pct)) return S.el("span", { class: "muted", text: "–" });
    const W = 84, H = 14, lo = c.pe_lo, hi = c.pe_hi, pad = 4;
    const x = d3.scaleLinear([lo, hi], [pad, W - pad]).clamp(true);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("class", "range");
    svg.append("line").attr("x1", pad).attr("x2", W - pad).attr("y1", H / 2).attr("y2", H / 2).attr("stroke", "#5a5955").attr("stroke-width", 3);
    svg.append("line").attr("x1", x(c.pe_med)).attr("x2", x(c.pe_med)).attr("y1", 2).attr("y2", H - 2).attr("stroke", "#c3c2b7").attr("stroke-width", 1.5);
    svg.append("circle").attr("cx", x(c.pe)).attr("cy", H / 2).attr("r", 4).attr("fill", c.flags?.val ? "#fab219" : c.cheap?.val ? "#0ca30c" : "#3987e5").attr("stroke", "#151615").attr("stroke-width", 1.5);
    const wrap = S.el("span", { class: "rangewrap", title: `Today ${c.pe.toFixed(1)}x · ${PEY}-year median ${c.pe_med.toFixed(1)}x (${premFmt(c.pe_prem)}) · ${S.ordinal(c.pe_pct)} percentile · range ${lo.toFixed(1)}x to ${hi.toFixed(1)}x (5th to 95th percentile)` });
    wrap.append(svg.node(), S.el("span", { text: premFmt(c.pe_prem) }));
    return wrap;
  }
  function miniBar(v, span) {
    const W = 40, H = 10, svg = d3.create("svg").attr("width", W).attr("height", H).attr("class", "mini");
    svg.append("line").attr("x1", W / 2).attr("x2", W / 2).attr("y1", 0).attr("y2", H).attr("stroke", "#383835");
    if (isNum(v)) {
      const w = Math.min(Math.abs(v) / span, 1) * (W / 2);
      svg.append("rect").attr("x", v >= 0 ? W / 2 : W / 2 - w).attr("width", w).attr("y", 2).attr("height", H - 4).attr("fill", "#7d7c76");
    }
    return svg.node();
  }
  function flagDots(s, which) {
    const f = ck(s)[which] || {}, list = which === "cheap" ? S.CHECKS.filter((k) => k.cheap) : S.CHECKS;
    const wrap = S.el("span", {
      class: "flagdots" + (which === "cheap" ? " cheap" : ""),
      title: list.map((k) => `${f[k.key] ? "⚑" : "·"} ${k.label}${f[k.key] ? ": " + (which === "cheap" ? k.cheap : k.flag) : ""}`).join("\n")
    });
    list.forEach((k) => wrap.append(S.el("i", { class: f[k.key] ? "on" : "" })));
    wrap.append(S.el("b", { text: String((which === "cheap" ? ck(s).nc : ck(s).n) ?? 0) }));
    return wrap;
  }
  function downloadCsv(cols, rows) {
    const keys = cols.filter((k) => k !== "stock");
    const raw = (k, s) => {
      const c = COLS[k], v = c.get ? c.get(s) : "";
      if (k === "held") return v ? "yes" : "";
      if (k === "pehist") return isNum(v) ? (v * 100).toFixed(1) + "%" : "";
      return isNum(v) ? +v.toPrecision(6) : v ?? "";
    };
    const esc = (x) => /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x);
    const lines = [
      ["Ticker", "Company", ...keys.map((k) => COLS[k].label)].map(esc).join(","),
      ...rows.map((s) => [s.ticker, s.name, ...keys.map((k) => raw(k, s))].map(esc).join(","))
    ];
    const a = S.el("a", {
      href: URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })),
      download: `SMIF screener ${PRESETS[state.preset].label}${state.team !== "All" ? " " + state.team : ""} ${S.data.meta.prices_to}.csv`
    });
    document.body.append(a);
    a.click();
    a.remove();
  }
  const TOP_N = 20;
  const topRanked = () => S.data.universe.filter((s) => isNum(score(s)) && passes(s)).sort((a, b) => score(b) - score(a)).slice(0, TOP_N);
  function mapCard() {
    const card = S.el("div", { class: "card" });
    card.append(S.el("h3", { text: "Every ASX 300 stock: quality vs value" }), S.qarpCaution());
    const box = S.el("div");
    card.append(box);
    setTimeout(() => drawScatter(card, box), 0);
    return card;
  }
  function cutoffLabel(svg, [x1, y1, x2, y2], [l, t, r, b], isTop, dots, avoid) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    for (const [p, qq] of [[-dx, x1 - l], [dx, r - x1], [-dy, y1 - t], [dy, b - y1]]) {
      if (p === 0) {
        if (qq < 0) return;
        continue;
      }
      const u = qq / p;
      if (p < 0) t0 = Math.max(t0, u);
      else t1 = Math.min(t1, u);
    }
    if (t1 <= t0) return;
    let [U, D] = [t0, t1].map((k) => [x1 + k * dx, y1 + k * dy]);
    if (U[1] > D[1] || U[1] === D[1] && U[0] > D[0]) [U, D] = [D, U];
    const len = Math.hypot(D[0] - U[0], D[1] - U[1]);
    const ux = (D[0] - U[0]) / len, uy = (D[1] - U[1]) / len;
    let nx = -uy, ny = ux;
    const mid = [(U[0] + D[0]) / 2, (U[1] + D[1]) / 2];
    if (!isTop(mid[0] + nx * 10, mid[1] + ny * 10)) {
      nx = -nx;
      ny = -ny;
    }
    const ctx = cutoffLabel.ctx || (cutoffLabel.ctx = document.createElement("canvas").getContext("2d"));
    ctx.font = `11px ${getComputedStyle(document.body).fontFamily}`;
    const HALF_H = 6;
    const place = (text) => {
      const half = ctx.measureText(text).width / 2;
      if (len < 2 * half + 16) return null;
      let best2 = null;
      for (let at = half + 8; at <= len - half - 8; at += 8) for (const side of [1, -1]) for (const off of [10, 18, 26]) {
        const cx = U[0] + ux * at + side * nx * off, cy = U[1] + uy * at + side * ny * off;
        let cost = (side < 0 ? 0.5 : 0) + (off - 10) / 20;
        for (const d of dots) {
          const ax = d.x - cx, ay = d.y - cy, along = ax * ux + ay * uy, across = ax * nx + ay * ny;
          if (Math.abs(along) < half + d.r + 2 && Math.abs(across) < HALF_H + d.r + 1) cost += d.r > 5 ? 3 : 1;
        }
        const ex = Math.abs(ux) * half + Math.abs(nx) * HALF_H, ey = Math.abs(uy) * half + Math.abs(ny) * HALF_H;
        if (cx - ex < l || cx + ex > r || cy - ey < t || cy + ey > b) cost += 100;
        for (const [al, at2, ar, ab] of avoid) if (cx - ex < ar && cx + ex > al && cy - ey < ab && cy + ey > at2) cost += 10;
        if (!best2 || cost < best2.cost) best2 = { cost, cx, cy, text };
      }
      return best2 && best2.cost < 100 ? best2 : null;
    };
    const long = place(`Top ${TOP_N} cut-off: stocks beyond this line make the top ${TOP_N}`), short = place(`Top ${TOP_N} cut-off`);
    const best = long && (!short || long.cost <= short.cost + 4) ? long : short;
    if (!best) return;
    let angle = Math.atan2(uy, ux) * 180 / Math.PI;
    if (angle > 90) angle -= 180;
    else if (angle <= -90) angle += 180;
    if (angle === 90) angle = -90;
    svg.append("text").attr("class", "cutoff-label").attr("pointer-events", "none").attr("transform", `translate(${best.cx.toFixed(1)},${best.cy.toFixed(1)}) rotate(${angle.toFixed(1)})`).attr("text-anchor", "middle").attr("dominant-baseline", "middle").text(best.text);
  }
  function drawScatter(card, box) {
    const pts = S.data.universe.filter((s) => isNum(qz(s)) && isNum(vz(s)));
    const W = Math.max(340, card.clientWidth - 34), H = Math.min(560, Math.max(380, W * 0.5));
    const M = { l: 48, r: 20, t: 24, b: 40 };
    const xm = Math.min(3.2, d3.max(pts, (s) => Math.abs(vz(s))) * 1.02), ym = Math.min(3.2, d3.max(pts, (s) => Math.abs(qz(s))) * 1.02);
    const x = d3.scaleLinear([-xm, xm], [M.l, W - M.r]).clamp(true), y = d3.scaleLinear([-ym, ym], [H - M.b, M.t]).clamp(true);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Quality vs value scatter");
    svg.append("rect").attr("x", x(0)).attr("y", M.t).attr("width", x(xm) - x(0)).attr("height", y(0) - M.t).attr("fill", "rgba(57,135,229,0.06)");
    svg.append("g").selectAll("line").data(x.ticks(6)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("g").selectAll("line").data(y.ticks(6)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("y1", y).attr("y2", y).attr("x1", M.l).attr("x2", W - M.r);
    svg.append("g").selectAll("text").data(x.ticks(6)).join("text").attr("x", x).attr("y", H - M.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 0));
    svg.append("g").selectAll("text").data(y.ticks(6)).join("text").attr("x", M.l - 8).attr("y", (d) => y(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 0));
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 6).attr("text-anchor", "end").text("Cheaper: value z →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${M.t}) rotate(-90)`).attr("text-anchor", "end").text("Higher quality: quality z →");
    [
      [W - M.r - 6, M.t + 14, "end", "QUALITY AT A REASONABLE PRICE"],
      [M.l + 6, M.t + 14, "start", "QUALITY AT A PREMIUM"],
      [W - M.r - 6, H - M.b - 8, "end", "CHEAP FOR A REASON"],
      [M.l + 6, H - M.b - 8, "start", "AVOID"]
    ].forEach(([tx, ty, a, t]) => svg.append("text").attr("class", "quadrant-label").attr("x", tx).attr("y", ty).attr("text-anchor", a).text(t));
    const others = pts.filter((s) => !S.isHeld(s.ric)), held = pts.filter((s) => S.isHeld(s.ric));
    const tip = (e, s) => S.tip.show(e, s.ticker, s.name, [
      ["QARP score", S.fmt(score(s))],
      ["Quality z", S.fmt(qz(s))],
      ["Value z", S.fmt(vz(s))],
      ["FCF yield", S.fmtMetric("FCF yield", s.m?.["FCF yield"])],
      ["EV / EBIT", S.fmtMetric("EV / EBIT", s.m?.["EV / EBIT"])],
      ["Amber flags (stretched)", `${ck(s).n ?? 0} of 5`],
      ["Green flags (cheap)", `${ck(s).nc ?? 0} of 4`]
    ], S.STOCK_HINT);
    svg.append("g").selectAll("circle").data(others).join("circle").attr("class", "clickable").attr("cx", (s) => x(vz(s))).attr("cy", (s) => y(qz(s))).attr("r", 4).attr("fill", "#898781").attr("fill-opacity", (s) => passes(s) ? 0.75 : 0.12).attr("stroke", "#151615").attr("stroke-width", 1).on("pointerenter", tip).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide).on("click", (e, s) => S.openStockPage(s.ric));
    const hg = svg.append("g").selectAll("g").data(held).join("g").attr("class", "clickable").attr("transform", (s) => `translate(${x(vz(s))},${y(qz(s))})`).attr("opacity", (s) => passes(s) ? 1 : 0.3).on("pointerenter", tip).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide).on("click", (e, s) => S.openStockPage(s.ric));
    hg.append("circle").attr("r", 12).attr("fill", "transparent");
    hg.append("circle").attr("r", 6).attr("fill", "#3987e5").attr("stroke", "#151615").attr("stroke-width", 2);
    hg.append("text").attr("x", 9).attr("y", 4).attr("font-size", 11.5).attr("fill", "#f0efec").text((s) => s.ticker);
    const top = topRanked(), topSet = new Set(top.map((s) => s.ric));
    if (top.length) {
      const cut = score(top[top.length - 1]);
      const xu = x.copy().clamp(false), yu = y.copy().clamp(false);
      svg.append("clipPath").attr("id", "qarp-plot-clip").append("rect").attr("x", M.l).attr("y", M.t).attr("width", W - M.l - M.r).attr("height", H - M.t - M.b);
      const q = state.q, v = 1 - q;
      const [x1, y1, x2, y2] = v >= q ? [xu((cut + q * ym) / v), yu(-ym), xu((cut - q * ym) / v), yu(ym)] : [xu(-xm), yu((cut + v * xm) / q), xu(xm), yu((cut - v * xm) / q)];
      svg.append("line").attr("clip-path", "url(#qarp-plot-clip)").attr("pointer-events", "none").attr("x1", x1).attr("y1", y1).attr("x2", x2).attr("y2", y2).attr("stroke", "#f0efec").attr("stroke-opacity", 0.55).attr("stroke-width", 1.5).attr("stroke-dasharray", "5 4");
      const dots = pts.flatMap((s) => {
        const d = { x: x(vz(s)), y: y(qz(s)), r: topSet.has(s.ric) ? 9 : 3 };
        return S.isHeld(s.ric) ? [d, { x: d.x + 20, y: d.y, r: 8 }] : [d];
      });
      const corners = [
        [W - M.r - 210, M.t, W - M.r, M.t + 20],
        [M.l, M.t, M.l + 160, M.t + 20],
        // the quadrant labels
        [W - M.r - 130, H - M.b - 22, W - M.r, H - M.b],
        [M.l, H - M.b - 22, M.l + 60, H - M.b]
      ];
      cutoffLabel(svg, [x1, y1, x2, y2], [M.l, M.t, W - M.r, H - M.b], (px, py) => q * yu.invert(py) + v * xu.invert(px) > cut, dots, corners);
      svg.append("g").attr("pointer-events", "none").selectAll("circle").data(pts.filter((s) => topSet.has(s.ric))).join("circle").attr("cx", (s) => x(vz(s))).attr("cy", (s) => y(qz(s))).attr("r", 9).attr("fill", "none").attr("stroke", "#f0efec").attr("stroke-width", 1.5);
    }
    const shown = pts.filter(passes);
    box.replaceChildren(
      S.el("p", { class: "sub", text: `${shown.length} of ${pts.length} stocks pass the filters (the rest are faded). Blue = held. Ringed = top ${TOP_N} by QARP score at ${shareText()}; they sit beyond the dashed line. For the ranked list, switch to Table and sort by QARP.` }),
      svg.node(),
      S.el(
        "div",
        { class: "legend", style: "margin-top:6px" },
        S.el("span", { class: "key" }, S.el("span", { class: "held-dot" }), "Holding"),
        S.el("span", { class: "key" }, S.el("span", { class: "held-dot", style: "background:#898781" }), "Other ASX 300 stock"),
        S.el(
          "span",
          { class: "key" },
          S.el("span", { class: "held-dot", style: "background:none;box-shadow:inset 0 0 0 1.5px #f0efec;width:12px;height:12px" }),
          `Top ${TOP_N} by QARP score`
        ),
        S.el(
          "span",
          { class: "key" },
          S.el("span", { style: "display:inline-block;width:18px;border-top:1.5px dashed rgba(240,239,236,0.55)" }),
          `Top ${TOP_N} cut-off`
        )
      )
    );
  }
  S.register("screener", render, {
    subs: () => [
      { id: "table", label: "Table", title: "Every ASX 300 stock: sort, filter, download" },
      { id: "map", label: "Map", title: "Quality vs value (QARP) for every stock" },
      ...S.renderLab ? [{ id: "lab", label: "Macro lab", title: "Test one stock against a macro driver: price and analysts' EPS revisions, by lag" }] : []
    ],
    initial: "table"
  });
})();
