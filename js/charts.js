(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const ser = S.data.meta.series || {};
  const CK = S.data.meta.checks || {};
  const C = {
    accent: "#3987e5",
    context: "#898781",
    ink: "#f0efec",
    ink2: "#c3c2b7",
    muted: "#898781",
    grid: "#2c2c2a",
    axis: "#383835",
    surface: "#151615",
    warn: "#fab219",
    good: "#0ca30c"
  };
  const parseMonth = d3.timeParse("%Y-%m"), parseDay = d3.timeParse("%Y-%m-%d");
  const fmtMonth = d3.timeFormat("%b %Y"), fmtDay = d3.timeFormat("%d %b %Y");
  const isNum = S.isNum;
  S.pp = (v, d = 1) => isNum(v) ? (+v.toFixed(d) > 0 ? "+" : "") + v.toFixed(d).replace("-", "−") + " pp" : "–";
  const ordinal = (p) => {
    const n = Math.round(p * 100);
    const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
    return n + s;
  };
  S.ordinal = ordinal;
  function shell(box, title, sub) {
    const wrap = S.el("div", { class: "chart" }, S.el("div", { class: "c-title", text: title }), S.el("div", { class: "c-sub", text: sub || "" }));
    box.replaceChildren(wrap);
    return wrap;
  }
  function empty(box, title, msg) {
    shell(box, title, "").append(S.el("div", { class: "c-empty", text: msg }));
  }
  function frame(wrap, H, M) {
    const W = Math.max(280, wrap.clientWidth || 520);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img");
    wrap.append(svg.node());
    return { svg, W, H, M };
  }
  function yAxis(f, y, fmt, ticks = 4) {
    const g = f.svg.append("g");
    g.selectAll("line").data(y.ticks(ticks)).join("line").attr("class", "gridline").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y).attr("y2", y);
    g.selectAll("text").data(y.ticks(ticks)).join("text").attr("x", f.M.l - 6).attr("y", (d) => y(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", C.muted).text(fmt);
  }
  function xTimeAxis(f, x, ticks = 5, fmt = d3.timeFormat("%Y")) {
    f.svg.append("g").selectAll("text").data(x.ticks(ticks)).join("text").attr("x", x).attr("y", f.H - 6).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", C.muted).text(fmt);
    f.svg.append("line").attr("stroke", C.axis).attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", f.H - f.M.b).attr("y2", f.H - f.M.b);
  }
  function crosshair(f, x, dates, head, rows, dots) {
    const g = f.svg.append("g").attr("pointer-events", "none").style("display", "none");
    const line = g.append("line").attr("stroke", C.ink2).attr("stroke-opacity", 0.5).attr("y1", f.M.t).attr("y2", f.H - f.M.b);
    const marks = g.append("g");
    const bis = d3.bisector((d) => d).center;
    f.svg.append("rect").attr("x", f.M.l).attr("y", f.M.t).attr("width", f.W - f.M.l - f.M.r).attr("height", f.H - f.M.t - f.M.b).attr("fill", "transparent").on("pointermove", (e) => {
      const i = bis(dates, x.invert(d3.pointer(e)[0]));
      g.style("display", null);
      line.attr("x1", x(dates[i])).attr("x2", x(dates[i]));
      marks.selectAll("circle").data(dots(i).filter((d) => isNum(d.y))).join("circle").attr("cx", x(dates[i])).attr("cy", (d) => d.y).attr("r", 4).attr("fill", (d) => d.color).attr("stroke", C.surface).attr("stroke-width", 2);
      S.tip.show(e, head(i), null, rows(i));
    }).on("pointerleave", () => {
      g.style("display", "none");
      S.tip.hide();
    });
  }
  function endLabel(f, xPos, yPos, text, color) {
    f.svg.append("text").attr("x", xPos + 8).attr("y", yPos + 4).attr("font-size", 11.5).attr("fill", color || C.ink2).text(text);
  }
  function valuationBand(box, s) {
    const title = "Forward P/E vs its own history";
    const v = s.ser?.pe, months = (ser.pe_months || []).map(parseMonth);
    if (!v) return empty(box, title, "No forward P/E history yet. It appears once the PE_History sheet is in the input workbook (see the README).");
    const pts = months.map((d, i) => ({ d, v: v[i] })).filter((p) => isNum(p.v) && p.v > 0);
    const vals = pts.map((p) => p.v).sort(d3.ascending);
    const ck = s.ck || {}, med = isNum(ck.pe_med) ? ck.pe_med : d3.median(vals), sd = d3.deviation(vals) || 0;
    const today = isNum(ck.pe) ? ck.pe : pts[pts.length - 1].v;
    const flagged = ck.flags?.val, cheap = ck.cheap?.val;
    const prem = isNum(ck.pe_prem) ? `${ck.pe_prem >= 0 ? "+" : "−"}${Math.abs(ck.pe_prem * 100).toFixed(0)}% vs its median of ${med.toFixed(1)}x` : `median ${med.toFixed(1)}x`;
    const wrap = shell(box, title, `Today ${today.toFixed(1)}x: ${prem} over the last ${Math.round(pts.length / 12)} years, the ${ordinal(ck.pe_pct ?? 0)} percentile of that range. The shaded band is the median ± 1 standard deviation.` + (flagged ? " Amber flag: expensive vs its own record." : cheap ? " Green flag: cheap vs its own record." : ""));
    const f = frame(wrap, 220, { l: 40, r: 92, t: 10, b: 22 });
    const top = Math.min(vals[vals.length - 1], d3.quantile(vals, 0.95) * 1.4, Math.max(med + 2.5 * sd, today) * 1.1);
    const x = d3.scaleTime(d3.extent(pts, (p) => p.d), [f.M.l, f.W - f.M.r]);
    const y = d3.scaleLinear([Math.max(0, d3.quantile(vals, 0.02) * 0.8), Math.max(top, today) * 1.05], [f.H - f.M.b, f.M.t]).nice().clamp(true);
    yAxis(f, y, (d) => d + "x");
    f.svg.append("rect").attr("x", f.M.l).attr("width", f.W - f.M.l - f.M.r).attr("y", y(med + sd)).attr("height", Math.max(0, y(med - sd) - y(med + sd))).attr("fill", "rgba(255,255,255,0.06)");
    f.svg.append("line").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(med)).attr("y2", y(med)).attr("stroke", C.ink2).attr("stroke-dasharray", "4 4").attr("stroke-width", 1.5);
    endLabel(f, f.W - f.M.r, y(med), `median ${med.toFixed(1)}x`, C.ink2);
    endLabel(f, f.W - f.M.r, y(med + sd) + 2, "+1 sd", C.muted);
    endLabel(f, f.W - f.M.r, y(med - sd) + 2, "−1 sd", C.muted);
    xTimeAxis(f, x);
    const line = d3.line().x((p) => x(p.d)).y((p) => y(p.v)).curve(d3.curveMonotoneX);
    f.svg.append("path").attr("d", line(pts)).attr("fill", "none").attr("stroke", C.accent).attr("stroke-width", 2).attr("stroke-linejoin", "round");
    const last = pts[pts.length - 1];
    f.svg.append("circle").attr("cx", x(last.d)).attr("cy", y(today)).attr("r", 5).attr("fill", flagged ? C.warn : cheap ? C.good : C.accent).attr("stroke", C.surface).attr("stroke-width", 2);
    crosshair(
      f,
      x,
      pts.map((p) => p.d),
      (i) => fmtMonth(pts[i].d),
      (i) => [["Forward P/E", pts[i].v.toFixed(1) + "x"], ["Own median", med.toFixed(1) + "x"]],
      (i) => [{ y: y(pts[i].v), color: C.accent }]
    );
  }
  function tsrVsIndex(box, s) {
    const title = `Total return vs ${CK.tsr_index_name || "the index"}`;
    const v = s.ser?.tr, idx = ser.tr_index, dates = (ser.tr_dates || []).map(parseDay);
    if (!v || !idx) return empty(box, title, "No total-return history yet: listed in the last few weeks, or Yahoo has no dividend-adjusted prices for it.");
    const first = v.findIndex(isNum);
    const rows = dates.map((d, i) => ({ d, s: v[i], ix: isNum(idx[i]) && isNum(idx[first]) ? idx[i] / idx[first] * 100 : null })).slice(first);
    const ck = s.ck || {};
    const lastS = rows.filter((r) => isNum(r.s)).pop(), lastI = rows.filter((r) => isNum(r.ix)).pop();
    const yrs = (rows[rows.length - 1].d - rows[0].d) / 3156e7;
    const wrap = shell(box, title, isNum(ck.tsr_pa) ? `${S.pct(ck.tsr_pa, 1, true)} a year over ${CK.tsr_years || 5} years, ${S.pct(ck.tsr_x, 1, true)} a year vs the index (${ordinal(ck.tsr_pct ?? 0)} percentile of the ASX 300).` + (ck.flags?.tsr ? " Amber flag: popular, already rewarded." : ck.cheap?.tsr ? " Green flag: out of favour." : "") : `Listed for ${yrs.toFixed(1)} years, so there is no 5-year return yet. Both lines start at 100 on its first week.`);
    wrap.append(S.el(
      "div",
      { class: "c-legend" },
      S.el("span", { class: "key" }, S.el("i", { style: `background:${C.accent}` }), s.ticker),
      S.el("span", { class: "key" }, S.el("i", { style: `background:${C.context}` }), CK.tsr_index_name || "Index")
    ));
    const f = frame(wrap, 210, { l: 40, r: 100, t: 10, b: 22 });
    const all = rows.flatMap((r) => [r.s, r.ix]).filter(isNum);
    const x = d3.scaleTime(d3.extent(rows, (r) => r.d), [f.M.l, f.W - f.M.r]);
    const y = d3.scaleLinear(d3.extent(all.concat([100])), [f.H - f.M.b, f.M.t]).nice();
    yAxis(f, y, (d) => d);
    f.svg.append("line").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", C.axis).attr("stroke-width", 1.5);
    xTimeAxis(f, x);
    const mk = (key) => d3.line().defined((r) => isNum(r[key])).x((r) => x(r.d)).y((r) => y(r[key]));
    f.svg.append("path").attr("d", mk("ix")(rows)).attr("fill", "none").attr("stroke", C.context).attr("stroke-width", 2);
    f.svg.append("path").attr("d", mk("s")(rows)).attr("fill", "none").attr("stroke", C.accent).attr("stroke-width", 2);
    const lab = [[lastS, "s", `${s.ticker} ${S.pct(lastS.s / 100 - 1, 0, true)}`, C.ink], [lastI, "ix", `Index ${S.pct(lastI.ix / 100 - 1, 0, true)}`, C.ink2]].map(([r, k, t, c]) => ({ y: y(r[k]), t, c }));
    if (Math.abs(lab[0].y - lab[1].y) < 14) {
      const mid = (lab[0].y + lab[1].y) / 2, up = lab[0].y < lab[1].y ? -1 : 1;
      lab[0].y = mid + up * 7;
      lab[1].y = mid - up * 7;
    }
    lab.forEach((l) => endLabel(f, f.W - f.M.r, l.y, l.t, l.c));
    crosshair(
      f,
      x,
      rows.map((r) => r.d),
      (i) => fmtDay(rows[i].d),
      (i) => [[s.ticker, isNum(rows[i].s) ? rows[i].s.toFixed(0) : "–"], ["Index", isNum(rows[i].ix) ? rows[i].ix.toFixed(0) : "–"]],
      (i) => [{ y: isNum(rows[i].s) ? y(rows[i].s) : null, color: C.accent }, { y: isNum(rows[i].ix) ? y(rows[i].ix) : null, color: C.context }]
    );
  }
  function barsPanel(wrap, label, years, actual, forecast, unit) {
    const vals = actual.map((v, i) => ({ k: years[i], v, fc: false })).concat((forecast || []).map((v, i) => ({ k: `FY${i + 1}e`, v, fc: true })));
    const hist = actual.filter(isNum);
    if (hist.length < 2) {
      wrap.append(S.el("div", { class: "c-empty", text: `${label}: not enough history yet.` }));
      return;
    }
    const med = d3.median(hist);
    wrap.append(S.el("div", { class: "c-panel", text: `${label} (10-year median ${med.toFixed(1)}${unit})` }));
    const f = frame(wrap, 130, { l: 40, r: 92, t: 8, b: 20 });
    const x = d3.scaleBand(vals.map((d) => d.k), [f.M.l, f.W - f.M.r]).padding(0.28);
    const ext = d3.extent(vals.map((d) => d.v).filter(isNum).concat([0]));
    const y = d3.scaleLinear(ext, [f.H - f.M.b, f.M.t]).nice();
    yAxis(f, y, (d) => d + unit, 3);
    f.svg.append("line").attr("stroke", C.axis).attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(0)).attr("y2", y(0));
    const r = 1.5;
    f.svg.append("g").selectAll("path").data(vals.filter((d) => isNum(d.v))).join("path").attr("d", (d) => {
      const x0 = x(d.k), w = x.bandwidth(), y0 = y(0), y1 = y(d.v), up = d.v >= 0, rr = Math.min(r, Math.abs(y1 - y0));
      return up ? `M${x0},${y0}V${y1 + rr}Q${x0},${y1} ${x0 + rr},${y1}H${x0 + w - rr}Q${x0 + w},${y1} ${x0 + w},${y1 + rr}V${y0}Z` : `M${x0},${y0}V${y1 - rr}Q${x0},${y1} ${x0 + rr},${y1}H${x0 + w - rr}Q${x0 + w},${y1} ${x0 + w},${y1 - rr}V${y0}Z`;
    }).attr("fill", (d) => d.fc ? "none" : C.accent).attr("stroke", (d) => d.fc ? C.accent : "none").attr("stroke-width", 1.5).attr("class", "clickable").on("pointerenter", (e, d) => S.tip.show(e, d.k + (d.fc ? " (consensus forecast)" : ""), label, [[label, d.v.toFixed(1) + unit], ["vs 10-year median", S.pp(d.v - med)]])).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide);
    f.svg.append("line").attr("x1", f.M.l).attr("x2", f.W - f.M.r).attr("y1", y(med)).attr("y2", y(med)).attr("stroke", C.ink2).attr("stroke-dasharray", "4 4").attr("stroke-width", 1.5).attr("pointer-events", "none");
    endLabel(f, f.W - f.M.r, y(med), `median ${med.toFixed(1)}${unit}`, C.ink2);
    f.svg.append("g").selectAll("text").data(vals).join("text").attr("x", (d) => x(d.k) + x.bandwidth() / 2).attr("y", f.H - 5).attr("text-anchor", "middle").attr("font-size", 10.5).attr("fill", C.muted).text((d) => d.k);
  }
  function midCycle(box, s) {
    const title = "Earnings vs mid-cycle";
    const mc = s.ser?.mc, ck = s.ck || {};
    if (!mc) return empty(box, title, "No margin or ROE history for this stock.");
    const parts = [isNum(ck.mc_m) ? `EBIT margin ${S.pp(ck.mc_m)}` : null, isNum(ck.mc_r) ? `ROE ${S.pp(ck.mc_r)}` : null].filter(Boolean);
    const wrap = shell(box, title, (isNum(ck.mc) ? `${parts.join(" and ")} vs ${parts.length > 1 ? "their" : "its"} own 10-year median. Mid-cycle score ${S.fmt(ck.mc)}: the ${ordinal(ck.mc_pct ?? 0)} percentile of the ASX 300.` : "Not enough history to compare with the 10-year median yet.") + (ck.flags?.mc ? " Amber flag: earnings well above normal." : ck.cheap?.mc ? " Green flag: earnings well below normal." : ""));
    const years = ser.mc_years || [];
    if (s.bank) wrap.append(S.el("div", { class: "c-empty", text: "EBIT margin: not used for banks (ROE only)." }));
    else barsPanel(wrap, "EBIT margin", years, mc.margin, mc.margin_fc, "%");
    barsPanel(wrap, "ROE", years, mc.roe, null, "%");
    if (!s.bank && !(mc.margin || []).slice(0, -1).some(isNum))
      wrap.append(S.el("div", { class: "note", text: "Margin history before FY0 appears once the Screen_Data sheet is in the input workbook." }));
  }
  function shortInterest(box, s) {
    const title = "Short interest";
    const v = s.ser?.si, dates = (ser.si_dates || []).map(parseDay), med = ser.si_median || [];
    if (!v) return empty(box, title, "No ASIC short-interest data for this stock.");
    const rows = dates.map((d, i) => ({ d, v: v[i], m: med[i] }));
    const ck = s.ck || {};
    const wrap = shell(box, title, `${isNum(ck.si) ? ck.si.toFixed(1) : "–"}% of shares sold short (ASIC, to ${CK.short_to || "–"}), ${isNum(ck.si13) ? S.pp(ck.si13) + " over 13 weeks; " : ""}${ordinal(ck.si_pct ?? 0)} percentile of the ASX 300.` + (ck.flags?.short ? " Amber flag: high or rising." : ""));
    wrap.append(S.el(
      "div",
      { class: "c-legend" },
      S.el("span", { class: "key" }, S.el("i", { style: `background:${C.accent}` }), s.ticker),
      S.el("span", { class: "key" }, S.el("i", { style: `background:${C.context}` }), "Median ASX 300 stock")
    ));
    const f = frame(wrap, 190, { l: 40, r: 92, t: 10, b: 22 });
    const x = d3.scaleTime(d3.extent(rows, (r) => r.d), [f.M.l, f.W - f.M.r]);
    const y = d3.scaleLinear([0, d3.max(rows, (r) => Math.max(r.v ?? 0, r.m ?? 0)) * 1.1 || 1], [f.H - f.M.b, f.M.t]).nice();
    yAxis(f, y, (d) => d + "%");
    xTimeAxis(f, x, 6, d3.timeFormat("%b %y"));
    f.svg.append("path").attr("d", d3.area().defined((r) => isNum(r.v)).x((r) => x(r.d)).y0(y(0)).y1((r) => y(r.v))(rows)).attr("fill", "rgba(57,135,229,0.14)");
    f.svg.append("path").attr("d", d3.line().defined((r) => isNum(r.m)).x((r) => x(r.d)).y((r) => y(r.m))(rows)).attr("fill", "none").attr("stroke", C.context).attr("stroke-width", 2).attr("stroke-dasharray", "4 4");
    f.svg.append("path").attr("d", d3.line().defined((r) => isNum(r.v)).x((r) => x(r.d)).y((r) => y(r.v))(rows)).attr("fill", "none").attr("stroke", C.accent).attr("stroke-width", 2);
    const last = rows.filter((r) => isNum(r.v)).pop(), lastM = rows.filter((r) => isNum(r.m)).pop();
    const ly = [y(last.v), y(lastM.m)];
    if (Math.abs(ly[0] - ly[1]) < 14) {
      const mid = (ly[0] + ly[1]) / 2, up = ly[0] < ly[1] ? -1 : 1;
      ly[0] = mid + up * 7;
      ly[1] = mid - up * 7;
    }
    endLabel(f, f.W - f.M.r, ly[0], `${s.ticker} ${last.v.toFixed(1)}%`, C.ink);
    endLabel(f, f.W - f.M.r, ly[1], `median ${lastM.m.toFixed(1)}%`, C.ink2);
    crosshair(
      f,
      x,
      rows.map((r) => r.d),
      (i) => fmtDay(rows[i].d),
      (i) => [[s.ticker, isNum(rows[i].v) ? rows[i].v.toFixed(2) + "%" : "–"], ["Median ASX 300 stock", isNum(rows[i].m) ? rows[i].m.toFixed(2) + "%" : "–"]],
      (i) => [{ y: isNum(rows[i].v) ? y(rows[i].v) : null, color: C.accent }, { y: isNum(rows[i].m) ? y(rows[i].m) : null, color: C.context }]
    );
  }
  S.CHECKS = [
    { key: "val", label: "Valuation vs history", flag: "Expensive vs its own record", cheap: "Cheap vs its own record" },
    { key: "tsr", label: "5-year TSR", flag: "Popular: already rewarded", cheap: "Out of favour" },
    { key: "growth", label: "Growth gap", flag: "Price needs more than consensus", cheap: "Price needs less than consensus" },
    { key: "mc", label: "Earnings vs mid-cycle", flag: "Earnings well above normal", cheap: "Earnings well below normal" },
    { key: "short", label: "Short interest", flag: "High or rising" }
  ];
  S.checkText = function(s, key) {
    const c = s.ck || {};
    switch (key) {
      case "val":
        return isNum(c.pe_pct) ? [c.pe.toFixed(1) + "x", `${isNum(c.pe_prem) ? (c.pe_prem >= 0 ? "+" : "−") + Math.abs(c.pe_prem * 100).toFixed(0) + "%" : "–"} vs its ${CK.pe_years || 5}-year median (${c.pe_med.toFixed(1)}x); ${ordinal(c.pe_pct)} percentile`] : ["–", "no P/E history yet"];
      case "tsr":
        return isNum(c.tsr_pa) ? [S.pct(c.tsr_pa, 1, true) + " a year", `${S.pct(c.tsr_x, 1, true)} a year vs index`] : ["–", "listed under 5 years"];
      case "growth":
        return isNum(c.g_gap) ? [S.pp(c.g_gap * 100), `needs ${S.pct(c.g_imp, 1)}, consensus ${S.pct(c.g_con, 1)}`] : ["–", "loss-maker or no forecast"];
      case "mc":
        return isNum(c.mc) ? [S.fmt(c.mc), [isNum(c.mc_m) ? `margin ${S.pp(c.mc_m)}` : null, isNum(c.mc_r) ? `ROE ${S.pp(c.mc_r)}` : null].filter(Boolean).join(", ") + " vs 10y median"] : ["–", "not enough history"];
      case "short":
        return isNum(c.si) ? [c.si.toFixed(1) + "%", isNum(c.si13) ? `${S.pp(c.si13)} over 13 weeks` : "under 13 weeks of data"] : ["–", "no ASIC data"];
    }
    return ["–", ""];
  };
  S.checkTiles = function(s, small) {
    return S.el("div", { class: "checks" + (small ? " small" : "") }, ...S.CHECKS.map((k) => {
      const [v, sub] = S.checkText(s, k.key), on = !!s.ck?.flags?.[k.key], cheap = !on && !!s.ck?.cheap?.[k.key];
      return S.el(
        "div",
        { class: "check" + (on ? " flagged" : cheap ? " cheap" : "") },
        S.el("div", { class: "label", text: k.label }),
        S.el("div", { class: "value", text: v }),
        S.el("div", { class: "delta", text: sub }),
        on ? S.el("div", { class: "flagline", text: "⚑ " + k.flag }) : cheap ? S.el("div", { class: "flagline", text: "⚑ " + k.cheap }) : null
      );
    }));
  };
  S.charts = { valuationBand, tsrVsIndex, midCycle, shortInterest };
  S.chartKit = { C, shell, empty, frame, yAxis, xTimeAxis, crosshair, endLabel, parseMonth, fmtMonth };
})();
