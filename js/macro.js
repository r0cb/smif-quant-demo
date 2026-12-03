(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-macro");
  const F = S.data.settings.macro_factors, N = S.data.settings.macro_names;
  const SHOCKS = {
    "Market": [-20, 20, 1, "%"],
    "AU10Y": [-100, 100, 5, "bp"],
    "Iron Ore": [-30, 30, 1, "%"],
    "Copper": [-30, 30, 1, "%"],
    "Gold": [-30, 30, 1, "%"],
    "Brent": [-40, 40, 1, "%"]
  };
  const moves = Object.fromEntries(F.map((f) => [f, 0]));
  let factor = null;
  let redraws = [];
  let regimeFrame;
  const asFactorMove = (f) => moves[f] / 100;
  const fmtFactor = (f, v) => f === "AU10Y" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))} bp` : S.pct(v, 1, true);
  const fmtMove = (v, unit) => (v > 0 ? "+" : "") + v + (unit === "bp" ? " bp" : "%");
  const fmtD = (d) => d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
  const reliable = (s, f) => f === "Market" || !!s.macro?.reliable?.[f];
  const scenBeta = (s, f) => s.macro?.scenario_beta?.[f] ?? (f === "Market" ? s.macro?.beta?.[f] : 0);
  function solve(A, b) {
    const n = b.length, M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      const p = M.slice(c).reduce((best, r, i) => Math.abs(r[c]) > Math.abs(M[best][c]) ? c + i : best, c);
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) {
        const k = M[r][c] / M[c][c];
        for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
      }
    }
    const x = Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) x[r] = (M[r][n] - M[r].slice(r + 1, n).reduce((a, v, j) => a + v * x[r + 1 + j], 0)) / M[r][r];
    return x;
  }
  function scenarioMoves() {
    const set = F.filter((f) => moves[f] !== 0);
    const full = Object.fromEntries(F.map((f) => [f, set.includes(f) ? asFactorMove(f) : 0]));
    const cv = S.data.meta.macro_cov;
    if (!set.length || !cv) return { full, implied: [] };
    const at = (f) => cv.factors.indexOf(f);
    const x = solve(set.map((a) => set.map((b) => cv.cov[at(a)][at(b)])), set.map((f) => full[f]));
    const implied = F.filter((f) => !set.includes(f));
    implied.forEach((u) => {
      full[u] = set.reduce((acc, f, i) => acc + cv.cov[at(u)][at(f)] * x[i], 0);
    });
    return { full, implied };
  }
  function render() {
    if (S.subOf("macro") === "rates") return S.renderRates(panel);
    if (S.subOf("macro") === "wacc") return S.renderWacc(panel);
    if (S.subOf("macro") === "regime") {
      if (!regimeFrame) {
        regimeFrame = S.el("iframe", {
          src: "regime.html",
          title: "Australian Macro Regime Monitor",
          style: "display:block;width:100%;height:85vh;border:0"
        });
        regimeFrame.addEventListener("load", () => {
          try {
            const body = regimeFrame.contentDocument?.body;
            if (body) new ResizeObserver(() => {
              regimeFrame.style.height = `${body.offsetHeight}px`;
            }).observe(body);
          } catch {
          }
        });
      }
      if (!panel.contains(regimeFrame)) panel.replaceChildren(regimeFrame);
      return;
    }
    const meta = S.data.meta;
    const page = S.el("div", { class: "page" });
    page.append(
      S.el("h2", { text: "Macro" }),
      S.el("p", { class: "lead", text: "How each holding’s weekly return moves with the ASX 300, Australian 10-year bond yields and four commodities, where the portfolio’s tilts come from, whether each link has been steady over time, and a rough “what if?”." }),
      S.howTo(
        `Regressions use 156 weeks to ${fmtD(meta.macro_window[1])}. z-scores compare each stock with the market-cap-weighted ASX 300, so the portfolio row is the fund’s active exposure.`,
        `Stability: in how many of ${meta.macro_stability_windows} overlapping past windows the exposure was statistically clear with the same sign. A link counts as reliable when it is clear today (p < ${S.data.settings.macro_reliable_p}) and in at least ${needWindows()} of ${meta.macro_stability_windows} windows.`
      )
    );
    redraws = [];
    if (!factor) factor = biggestTilt();
    page.append(tableCard(), tiltCard(), historyCard(), scenarioCard());
    panel.replaceChildren(page);
    page.querySelectorAll("[data-draw]").forEach((n) => n._draw && n._draw());
  }
  const needWindows = () => Math.ceil(S.data.settings.macro_reliable_stable_share * S.data.meta.macro_stability_windows);
  const tiltOf = (f) => S.exposure((s) => S.macroZ(s, f)).portfolio;
  const biggestTilt = () => F.filter((f) => f !== "Market").reduce((a, f) => Math.abs(tiltOf(f)) > Math.abs(tiltOf(a)) ? f : a, "AU10Y");
  function pick(f) {
    factor = f;
    redraws.forEach((fn) => fn());
  }
  const SAME = 0.1;
  const macroMeaning = (f, v) => {
    if (!S.isNum(v)) return "no data";
    if (Math.abs(v) < SAME) return "about the same as the ASX 300";
    if (f === "Market") return v > 0 ? "moves more with the market than the index" : "moves less with the market (more defensive)";
    if (f === "AU10Y") return v > 0 ? "does better than the index when yields rise" : "does worse than the index when yields rise";
    const what = (N[f] || f).toLowerCase();
    return v > 0 ? `does better than the index when ${what} rises` : `does worse than the index when ${what} rises`;
  };
  function tiltCard() {
    const left = S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Portfolio macro tilts" }),
      S.el("p", { class: "sub", text: "Each factor: the portfolio's weighted z-score (the ASX 300 is 0). Click one to see which holdings create it." })
    );
    const bars = S.el("div");
    left.append(bars);
    const right = S.el("div", { class: "card" });
    const wrap = S.el("div", { class: "grid-2", "data-draw": "" }, left, right);
    wrap._draw = () => {
      const held = S.held().filter((s) => s.macro);
      drawContrib(right);
      S.lollipops(bars, F.map((f) => {
        const v = tiltOf(f);
        return { key: f, label: N[f], value: v, meaning: macroMeaning(f, v) };
      }), {
        selected: factor,
        onPick: pick,
        same: SAME,
        span: 0.6,
        label: "The portfolio's macro tilts against the ASX 300",
        matchHeight: right.querySelector("svg")?.getBoundingClientRect().height,
        tip: (d) => [["Portfolio z", S.fmt(d.value)], ["Holdings with a reliable link", `${held.filter((s) => reliable(s, d.key)).length} of ${held.length}`]]
      });
    };
    redraws.push(wrap._draw);
    return wrap;
  }
  function drawContrib(box) {
    const W = S.data.meta.macro_stability_windows;
    const rows = S.contributions((s) => S.macroZ(s, factor));
    const span = (d3.max(rows, (d) => Math.abs(d.c)) || 1) * 1.05;
    const chart = S.el("div");
    box.replaceChildren(
      S.el("h3", { text: `Who creates the tilt: ${N[factor]}` }),
      S.el("p", { class: "sub", text: "Weight × z-score for each holding; the bars add up to the portfolio number. Faded = not a reliable link." }),
      chart
    );
    S.hbars(
      chart,
      rows.map((d) => ({
        label: d.s.ticker,
        value: d.c,
        ric: d.s.ric,
        sub: d.s.name,
        rel: reliable(d.s, factor),
        tip: [
          ["Contribution", S.fmt(d.c, 3)],
          ["z-score", S.fmt(d.v)],
          ["beta", S.fmt(d.s.macro.beta[factor])],
          ["p-value", S.fmt(d.s.macro.p[factor], 2, false)],
          ["Stability", `${d.s.macro.stable?.[factor] ?? "–"} of ${W} windows`],
          ["Reliable", reliable(d.s, factor) ? "yes" : "no"],
          ["Weight in sleeve", S.pct(d.w, 1)]
        ]
      })),
      { format: (v) => S.fmt(v, 3), span, color: (d) => {
        const c = d3.color(S.div(d.value, span));
        if (!d.rel) c.opacity = 0.32;
        return c.formatRgb();
      } }
    );
  }
  function historyCard() {
    const card = S.el("div", { class: "card", "data-draw": "" });
    card._draw = () => drawHistory(card);
    redraws.push(card._draw);
    return card;
  }
  let histRic = null;
  function drawHistory(card) {
    const H = S.data.meta.macro_history, W = S.data.meta.macro_stability_windows;
    const seg = S.el(
      "div",
      { class: "seg", role: "group", "aria-label": "Factor", style: "flex-wrap:wrap" },
      ...F.map((f) => S.el("button", { "aria-pressed": String(f === factor), text: N[f], onclick: () => pick(f) }))
    );
    const unit = factor === "AU10Y" ? "a 1 percentage-point rise in the 10-year yield" : `a 1% move in ${N[factor] === "ASX 300" ? "the ASX 300" : N[factor].toLowerCase()}`;
    const withHist = S.data.universe.filter((s2) => s2.macro?.history?.beta?.[factor]);
    if (!H || !withHist.length) {
      card.replaceChildren(
        S.el("h3", { text: `Beta over time: ${N[factor]}` }),
        S.el("div", { class: "empty", style: "padding:24px", text: "No beta history in the data file. Run update_dashboard.py." })
      );
      return;
    }
    const wt = S.weights();
    const held = withHist.filter((s2) => S.isHeld(s2.ric)).sort((a, b) => reliable(b, factor) - reliable(a, factor) || wt.get(b.ric) - wt.get(a.ric));
    if (!histRic || !withHist.some((s2) => s2.ric === histRic)) histRic = (held[0] || withHist[0]).ric;
    const s = S.byRic.get(histRic);
    const picker = S.stockPicker({
      stocks: withHist,
      label: "Stock to show",
      placeholder: "Ticker or name",
      onPick: (o) => {
        histRic = o.ric;
        drawHistory(card);
      }
    });
    card.replaceChildren(
      S.el("h3", { text: `Beta over time: ${N[factor]}` }),
      S.el("p", { class: "sub", text: `Each point is a 3-year regression, with windows ending every 6 months from ${fmtMY(H?.ends?.[0])} to ${fmtMY(H?.ends?.at(-1))}. Beta = the stock’s % move for ${unit}, with the other factors held still. Shaded band = beta ± 2 standard errors: where it clears the dashed zero line, the link is statistically clear. Dots = the ${W} windows the stability count uses (filled = counted). Blue = reliable, so the “what if” uses it.` }),
      S.el("div", { class: "controls" }, seg, S.el("label", { class: "slider" }, "Stock", picker)),
      historyChart(card, s, H)
    );
  }
  const fmtMY = (d) => d ? new Date(d).toLocaleDateString("en-AU", { month: "short", year: "numeric" }) : "";
  function historyChart(card, s, H) {
    const h = s.macro.history, b = h.beta[factor], se = h.se[factor], counted = h.counted?.[factor] || [];
    const n = b.length, ok = (i) => S.isNum(b[i]) && S.isNum(se[i]);
    const rel = reliable(s, factor), col = rel ? "#3987e5" : "#9a9992", Wn = S.data.meta.macro_stability_windows;
    const Wd = Math.max(480, card.clientWidth - 34), Ht = 300, M = { l: 52, r: 18, t: 14, b: 34 };
    const ends = H.ends.map((d) => new Date(d));
    const x = d3.scaleTime(d3.extent(ends), [M.l, Wd - M.r]);
    const lo = Math.min(0, d3.min(d3.range(n).filter(ok), (i) => b[i] - 2 * se[i]));
    const hi = Math.max(0, d3.max(d3.range(n).filter(ok), (i) => b[i] + 2 * se[i]));
    const padY = (hi - lo) * 0.08 || 0.1;
    const y = d3.scaleLinear([lo - padY, hi + padY], [Ht - M.b, M.t]).nice();
    const svg = d3.create("svg").attr("width", Wd).attr("height", Ht).attr("role", "img").attr("aria-label", `${s.ticker} ${N[factor]} beta over time`);
    svg.append("g").selectAll("line").data(y.ticks(6)).join("line").attr("class", "gridline").attr("x1", M.l).attr("x2", Wd - M.r).attr("y1", y).attr("y2", y);
    svg.append("g").selectAll("text").data(y.ticks(6)).join("text").attr("class", "tick").attr("x", M.l - 8).attr("y", (d) => y(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 1));
    svg.append("g").selectAll("text").data(x.ticks(d3.timeYear.every(1))).join("text").attr("class", "tick").attr("x", x).attr("y", Ht - M.b + 18).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => d.getFullYear());
    svg.append("line").attr("x1", M.l).attr("x2", Wd - M.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "#77766f").attr("stroke-dasharray", "4 4").attr("stroke-width", 1.2);
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${M.t}) rotate(-90)`).attr("text-anchor", "end").text("Beta →");
    const idx = d3.range(n);
    svg.append("path").attr("fill", rel ? "rgba(57,135,229,0.20)" : "rgba(255,255,255,0.08)").attr("d", d3.area().defined(ok).x((i) => x(ends[i])).y0((i) => y(b[i] - 2 * se[i])).y1((i) => y(b[i] + 2 * se[i]))(idx));
    svg.append("path").attr("fill", "none").attr("stroke", col).attr("stroke-width", 2.2).attr("stroke-linejoin", "round").attr("d", d3.line().defined(ok).x((i) => x(ends[i])).y((i) => y(b[i]))(idx));
    (H.stability_points || []).forEach((i, k) => {
      if (!ok(i)) return;
      svg.append("circle").attr("cx", x(ends[i])).attr("cy", y(b[i])).attr("r", 4.5).attr("stroke", col).attr("stroke-width", 1.8).attr("fill", counted[k] ? col : "#151615");
    });
    const guide = svg.append("line").attr("y1", M.t).attr("y2", Ht - M.b).attr("stroke", "#c3c2b7").attr("stroke-width", 1).attr("opacity", 0);
    svg.append("rect").attr("x", M.l).attr("width", Wd - M.l - M.r).attr("y", M.t).attr("height", Ht - M.t - M.b).attr("fill", "transparent").on("pointermove", (e) => {
      const [px] = d3.pointer(e), t = x.invert(px);
      const i = d3.minIndex(ends, (d) => Math.abs(d - t));
      guide.attr("x1", x(ends[i])).attr("x2", x(ends[i])).attr("opacity", 0.6);
      const k = (H.stability_points || []).indexOf(i);
      S.tip.show(e, s.ticker, `3-year window to ${fmtD(H.ends[i])}`, ok(i) ? [
        ["Beta", S.fmt(b[i], 3)],
        ["Range (± 2 s.e.)", `${S.fmt(b[i] - 2 * se[i], 3)} to ${S.fmt(b[i] + 2 * se[i], 3)}`],
        ["Statistically clear", Math.abs(b[i] / se[i]) >= 2 ? "yes" : "no"],
        ...k >= 0 ? [["Counted in stability", counted[k] ? "yes" : "no"]] : []
      ] : [["Beta", "not enough data"]]);
    }).on("pointerleave", () => {
      guide.attr("opacity", 0);
      S.tip.hide();
    });
    const now = b[n - 1];
    return S.el(
      "div",
      { class: "beta-hist" },
      S.el(
        "div",
        { class: "beta-hist-head" },
        S.el("b", { text: s.ticker }),
        S.el("span", { class: "nm", text: s.name }),
        S.el("span", { text: `β now ${S.fmt(now, 2)}` }),
        S.el("span", { text: `stable in ${s.macro.stable?.[factor] ?? "–"} of ${Wn} windows` }),
        S.el("span", { class: "badge" + (rel ? " rel" : ""), text: rel ? "reliable link" : "not a reliable link" }),
        S.el("span", { text: S.isHeld(s.ric) ? `held · ${S.pct(S.fundWeight(s.ric), 1)}` : "not held" }),
        S.el("button", { class: "ov-go", text: "Open stock page →", onclick: () => S.openStock(s.ric) })
      ),
      svg.node()
    );
  }
  function scenarioCard() {
    const meta = S.data.meta;
    const held = S.held().filter((s) => s.macro);
    const links = F.filter((f) => f !== "Market").reduce((a, f) => a + held.filter((s) => reliable(s, f)).length, 0);
    const scen = S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "What if…" }),
      S.el("p", { class: "sub", text: `Each holding’s estimate uses only its reliable links: the ASX 300 for every stock, plus a macro factor only where the link is clear today (p < ${S.data.settings.macro_reliable_p}) and in at least ${needWindows()} of ${meta.macro_stability_windows} past windows (${links} of ${held.length * (F.length - 1)} holding–factor links pass). The factors you don’t move follow their usual co-movement with the ones you do.` })
    );
    const sliders = S.el("div", { class: "controls", style: "gap:14px 26px" });
    const readout = S.el("div", { class: "tiles", style: "margin:12px 0" });
    const bars = S.el("div");
    F.forEach((f) => {
      const [lo, hi, step, unit] = SHOCKS[f];
      const lab = S.el("b", { text: fmtMove(moves[f], unit) });
      const inp = S.el("input", { type: "range", min: lo, max: hi, step, value: moves[f], "aria-label": N[f] });
      inp.addEventListener("input", () => {
        moves[f] = +inp.value;
        lab.textContent = fmtMove(moves[f], unit);
        update();
      });
      sliders.append(S.el("label", { class: "slider" }, N[f], inp, lab));
    });
    const impliedLine = S.el("p", { class: "note", style: "margin:10px 0 0" });
    const r2 = meta.macro_active_r2;
    scen.append(
      sliders,
      S.el(
        "div",
        { class: "controls", style: "margin-top:12px" },
        S.el("button", { class: "chip", text: "Reset scenario", onclick: () => {
          F.forEach((f) => moves[f] = 0);
          render();
        } })
      ),
      impliedLine,
      readout,
      S.el("p", { class: "note", style: "margin:-4px 0 12px", text: S.isNum(r2) ? `A rough guide: over the last three years these six factors explained ${S.pct(r2, 0)} of the portfolio’s weekly moves relative to the ASX 300${S.edited ? " (holdings in the input workbook)" : ""}. The rest was stock-specific.` : "A rough guide only." }),
      S.el("p", { class: "sub", text: "Estimated move for each holding (its betas on its reliable links × each factor’s move, summed):" }),
      bars
    );
    function update() {
      const { full: m, implied } = scenarioMoves();
      const est = (s) => F.reduce((a, f) => a + (reliable(s, f) ? scenBeta(s, f) : 0) * m[f], 0);
      impliedLine.textContent = implied.length ? "Over the last three years, a move like this usually came with: " + implied.map((f) => `${N[f]} ${fmtFactor(f, m[f])}`).join(", ") + ". Those are included below." : "";
      const e = S.exposure((s) => s.macro ? est(s) : NaN);
      readout.replaceChildren(
        S.tile("Portfolio estimate", S.pct(e.portfolio, 1, true), "equity sleeve, before cash"),
        S.tile("ASX 300 estimate", S.pct(e.benchmark, 1, true), "same method, market-cap weighted"),
        S.tile("Relative to ASX 300", S.pct(e.active, 1, true), e.active >= 0 ? "portfolio does better" : "portfolio does worse")
      );
      if (F.every((f) => !moves[f])) {
        bars.replaceChildren(S.el("div", {
          class: "empty",
          style: "padding:24px",
          text: "Move a slider above to run a scenario, for example iron ore −10% or the 10-year yield +50 bp."
        }));
        return;
      }
      const moved = F.filter((f) => Math.abs(m[f]) > 1e-9);
      const rows = S.held().filter((s) => s.macro).map((s) => ({ s, v: est(s) })).sort((a, b) => b.v - a.v);
      S.hbars(
        bars,
        rows.map((d) => ({
          label: d.s.ticker,
          value: d.v,
          ric: d.s.ric,
          sub: d.s.name,
          tip: [["Estimated move", S.pct(d.v, 1, true)], ...moved.map((f) => reliable(d.s, f) ? [`${N[f]} ${fmtFactor(f, m[f])} × beta ${S.fmt(scenBeta(d.s, f))}`, S.pct(scenBeta(d.s, f) * m[f], 1, true)] : [`${N[f]} ${fmtFactor(f, m[f])}`, "no reliable link"])]
        })),
        { format: (v) => S.pct(v, 1, true) }
      );
    }
    scen._update = update;
    scen.setAttribute("data-draw", "");
    scen._draw = update;
    return scen;
  }
  function tableCard() {
    const meta = S.data.meta;
    const card = S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Holdings: macro z-scores" }),
      S.el("p", { class: "sub", text: `Small number = in how many of ${meta.macro_stability_windows} windows the link was clear. Faded = not reliable (reliable = clear today at p < ${S.data.settings.macro_reliable_p} and in at least ${needWindows()} of ${meta.macro_stability_windows} windows), so the “what if” leaves it out. Bold = clear today at the stricter p < 0.05. The z-scores are measured against the ASX 300, so its row sits at 0 by design.` })
    );
    const tb = S.el("div", { style: "overflow-x:auto", "data-draw": "" });
    card.append(tb);
    const cols = F.map((f) => ({
      label: N[f],
      get: (s) => S.macroZ(s, f),
      bold: (s) => s.macro?.p?.[f] < 0.05,
      suffix: (s) => s.macro?.stable?.[f],
      faded: (s) => !reliable(s, f),
      format: (v) => S.fmt(v)
    }));
    cols.push({ label: "R²", get: (s) => s.macro?.r2, format: (v) => S.fmt(v, 2, false), color: false });
    tb._draw = () => S.heatTable(tb, cols, S.held(), { sortCol: 2, footer: [
      { label: "Portfolio", get: (c) => S.exposure(c.get).portfolio },
      { label: "ASX 300", get: (c) => S.exposure(c.get).benchmark }
    ] });
    return card;
  }
  S.register("macro", render, {
    subs: () => [
      { id: "exposures", label: "Exposures", title: "How the holdings move with rates, commodities and the market; tilts, betas over time and the What if" },
      { id: "rates", label: "Rates", title: "The fund's risk-free rate, equity risk premium and cost of equity (Damodaran's method)" },
      { id: "wacc", label: "WACC", title: "Each stock's WACC, built up from its peers' betas (Damodaran's method)" },
      { id: "regime", label: "Regime", title: "Australian macro regimes and historical returns" }
    ],
    initial: "exposures"
  });
})();
