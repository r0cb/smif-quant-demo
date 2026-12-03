(function() {
  const S = window.SMIF;
  if (!S.data || S.data.settings?.macro_lab !== true || !S.data.meta.lab) return;
  const L = S.data.meta.lab, K = () => S.chartKit, isNum = S.isNum;
  const months = L.months, T = months.length, MAXLAG = L.max_lag || 12, ROLL = L.rolling || 24;
  const CAP = 25;
  const state = { ric: null, driver: "Brent", excess: true, lag: null };
  const TEAM = S.data.meta.macro_team || {};
  const teamRows = (TEAM.status || []).filter((r) => (r.frequency === "M" || r.frequency === "D") && TEAM.series?.[r.id]);
  const DRIVERS = /* @__PURE__ */ new Map();
  Object.entries(L.drivers || {}).forEach(([k, d]) => DRIVERS.set(k, { label: d.label, how: d.how, group: "Markets (Macro sheet)", v: d.v }));
  teamRows.forEach((r) => {
    const s = TEAM.series[r.id], byMonth = new Map(s.d.map((d, i) => [d.slice(0, 7), s.v[i]]));
    DRIVERS.set("team:" + r.id, {
      label: r.name.startsWith(r.country) ? r.name : `${r.country} · ${r.name}`,
      how: r.units === "%" ? "pp" : "pct",
      group: `Macro team: ${r.group}`,
      v: months.map((m) => byMonth.get(m) ?? null)
    });
  });
  if (!DRIVERS.has(state.driver)) state.driver = DRIVERS.keys().next().value;
  const pctChange = (v) => v.map((x, i) => i && isNum(x) && isNum(v[i - 1]) && v[i - 1] > 0 && x > 0 ? (x / v[i - 1] - 1) * 100 : null);
  const ppChange = (v) => v.map((x, i) => i && isNum(x) && isNum(v[i - 1]) ? x - v[i - 1] : null);
  const marketR = pctChange(L.market || []);
  function driverChanges(key) {
    const d = DRIVERS.get(key);
    return d ? d.how === "pp" ? ppChange(d.v) : pctChange(d.v) : [];
  }
  function lenses(s, excess) {
    const ser = s.ser || {};
    const price = ser.lr ? pctChange(ser.lr).map((r, i) => isNum(r) ? excess ? isNum(marketR[i]) ? r - marketR[i] : null : r : null) : null;
    const earn = ser.le ? pctChange(ser.le).map((r) => isNum(r) ? Math.max(-CAP, Math.min(CAP, r)) : null) : null;
    return { price, earn };
  }
  const erf = (x) => {
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
  };
  const pTwoSided = (z) => 1 - erf(Math.abs(z) / Math.SQRT2);
  function stats(y, x, lag, from = 0, to = T) {
    const xs = [], ys = [], idx = [];
    for (let t = Math.max(from, lag); t < to; t++) if (isNum(y?.[t]) && isNum(x?.[t - lag])) {
      xs.push(x[t - lag]);
      ys.push(y[t]);
      idx.push(t);
    }
    const n = xs.length;
    if (n < 12) return { n, r: null };
    const mx = d3.mean(xs), my = d3.mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my);
      sxx += (xs[i] - mx) ** 2;
      syy += (ys[i] - my) ** 2;
    }
    if (!sxx || !syy) return { n, r: null };
    const r = sxy / Math.sqrt(sxx * syy), slope = sxy / sxx;
    const z = r * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r));
    return { n, r, slope, lag, p: pTwoSided(z), band: 1.96 / Math.sqrt(n), xs, ys, idx, up: d3.mean(ys.filter((_, i) => xs[i] > 0)), down: d3.mean(ys.filter((_, i) => xs[i] < 0)) };
  }
  const profile = (y, x) => d3.range(0, MAXLAG + 1).map((k) => ({ lag: k, ...stats(y, x, k) }));
  const best = (prof) => prof.filter((p) => isNum(p.r)).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0] || null;
  const unit = (how) => how === "pp" ? "pp" : "%";
  const f2 = (v) => isNum(v) ? v.toFixed(2).replace("-", "−") : "–";
  const sgn = (v, d = 1) => !isNum(v) ? "–" : +v.toFixed(d) === 0 ? 0 .toFixed(d) : (v > 0 ? "+" : "") + v.toFixed(d).replace("-", "−");
  const lagWord = (k) => k === 0 ? "in the same month" : `${k} month${k > 1 ? "s" : ""} later`;
  function verdict(lensName, prof, sel, d) {
    const b = best(prof);
    if (!b) return `${lensName}: not enough months of data.`;
    const s = prof[sel];
    const beyond = isNum(s.r) && Math.abs(s.r) > s.band;
    const size = d.how === "pp" ? `A 1 pp rise in ${d.label}` : `A 10% rise in ${d.label}`;
    const move = isNum(s.slope) ? d.how === "pp" ? s.slope : s.slope * 10 : null;
    return `${lensName}, against ${d.label} ${sel === 0 ? "in the same month" : `${sel} month${sel === 1 ? "" : "s"} earlier`}: correlation ${f2(s.r)} over ${s.n} months, ` + (beyond ? "beyond the chance band" : "within the chance band (could easily be chance)") + (isNum(move) ? `. ${size} went with ${sgn(move)}% on average` : "") + (b.lag !== sel ? `. Strongest lag: ${b.lag} (${f2(b.r)}).` : ".");
  }
  S.openLab = (ric) => {
    state.ric = ric;
    state.lag = null;
    S.show("screener", "lab");
  };
  S.renderLab = function(panel) {
    const held = S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric));
    if (!state.ric || !S.byRic.has(state.ric)) state.ric = (held.find((s2) => s2.ser?.le) || held[0] || S.data.universe[0]).ric;
    const s = S.byRic.get(state.ric), d = DRIVERS.get(state.driver);
    const x = driverChanges(state.driver), { price, earn } = lenses(s, state.excess);
    const pPrice = price ? profile(price, x) : null, pEarn = earn ? profile(earn, x) : null;
    if (state.lag === null) state.lag = (best(pEarn || []) || best(pPrice || []) || { lag: 0 }).lag;
    const sel = state.lag;
    const stockSel = S.el(
      "select",
      { "aria-label": "Stock" },
      S.el("optgroup", { label: "Holdings" }, ...held.map((h) => S.el("option", { value: h.ric, text: `${h.ticker} · ${h.name}` }))),
      S.el("optgroup", { label: "ASX 300" }, ...S.data.universe.filter((u) => !S.isHeld(u.ric)).sort((a, b) => a.ticker.localeCompare(b.ticker)).map((u) => S.el("option", { value: u.ric, text: `${u.ticker} · ${u.name}` })))
    );
    stockSel.value = state.ric;
    stockSel.addEventListener("change", () => {
      state.ric = stockSel.value;
      state.lag = null;
      S.renderLab(panel);
    });
    const groups = d3.groups([...DRIVERS.entries()], ([, v]) => v.group);
    const drvSel = S.el("select", { "aria-label": "Driver" }, ...groups.map(([g, list]) => S.el("optgroup", { label: g }, ...list.map(([k, v]) => S.el("option", { value: k, text: v.label })))));
    drvSel.value = state.driver;
    drvSel.addEventListener("change", () => {
      state.driver = drvSel.value;
      state.lag = null;
      S.renderLab(panel);
    });
    const mode = S.el(
      "div",
      { class: "seg", role: "group", "aria-label": "Price lens" },
      ...[[true, "Return vs market"], [false, "Raw return"]].map(([v, t]) => S.el("button", {
        "aria-pressed": String(state.excess === v),
        text: t,
        onclick: () => {
          state.excess = v;
          S.renderLab(panel);
        }
      }))
    );
    const page = S.el(
      "div",
      { class: "page wide lab" },
      S.el("h2", { text: "Macro lab" }),
      S.el("p", { class: "lead", text: "Test one stock against one macro driver, month by month: does its share price move with it, do analysts change what they expect it to earn, and how many months later? For example Nick Scali against oil (freight costs) or the AUD (it buys in US dollars)." }),
      S.howTo(
        `Two lenses. Price: the stock's monthly total return, by default minus the market's (S&P/ASX 200 Accumulation), so moves that hit every stock drop out. Earnings: the monthly change in consensus 12-month-forward EPS (share price ÷ forward P/E from the PE_History sheet), i.e. how analysts revised their forecast. A change beyond ±${CAP}% in a month is treated as ±${CAP}% so one-offs don't dominate.`,
        "The driver's change is a % change for prices and FX, and a change in percentage points for yields and rates. The lag is how many months the driver leads: lag 3 compares the stock's change this month with the driver's change three months earlier.",
        "Each bar is a correlation (−1 to +1). The grey band is what chance alone usually gives (±1.96/√months); bars beyond it are drawn in colour. Click a bar to look at that lag in the charts below.",
        "Treat it as evidence, not proof. There are about 60 months, so a few big months matter a lot. Testing 13 lags means one may cross the band by chance: it's more convincing when neighbouring lags agree and the earnings lens tells the same story as the price lens. Forecast EPS rolls forward each month, so it drifts up a little by itself; a steady drift doesn't change a correlation or a slope."
      ),
      S.el(
        "div",
        { class: "card" },
        S.el(
          "div",
          { class: "controls" },
          S.el("label", { class: "slider" }, "Stock", stockSel),
          S.el("label", { class: "slider" }, "Driver", drvSel),
          S.el("label", { class: "slider" }, "Price lens", mode),
          S.el("button", { class: "btn", text: "Open the stock page", onclick: () => S.openStockPage(state.ric) })
        ),
        S.el("p", { class: "note", style: "margin:4px 0 0", text: `${months[1]} to ${months[T - 1]} · ${d.how === "pp" ? "change in percentage points" : "% change"} in ${d.label} · lag ${sel} selected` })
      )
    );
    const summary = S.el(
      "div",
      { class: "card lab-summary" },
      S.el("h3", { text: `${s.ticker} and ${d.label}` }),
      S.el("p", { text: pEarn ? verdict("Earnings (analysts' EPS revisions)", pEarn, sel, d) : "Earnings: no forward P/E history for this stock, so no EPS revisions." }),
      S.el("p", { text: pPrice ? verdict(state.excess ? "Price (return vs market)" : "Price (raw return)", pPrice, sel, d) : "Price: no monthly prices for this stock." })
    );
    const rowA = S.el("div", { class: "grid-2" }, S.el("div", { class: "card chart-card" }), S.el("div", { class: "card chart-card" }));
    const rowB = S.el("div", { class: "grid-2" }, S.el("div", { class: "card chart-card" }), S.el("div", { class: "card chart-card" }));
    const rolling = S.el("div", { class: "card chart-card" });
    const peers = S.el("div", { class: "card" });
    page.append(summary, rowA, rowB, rolling, peers);
    panel.replaceChildren(page);
    const [lagE, lagP] = rowA.children, [scE, scP] = rowB.children;
    lagChart(lagE, "Earnings: analysts' EPS revisions", pEarn, sel, panel, "No forward P/E history for this stock (or fewer than 24 months).");
    lagChart(lagP, state.excess ? "Price: return vs market" : "Price: raw return", pPrice, sel, panel, "No monthly prices for this stock.");
    scatter(scE, "Earnings at the selected lag", pEarn?.[sel], d, "EPS revision");
    scatter(scP, "Price at the selected lag", pPrice?.[sel], d, state.excess ? "Return vs market" : "Return");
    rollingChart(rolling, earn, price, x, sel, d);
    peerTable(peers, s, x, sel, d);
  };
  function lagChart(box, title, prof, sel, panel, missing) {
    const k = K();
    if (!prof || !prof.some((p) => isNum(p.r))) return k.empty(box, title, missing);
    const b = best(prof);
    const wrap = k.shell(box, title, `Correlation with the driver, by lag in months (how far the driver leads)${b ? ` · strongest at lag ${b.lag} (${f2(b.r)})` : ""}. Click a bar to select a lag.`);
    const f = k.frame(wrap, 210, { l: 38, r: 12, t: 10, b: 28 });
    const band = d3.max(prof, (p) => p.band || 0);
    const top = Math.min(1, Math.max(0.4, band * 1.3, d3.max(prof, (p) => Math.abs(p.r || 0)) * 1.15));
    const y = d3.scaleLinear([-top, top], [f.H - f.M.b, f.M.t]);
    const x = d3.scaleBand(prof.map((p) => p.lag), [f.M.l, f.W - f.M.r]).padding(0.25);
    k.yAxis(f, y, (d) => d.toFixed(1).replace("-", "−"), 4);
    f.svg.append("rect").attr("x", f.M.l).attr("width", f.W - f.M.l - f.M.r).attr("y", y(band)).attr("height", y(-band) - y(band)).attr("fill", "rgba(255,255,255,0.06)");
    f.svg.append("line").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", k.C.axis);
    f.svg.append("g").selectAll("text").data(prof).join("text").attr("x", (p) => x(p.lag) + x.bandwidth() / 2).attr("y", f.H - 8).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", (p) => p.lag === sel ? k.C.ink : k.C.muted).text((p) => p.lag);
    f.svg.append("g").selectAll("rect").data(prof.filter((p) => isNum(p.r))).join("rect").attr("x", (p) => x(p.lag)).attr("width", x.bandwidth()).attr("y", (p) => y(Math.max(0, p.r))).attr("height", (p) => Math.max(1, Math.abs(y(p.r) - y(0)))).attr("rx", 2).attr("fill", (p) => Math.abs(p.r) > p.band ? k.C.accent : "#5a5955").attr("stroke", (p) => p.lag === sel ? k.C.ink : "none").attr("stroke-width", 1.5).style("cursor", "pointer").on("pointermove", (e, p) => S.tip.show(
      e,
      `Lag ${p.lag}: ${lagWord(p.lag)}`,
      null,
      [["Correlation", f2(p.r)], ["Months", p.n], ["Chance band", "±" + f2(p.band)], ["p (approx.)", isNum(p.p) ? p.p.toFixed(3) : "–"]]
    )).on("pointerleave", () => S.tip.hide()).on("click", (e, p) => {
      S.tip.hide();
      state.lag = p.lag;
      S.renderLab(panel);
    });
  }
  function scatter(box, title, st, d, yName) {
    const k = K();
    if (!st || !isNum(st.r)) return k.empty(box, title, "Not enough months at this lag.");
    const wrap = k.shell(box, title, `${st.n} months · correlation ${f2(st.r)} · driver rose: average ${sgn(st.up)}% · driver fell: average ${sgn(st.down)}%`);
    const f = k.frame(wrap, 230, { l: 44, r: 14, t: 10, b: 30 });
    const ext = (v) => {
      const m = d3.max(v, (a) => Math.abs(a)) || 1;
      return [-m * 1.08, m * 1.08];
    };
    const x = d3.scaleLinear(ext(st.xs), [f.M.l, f.W - f.M.r]), y = d3.scaleLinear(ext(st.ys), [f.H - f.M.b, f.M.t]);
    k.yAxis(f, y, (v) => sgn(v, 0) + "%", 4);
    f.svg.append("g").selectAll("text").data(x.ticks(5)).join("text").attr("x", x).attr("y", f.H - 8).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", k.C.muted).text((v) => sgn(v, 0) + unit(d.how));
    f.svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", f.M.t).attr("y2", f.H - f.M.b).attr("stroke", k.C.axis);
    f.svg.append("line").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", k.C.axis);
    const mx = d3.mean(st.xs), my = d3.mean(st.ys), [x0, x1] = x.domain();
    f.svg.append("line").attr("x1", x(x0)).attr("x2", x(x1)).attr("y1", y(my + st.slope * (x0 - mx))).attr("y2", y(my + st.slope * (x1 - mx))).attr("stroke", k.C.ink2).attr("stroke-dasharray", "4 4").attr("stroke-width", 1.5);
    f.svg.append("g").selectAll("circle").data(st.xs.map((v, i) => ({ v, y: st.ys[i], t: st.idx[i] }))).join("circle").attr("cx", (p) => x(p.v)).attr("cy", (p) => y(p.y)).attr("r", 4).attr("fill", k.C.accent).attr("fill-opacity", 0.75).attr("stroke", k.C.surface).attr("stroke-width", 1).on("pointermove", (e, p) => S.tip.show(e, months[p.t], null, [[`${d.label} (${months[p.t - st.lag] || ""})`, sgn(p.v) + unit(d.how)], [yName, sgn(p.y) + "%"]])).on("pointerleave", () => S.tip.hide());
    f.svg.append("text").attr("x", f.W - f.M.r).attr("y", f.M.t + 10).attr("text-anchor", "end").attr("font-size", 10.5).attr("fill", k.C.muted).text(`→ ${d.label} change`);
  }
  function rollingChart(box, earn, price, x, sel, d) {
    const k = K();
    const roll = (y2) => months.map((m, t) => t + 1 >= ROLL ? stats(y2, x, sel, t + 1 - ROLL, t + 1).r ?? null : null);
    const series = [
      earn ? { name: "Earnings (EPS revisions)", v: roll(earn), color: k.C.accent } : null,
      price ? { name: "Price", v: roll(price), color: k.C.context } : null
    ].filter(Boolean);
    if (!series.some((s) => s.v.some(isNum))) return k.empty(box, `Rolling ${ROLL}-month correlation`, "Not enough months yet.");
    const wrap = k.shell(box, `Rolling ${ROLL}-month correlation at lag ${sel}`, "Is the link steady, or does it come from one period? Each point uses the 24 months up to it.");
    wrap.append(S.el("div", { class: "c-legend" }, ...series.map((s) => S.el("span", { class: "key" }, S.el("i", { style: `background:${s.color}` }), s.name))));
    const f = k.frame(wrap, 200, { l: 38, r: 16, t: 10, b: 22 });
    const dates = months.map((m) => k.parseMonth(m));
    const xs = d3.scaleTime(d3.extent(dates), [f.M.l, f.W - f.M.r]), y = d3.scaleLinear([-1, 1], [f.H - f.M.b, f.M.t]);
    k.yAxis(f, y, (v) => v.toFixed(1).replace("-", "−"), 4);
    k.xTimeAxis(f, xs, 6);
    series.forEach((s) => f.svg.append("path").attr("d", d3.line().defined((v, i) => isNum(v)).x((v, i) => xs(dates[i])).y((v) => y(v))(s.v)).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", 2));
    k.crosshair(
      f,
      xs,
      dates,
      (i) => k.fmtMonth(dates[i]),
      (i) => series.map((s) => [s.name, f2(s.v[i])]),
      (i) => series.map((s) => ({ y: isNum(s.v[i]) ? y(s.v[i]) : null, color: s.color }))
    );
  }
  function peerTable(box, s, x, sel, d) {
    const rows = S.data.universe.filter((u) => u.group && u.group === s.group).map((u) => {
      const l = lenses(u, state.excess);
      return { u, e: l.earn ? stats(l.earn, x, sel) : { r: null }, p: l.price ? stats(l.price, x, sel) : { r: null } };
    }).filter((r) => isNum(r.e.r) || isNum(r.p.r)).sort((a, b) => (b.e.r ?? -2) - (a.e.r ?? -2));
    const all = S.data.universe.map((u) => {
      const l = lenses(u, state.excess);
      return l.earn ? stats(l.earn, x, sel).r : null;
    }).filter(isNum);
    const me = rows.find((r) => r.u.ric === s.ric)?.e.r;
    const below = isNum(me) ? all.filter((v) => v < me).length / all.length : null;
    const cell = (st) => S.el("td", { class: isNum(st.r) && Math.abs(st.r) > st.band ? "lab-sig" : "", text: f2(st.r) });
    box.replaceChildren(
      S.el("h3", { text: `Peers: ${s.group}` }),
      S.el("p", { class: "sub", text: `The same driver and lag (${sel}) for every stock in the industry group, by EPS-revision correlation.` + (isNum(below) ? ` Across the ASX 300, ${s.ticker}'s EPS-revision correlation is above ${Math.round(below * 100)}% of stocks.` : "") }),
      S.el("div", { style: "overflow-x:auto" }, S.el(
        "table",
        { class: "plain" },
        S.el("thead", {}, S.el("tr", {}, ...["Stock", "Earnings correlation", "Price correlation", "Months"].map((h, i) => S.el("th", { class: i ? "" : "l", text: h })))),
        S.el("tbody", {}, ...rows.map((r) => S.el(
          "tr",
          { class: r.u.ric === s.ric ? "lab-me" : "", onclick: () => {
            state.ric = r.u.ric;
            state.lag = null;
            S.show("screener", "lab");
          } },
          S.el("td", { class: "l" }, S.el("b", { text: r.u.ticker }), " ", S.el("span", { class: "note", text: r.u.name }), S.isHeld(r.u.ric) ? S.el("span", { class: "held-dot", title: "held" }) : null),
          cell(r.e),
          cell(r.p),
          S.el("td", { text: r.e.n || r.p.n || "–" })
        )))
      )),
      S.el("p", { class: "note", text: "Blue = beyond the chance band. Click a stock to test it." })
    );
  }
})();
