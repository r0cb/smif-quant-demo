(function(root) {
  const FIELDS = {
    growth_view: { label: "Growth Gap View", kind: "note" },
    exit_basis: { label: "Exit Multiple Basis", kind: "basis" },
    exit_multiple: { label: "Exit Multiple (x)", kind: "x" },
    terminal_g: { label: "Terminal Growth (%)", kind: "pct" },
    wacc: { label: "WACC (%)", kind: "pct" },
    rev_cagr: { label: "Revenue CAGR, Forecast (%)", kind: "pct" },
    years: { label: "Forecast Years", kind: "n" },
    gm_avg: { label: "Gross Margin, Forecast Avg (%)", kind: "pct" },
    gm_term: { label: "Gross Margin, Terminal (%)", kind: "pct" },
    ebit_avg: { label: "EBIT Margin, Forecast Avg (%)", kind: "pct" },
    ebit_term: { label: "EBIT Margin, Terminal (%)", kind: "pct" },
    pbt_avg: { label: "PBT Margin, Forecast Avg (%)", kind: "pct" },
    pbt_term: { label: "PBT Margin, Terminal (%)", kind: "pct" },
    fcff_avg: { label: "FCFF Margin, Forecast Avg (%)", kind: "pct" },
    fcff_term: { label: "FCFF Margin, Terminal (%)", kind: "pct" },
    tv_share: { label: "Terminal Value Share (%)", kind: "pct" }
  };
  const BASES = ["P/E", "EV/EBITDA", "EV/EBIT"];
  const DEFAULT_FLAGS = {
    growth_over_pp: 3,
    terminal_over_pp: 1,
    terminal_wacc_gap_pp: 2,
    wacc_vs_coe_pp: 1.5,
    wacc_vs_build_pp: 1,
    rev_vs_cons_pp: 5,
    wacc_outlier_pp: 2,
    tv_share_max: 0.75,
    consistency: 0.25,
    roic_multiple: 2
  };
  const MARGINS = [["gm", "gross margin"], ["ebit", "EBIT margin"], ["pbt", "PBT margin"]];
  const REASON = {
    exit_basis: "exit_multiple",
    years: "rev_cagr",
    gm_avg: "gm_term",
    ebit_avg: "ebit_term",
    pbt_avg: "pbt_term",
    fcff_avg: "fcff_term"
  };
  const reasonField = (k) => REASON[k] || k;
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  const p1 = (x) => `${(x * 100).toFixed(1).replace("-", "−")}%`;
  const pp = (x) => `${(Math.abs(x) * 100).toFixed(1)} pp`;
  const x1 = (x) => `${x.toFixed(1)}x`;
  function merge(sheet, sheetDate, site) {
    const out = {};
    for (const k of Object.keys(FIELDS)) {
      const s = site && site[k], sv = sheet && sheet[k];
      const siteNewer = s && s.value !== null && s.value !== void 0 && (sv === null || sv === void 0 || !sheetDate || String(s.at || "") > String(sheetDate));
      if (siteNewer) out[k] = { value: s.value, why: s.why || "", src: "site", by: s.by || "", at: s.at || "" };
      else if (sv !== null && sv !== void 0) out[k] = { value: sv, why: s && s.why || "", src: "sheet", by: "", at: sheetDate || "" };
      else out[k] = { value: null, why: s && s.why || "", src: null, by: s && s.by || "", at: s && s.at || "" };
    }
    return out;
  }
  const val = (m, k) => m[k] && m[k].value !== null && m[k].value !== void 0 ? m[k].value : null;
  const hasAny = (m) => Object.keys(FIELDS).some((k) => val(m, k) !== null);
  function impliedGrowth(price, eps1, payout, exitPe, r, years) {
    if (![price, eps1, payout, exitPe, r].every(num) || price <= 0 || eps1 <= 0 || exitPe <= 0) return null;
    const value = (g) => {
      let v = 0;
      for (let t = 1; t <= years; t++) v += payout * eps1 * Math.pow(1 + g, t - 1) / Math.pow(1 + r, t);
      return v + exitPe * eps1 * Math.pow(1 + g, years) / Math.pow(1 + r, years);
    };
    let lo = -0.5, hi = 1;
    if (!(value(lo) <= price && price <= value(hi))) return null;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (value(mid) < price) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function growthLine(b, meta, merged, target) {
    const g = b && b.g || {}, m = b && b.model;
    const basis = val(merged, "exit_basis"), ex = val(merged, "exit_multiple");
    const exitPe = basis === "P/E" && num(ex) ? ex : meta.exit_pe;
    const ours = m && num(target) ? impliedGrowth(target, m.eps1, m.payout, exitPe, meta.r, meta.years || 10) : null;
    return {
      price: num(g.price) ? g.price : null,
      cons: num(g.cons) ? g.cons : null,
      ours,
      exit: exitPe,
      exitFrom: basis === "P/E" && num(ex) ? "ours" : "market"
    };
  }
  function forecastGrowth(b, merged) {
    const rg = val(merged, "rev_cagr"), n = val(merged, "years"), years = num(n) && n > 0 ? n : 5;
    if (!num(rg)) return null;
    for (const key of ["pbt", "ebit"]) {
      const now = b && b.m && b.m[key] && b.m[key].last;
      const end = num(val(merged, key + "_term")) ? val(merged, key + "_term") : val(merged, key + "_avg");
      if (num(now) && now > 0 && num(end) && end > 0)
        return { g: (1 + rg) * Math.pow(end / now, 1 / years) - 1, rev: rg, key, now, end, years };
    }
    return { g: rg, rev: rg, key: null, now: null, end: null, years };
  }
  function impliedExit(b, merged, target, consTp) {
    const ex = val(merged, "exit_multiple"), basis = val(merged, "exit_basis"), tv = val(merged, "tv_share"), mk = b && b.mkt;
    if (!num(ex) || ex <= 0 || !basis || !num(tv) || tv <= 0 || tv > 1 || !num(target) || target <= 0) return null;
    const ndps = basis === "P/E" ? 0 : mk && num(mk.price) && num(mk.ev_mcap) ? mk.price * (mk.ev_mcap - 1) : null;
    if (ndps === null) return null;
    const base = target + ndps;
    if (!(base > 0)) return null;
    const at = (p) => {
      if (!num(p) || p <= 0) return null;
      const k = 1 - (target - p) / (tv * base);
      return { at: p, exit: k > 0 ? ex * k : null, below: k <= 0 };
    };
    return { basis, ex, tv, ndps, price: at(mk && mk.price), cons: at(consTp) };
  }
  function consistency(b, meta, merged) {
    b = b || {};
    const out = {}, basis = val(merged, "exit_basis"), ex = val(merged, "exit_multiple");
    const tg = val(merged, "terminal_g"), wacc = val(merged, "wacc");
    const fT = val(merged, "fcff_term"), eT = val(merged, "ebit_term"), tax = num(meta.tax) ? meta.tax : 0.3;
    const req = basis === "P/E" ? num(b.coe) ? b.coe : meta.r : wacc;
    if (num(ex) && num(tg) && num(req) && req - tg > 1e-3) {
      if (basis === "P/E" && b.model && num(b.model.payout)) {
        const steady = num(b.roe) && b.roe > tg ? 1 - tg / b.roe : null, payout = steady !== null ? steady : b.model.payout;
        out.gordon = {
          basis,
          ex,
          tg,
          req,
          implied: payout / (req - tg),
          how: steady !== null ? `a steady-state payout of ${p1(payout)} (1 − growth ÷ ROE of ${p1(b.roe)}) at a ${p1(req)} cost of equity` : `today's ${p1(payout)} payout at a ${p1(req)} cost of equity`
        };
      } else if (basis === "EV/EBIT" && num(fT) && num(eT) && eT > 0) {
        out.gordon = {
          basis,
          ex,
          tg,
          req,
          implied: fT / eT * (1 + tg) / (req - tg),
          how: `your terminal FCFF / EBIT of ${(fT / eT).toFixed(2)} at a ${p1(req)} WACC`
        };
      }
      if (out.gordon && !(out.gordon.implied > 0)) delete out.gordon;
    }
    if (num(fT) && num(eT) && eT > 0 && num(tg) && tg > 0) {
      const nopat = eT * (1 - tax), rate = 1 - fT / nopat;
      out.reinvest = { fcff: fT, nopat, rate, tg, ronic: rate > 0 ? tg / rate : null, roic: num(b.roic) ? b.roic : null };
    }
    return out;
  }
  function flags(b, meta, merged, ctx) {
    b = b || {};
    ctx = ctx || {};
    const rate = ctx.rate || {}, what = rate.coeOnly ? "cost of equity" : "WACC";
    const F = Object.assign({}, DEFAULT_FLAGS, meta.flags || {}), out = [];
    const add = (field, sev, short, q) => out.push({ field, sev, short, q });
    const range = (v, st) => {
      if (!st || !num(st.lo) || !num(st.hi) || !num(v)) return 0;
      const w = Math.max(st.hi - st.lo, Math.abs(st.med || st.hi) * 0.05, 1e-6);
      return v > st.hi ? (v - st.hi) / w : v < st.lo ? (st.lo - v) / w : 0;
    };
    const gl = ctx.growth;
    if (gl && num(gl.ours)) {
      const ref = [gl.price, gl.cons].filter(num);
      const top = ref.length ? Math.max(...ref) : null;
      if (num(top) && gl.ours - top > F.growth_over_pp / 100)
        add(
          "growth_view",
          1 + (gl.ours - top) / (F.growth_over_pp / 100) / 2,
          "target needs more growth",
          `Our target needs earnings growth of ${p1(gl.ours)} a year for ${meta.years || 10} years, ${pp(gl.ours - top)} more than ${gl.price === top ? `today's price implies (${p1(gl.price)})` : `consensus (${p1(gl.cons)})`}. What does the market miss?`
        );
    }
    const fc = ctx.forecast;
    if (gl && num(gl.ours) && fc && num(fc.g) && gl.ours - fc.g > F.growth_over_pp / 100)
      add(
        "growth_view",
        1 + (gl.ours - fc.g) / (F.growth_over_pp / 100) / 2,
        "target needs more than our forecasts",
        `Our target needs earnings growth of ${p1(gl.ours)} a year, but your DCF's forecasts give about ${p1(fc.g)} (revenue ${p1(fc.rev)} a year${fc.key ? `, ${fc.key === "pbt" ? "pre-tax" : "EBIT"} margin ${p1(fc.now)} to ${p1(fc.end)}` : ""} over ${fc.years} years). Where does the rest of the target come from?`
      );
    const basis = val(merged, "exit_basis"), ex = val(merged, "exit_multiple");
    if (num(ex) && basis && b.exit && b.exit[basis]) {
      const st = b.exit[basis], s = range(ex, st);
      const span = st.freq === "monthly" ? "5-year" : "10-year";
      if (s > 0) add(
        "exit_multiple",
        1 + s,
        `exit ${basis} ${ex > st.hi ? "above" : "below"} its ${span} range`,
        `Your exit ${basis} of ${x1(ex)} is ${ex > st.hi ? "above" : "below"} its own ${span} range (${x1(st.lo)} to ${x1(st.hi)}, median ${x1(st.med)}). Why will it trade ${ex > st.hi ? "higher" : "lower"} than it has?`
      );
    }
    const ie = ctx.exitImp && ctx.exitImp.price;
    if (ie && ie.below)
      add(
        "exit_multiple",
        2.5,
        "price below your forecast years' value",
        `Today's price (A$${ie.at.toFixed(2)}) is below what your forecast years alone are worth, before any terminal value. If your forecasts were right the stock would be very cheap: what does the market doubt about them?`
      );
    else if (ie && num(ie.exit) && basis && b.exit && b.exit[basis] && ie.exit < b.exit[basis].lo) {
      const st = b.exit[basis], span = st.freq === "monthly" ? "5-year" : "10-year";
      add(
        "exit_multiple",
        1 + range(ie.exit, st),
        "price needs an exit below its range",
        `If your forecasts and WACC are right, today's price only needs an exit ${basis} of ${x1(ie.exit)}, below its own ${span} range (${x1(st.lo)} to ${x1(st.hi)}). Either the market doubts your forecasts or the stock is very cheap: which, and why?`
      );
    }
    const tg = val(merged, "terminal_g"), wacc = val(merged, "wacc");
    if (num(tg)) {
      if (num(wacc) && wacc - tg <= F.terminal_wacc_gap_pp / 100)
        add(
          "terminal_g",
          3 + Math.max(0, tg - wacc) * 100,
          tg >= wacc ? `terminal growth ≥ ${what}` : `terminal growth close to ${what}`,
          tg >= wacc ? `Your terminal growth (${p1(tg)}) is at or above your ${what} (${p1(wacc)}): the terminal value is infinite. Which is wrong?` : `Your terminal growth (${p1(tg)}) is within ${pp(wacc - tg)} of your ${what} (${p1(wacc)}), so the terminal value is very sensitive to both. Can you justify the gap?`
        );
      if (num(meta.rf) && tg > meta.rf)
        add(
          "terminal_g",
          2 + (tg - meta.rf) * 100,
          "terminal growth above the risk-free rate",
          `Your terminal growth of ${p1(tg)} is above the risk-free rate (${p1(meta.rf)}), the usual ceiling for growth forever: it stands in for the economy's long-run nominal growth. Why will this company outgrow the economy forever?`
        );
      const refs = [];
      if (num(meta.terminal_g)) refs.push([meta.terminal_g, `the fund's terminal growth (${p1(meta.terminal_g)}, Macro › Rates)`]);
      if (b.tg && num(b.tg.ltg)) refs.push([b.tg.ltg, `consensus long-term growth (${p1(b.tg.ltg)})`]);
      const over = refs.filter(([v]) => tg - v > F.terminal_over_pp / 100).sort((a, c) => c[0] - a[0]);
      if (over.length) add(
        "terminal_g",
        1 + (tg - over[over.length - 1][0]) / (F.terminal_over_pp / 100) / 2,
        "terminal growth above anchors",
        `Your terminal growth of ${p1(tg)} is above ${over.map((o) => o[1]).join(" and ")}. Why can it grow faster forever?`
      );
    }
    if (num(wacc)) {
      if (num(rate.build)) {
        const gap = wacc - rate.build;
        if (Math.abs(gap) > F.wacc_vs_build_pp / 100 + 1e-9)
          add(
            "wacc",
            1 + Math.abs(gap) / (F.wacc_vs_build_pp / 100) / 2,
            `${what} ${pp(gap)} ${gap > 0 ? "above" : "below"} its build-up`,
            `Your ${what} of ${p1(wacc)} is ${pp(gap)} ${gap > 0 ? "above" : "below"} its build-up on Macro › WACC (${p1(rate.build)}${rate.peers ? `, from ${rate.peers} peers` : ""}). ` + (gap > 0 ? "What risk do its peers not have?" : "Why is it safer than its peers?")
          );
      } else if (num(b.coe) && Math.abs(wacc - b.coe) > F.wacc_vs_coe_pp / 100) {
        const rf = num(meta.capm_rf) ? meta.capm_rf : meta.rf, erp = num(meta.capm_erp) ? meta.capm_erp : meta.erp;
        add(
          "wacc",
          1 + Math.abs(wacc - b.coe) / (F.wacc_vs_coe_pp / 100) / 2,
          `${what} ${pp(wacc - b.coe)} ${wacc > b.coe ? "above" : "below"} its CAPM`,
          `Your ${what} of ${p1(wacc)} is ${pp(wacc - b.coe)} ${wacc > b.coe ? "above" : "below"} the stock's cost of equity on the fund's numbers (${p1(b.coe)}: risk-free ${num(rf) ? p1(rf) : "?"} + beta ${num(b.beta) ? b.beta.toFixed(2) : "?"} × ERP ${num(erp) ? p1(erp) : "?"}). ` + (wacc > b.coe ? "What extra risk are you pricing in?" : rate.coeOnly ? "Why is it less risky than its beta suggests?" : "Is that the debt in the mix, or a lower risk view?")
        );
      }
      const peers = (ctx.peerWacc || []).filter(num);
      if (peers.length >= 4) {
        const sorted = [...peers].sort((a, c) => a - c), med = sorted[Math.floor(sorted.length / 2)];
        const isMax = wacc >= sorted[sorted.length - 1], isMin = wacc <= sorted[0];
        if ((isMax || isMin) && Math.abs(wacc - med) > F.wacc_outlier_pp / 100)
          add(
            "wacc",
            1 + Math.abs(wacc - med) / (F.wacc_outlier_pp / 100) / 2,
            `${isMax ? "highest" : "lowest"} ${what} in the portfolio`,
            `Your ${what} of ${p1(wacc)} is the ${isMax ? "highest" : "lowest"} among the ${rate.coeOnly ? "banks and insurers" : "holdings"} (median ${p1(med)}). Is this stock really that much ${isMax ? "riskier" : "safer"}?`
          );
      }
    }
    const rg = val(merged, "rev_cagr");
    if (num(rg) && b.rev) {
      const cons = [b.rev.cons1, b.rev.cons2].filter(num), c = cons.length ? cons.reduce((a, v) => a + v, 0) / cons.length : null;
      const gaps = [];
      if (num(c) && Math.abs(rg - c) > F.rev_vs_cons_pp / 100) gaps.push([Math.abs(rg - c), `consensus (${p1(c)} a year over the next ${cons.length === 2 ? "two years" : "year"})`]);
      if (num(b.rev.hist5) && Math.abs(rg - b.rev.hist5) > F.rev_vs_cons_pp / 100) gaps.push([Math.abs(rg - b.rev.hist5), `its last 5 years (${p1(b.rev.hist5)} a year)`]);
      if (gaps.length) {
        gaps.sort((a, c2) => c2[0] - a[0]);
        add(
          "rev_cagr",
          1 + gaps[0][0] / (F.rev_vs_cons_pp / 100) / 2,
          `revenue growth ${rg > (num(c) ? c : b.rev.hist5) ? "above" : "below"} consensus`,
          `Your revenue growth of ${p1(rg)} a year is ${pp(gaps[0][0])} away from ${gaps.map((g) => g[1]).join(" and ")}. What drives the difference?`
        );
      }
    }
    for (const [key, name] of MARGINS) {
      const st = b.m && b.m[key];
      if (!st) continue;
      for (const [suffix, when] of [["_avg", "forecast-average"], ["_term", "terminal"]]) {
        const v = val(merged, key + suffix);
        if (!num(v)) continue;
        const s = range(v, { lo: st.min, hi: st.max, med: st.med });
        if (s > 0) {
          add(
            key + suffix,
            1 + s,
            `${when} ${name} ${v > st.max ? "above" : "below"} its 10-year range`,
            `Your ${when} ${name} of ${p1(v)} is ${v > st.max ? "above" : "below"} anything in the last ${st.n} years (${p1(st.min)} to ${p1(st.max)}; mid-cycle ${p1(st.med)}). What has structurally changed?`
          );
        } else if (suffix === "_term" && num(st.q1) && num(st.q3) && Math.abs(v - st.med) > Math.max(st.q3 - st.q1, 5e-3)) {
          add(
            key + suffix,
            1 + (Math.abs(v - st.med) - (st.q3 - st.q1)) / Math.max(st.q3 - st.q1, 5e-3) / 2,
            `terminal ${name} ${v > st.med ? "above" : "below"} mid-cycle`,
            `Your terminal ${name} of ${p1(v)} is ${v > st.med ? "above" : "below"} its mid-cycle (10-year median ${p1(st.med)}) by more than its usual spread. Why should the steady state be ${v > st.med ? "better" : "worse"} than the cycle's middle?`
          );
        }
      }
    }
    if (b.fcf) for (const [suffix, when] of [["_avg", "forecast-average"], ["_term", "terminal"]]) {
      const v = val(merged, "fcff" + suffix), st = b.fcf;
      if (!num(v)) continue;
      const s = range(v, { lo: st.min, hi: st.max, med: st.med });
      if (s > 0) add(
        "fcff" + suffix,
        1 + s,
        `${when} FCFF margin ${v > st.max ? "above" : "below"} its history`,
        `Your ${when} FCFF margin of ${p1(v)} is ${v > st.max ? "above" : "below"} its free-cash-flow margin over the last ${st.n} years (${p1(st.min)} to ${p1(st.max)}). Where does the extra cash come from?`
      );
    }
    const tv = val(merged, "tv_share");
    if (num(tv) && tv > F.tv_share_max)
      add(
        "tv_share",
        1 + (tv - F.tv_share_max) * 10,
        "most value in the terminal",
        `${p1(tv)} of your value comes after the forecast years. The target rests on the terminal assumptions: are they the ones you're most sure of?`
      );
    const cs = consistency(b, meta, merged);
    if (cs.gordon && Math.abs(cs.gordon.ex / cs.gordon.implied - 1) > F.consistency) {
      const g = cs.gordon;
      add(
        "exit_multiple",
        1 + Math.abs(g.ex / g.implied - 1) / F.consistency / 2,
        "exit multiple vs terminal growth",
        `Your terminal growth of ${p1(g.tg)} implies an exit ${g.basis} of about ${x1(g.implied)} (Gordon growth, ${g.how}), but your exit is ${x1(g.ex)}. Which one does the model really rest on?`
      );
    }
    const ri = cs.reinvest;
    if (ri && ri.rate <= 0)
      add(
        "fcff_term",
        2.5,
        "growth with no reinvestment",
        `Your terminal FCFF margin (${p1(ri.fcff)}) is at or above the after-tax EBIT margin (${p1(ri.nopat)}), so nothing is reinvested, yet it grows ${p1(ri.tg)} a year forever. Where does the growth come from?`
      );
    else if (ri && num(ri.roic) && ri.roic > 0 && ri.ronic > F.roic_multiple * ri.roic)
      add(
        "fcff_term",
        1 + ri.ronic / (F.roic_multiple * ri.roic) / 2,
        "implied return on new capital",
        `Growing ${p1(ri.tg)} a year while reinvesting ${p1(ri.rate)} of after-tax profit needs a ${p1(ri.ronic)} return on new capital, over ${F.roic_multiple}× today's ROIC (${p1(ri.roic)}). Is that moat real?`
      );
    return out.sort((a, c) => c.sev - a.sev);
  }
  function challenges(b, meta, sheet, sheetDate, site, target, peerWacc, consTp, rate) {
    const merged = merge(sheet, sheetDate, site);
    const growth = growthLine(b, meta || {}, merged, target);
    const exitImp = impliedExit(b, merged, target, consTp), forecast = forecastGrowth(b, merged);
    const fl = flags(b, meta || {}, merged, { growth, peerWacc, exitImp, forecast, rate });
    const open = fl.filter((f) => !(merged[reasonField(f.field)] && merged[reasonField(f.field)].why));
    return { merged, growth, exitImp, forecast, flags: fl, open, entered: hasAny(merged) };
  }
  root.SMIF_DCF = {
    FIELDS,
    BASES,
    DEFAULT_FLAGS,
    MARGINS,
    merge,
    val,
    reasonField,
    impliedGrowth,
    growthLine,
    forecastGrowth,
    impliedExit,
    consistency,
    flags,
    challenges,
    hasAny
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
