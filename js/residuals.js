(function() {
  const S = window.SMIF, R = window.SMIF_RESID, E = window.SMIF_EVENTS;
  if (!S || !S.data) return;
  const LIMIT = 3;
  const C = { bar: "#77766f", flag: "#fab219", event: "#3987e5", ink: "#f0efec", ink2: "#c3c2b7", muted: "#898781", surface: "#151615" };
  const PORT = "__portfolio", EXPECTED = "__expected";
  let model = "style", who = PORT, xBy = EXPECTED;
  const all = () => S.data.meta.residuals || null;
  const names = () => S.data.settings[model + "_factors"];
  const factorName = (f) => (S.data.settings[model + "_names"][f] || f).replace(/^Market beta$/, "Market");
  const seriesOf = (s) => R.stock(s?.[model], all()?.[model], names());
  const date = (d, opts = { day: "numeric", month: "short", year: "numeric" }) => (/* @__PURE__ */ new Date(d + "T00:00:00Z")).toLocaleDateString("en-AU", { timeZone: "UTC", ...opts });
  const shortDate = (d) => date(d, { day: "numeric", month: "short", year: "2-digit" });
  const utc = (d) => /* @__PURE__ */ new Date(d + "T00:00:00Z");
  const pc = (v, d = 1) => S.pct(v, d, true);
  const factorMove = (f, v) => f === "AU10Y" ? `${S.fmt(v * 100, 0)} bp` : pc(v);
  const ticker = (ric) => S.byRic.get(ric)?.ticker || ric.split(".")[0];
  const eventDay = (e) => e.alt ? `${date(e.date, { day: "numeric", month: "short" })} or ${date(e.alt)}` : date(e.date);
  const eventText = (e) => `${e.title}, ${eventDay(e)}${e.expected ? " (our estimate)" : ""}`;
  function portfolio() {
    const M = all()[model], rows = [], missing = [];
    for (const [ric, w] of S.weights()) {
      const s = seriesOf(S.byRic.get(ric));
      if (s) rows.push({ ric, w, ...s });
      else missing.push(ric);
    }
    const y = R.portfolioReturns(rows, M.weeks.length);
    const fit = rows.length ? R.ols(y, names().map((f) => M.factors[f])) : null;
    if (!fit) return null;
    const part = rows.filter((r) => r.n < fit.n).map((r) => r.ric);
    const parts = (i) => {
      const on = rows.filter((r) => S.isNum(r.resid[i])), w = d3.sum(on, (r) => r.w);
      return on.map((r) => ({ ric: r.ric, v: r.w * r.resid[i] / w })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    };
    return { ...fit, y, parts, missing, part };
  }
  function selection() {
    const M = all()[model], s = who === PORT ? null : S.byRic.get(who);
    const d = s ? seriesOf(s) : portfolio();
    if (!d) return null;
    const mine = s ? /* @__PURE__ */ new Set([s.ric]) : new Set(S.weights().keys());
    const events = M.weeks.map(() => []);
    for (const e of R.pastEvents(S.data.calendar?.past, E ? E.merge(S.data.calendar) : [], E ? E.sydneyToday() : "9999")) {
      const i = mine.has(e.ric) ? R.weekOf(e.date, M.weeks) : -1;
      if (i >= 0) events[i].push(e);
    }
    return { ...d, s, weeks: M.weeks, events, label: s ? s.ticker : "Portfolio", flagged: new Set(R.beyond(d.resid, d.sd, LIMIT)) };
  }
  function weekTip(ev, d, i) {
    const rows = [
      [model === "style" ? "Return over the risk-free rate" : "Return", pc(d.y[i])],
      ["The model expects", pc(d.fitted[i])],
      ["Residual", pc(d.resid[i])],
      ["Standard deviations", S.fmt(d.resid[i] / d.sd, 1)]
    ];
    if (d.s) d.events[i].forEach((e) => rows.push([E?.KINDS[e.kind] || "Event", eventText(e)]));
    else {
      d.parts(i).slice(0, 3).forEach((p, k) => rows.push([k ? "" : "Biggest parts", `${ticker(p.ric)} ${pc(p.v, 2)}`]));
      const rep = [...new Set(d.events[i].filter((e) => e.kind === "result").map((e) => ticker(e.ric)))];
      if (rep.length) rows.push(["Reported results", rep.join(", ")]);
    }
    S.tip.show(ev, d.label, `Week ending ${date(d.weeks[i])}`, rows);
  }
  function yAxis(svg, y, d, W, M) {
    const t = y.ticks(6), dp = t.length > 1 && t[1] - t[0] < 0.01 ? 1 : 0;
    svg.append("g").selectAll("line").data(t).join("line").attr("class", "gridline").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
    svg.append("g").selectAll("text").data(t).join("text").attr("class", "tick").attr("x", M.l - 8).attr("y", (v) => y(v) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", C.muted).text((v) => S.pct(v, dp, true));
    svg.append("line").attr("class", "zero-line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(0)).attr("y2", y(0));
    for (const k of [LIMIT, -LIMIT]) {
      svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(k * d.sd)).attr("y2", y(k * d.sd)).attr("stroke", C.ink2).attr("stroke-opacity", 0.6).attr("stroke-dasharray", "4 4");
      svg.append("text").attr("x", W - M.r + 6).attr("y", y(k * d.sd) + 4).attr("font-size", 11).attr("fill", C.muted).text(`${k > 0 ? "+" : "−"}${LIMIT} sd`);
    }
  }
  function yScale(d, range) {
    const v = d.resid.filter(S.isNum), lo = Math.min(-3.3 * d.sd, d3.min(v)), hi = Math.max(3.3 * d.sd, d3.max(v));
    const pad = (hi - lo) * 0.07;
    return d3.scaleLinear([lo - pad, hi + pad], range);
  }
  function drawBars(box, d) {
    const W = Math.max(480, box.clientWidth), H = 330, M = { l: 52, r: 46, t: 10, b: 56 }, PB = H - M.b;
    const days = d.weeks.map(utc), n = days.length;
    const bw = Math.max(1.5, Math.min(10, (W - M.l - M.r) / n - 2));
    const x = d3.scaleUtc([days[0], days[n - 1]], [M.l + bw, W - M.r - bw]), y = yScale(d, [PB, M.t]);
    const weeks = d3.range(n).filter((i) => S.isNum(d.resid[i]));
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `${d.label}: weekly residuals. ${d.flagged.size} of ${d.n} weeks are beyond ${LIMIT} standard deviations.`);
    yAxis(svg, y, d, W, M);
    svg.append("g").selectAll("text").data(x.ticks(W < 700 ? 4 : 8)).join("text").attr("class", "tick").attr("x", x).attr("y", H - 8).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", C.muted).text(d3.utcFormat("%b %y"));
    const hover = svg.append("rect").attr("y", M.t).attr("height", PB - M.t).attr("width", bw + 4).attr("fill", C.ink).attr("opacity", 0);
    svg.append("g").selectAll("rect").data(weeks).join("rect").attr("x", (i) => x(days[i]) - bw / 2).attr("width", bw).attr("rx", Math.min(1.5, bw / 3)).attr("y", (i) => Math.min(y(0), y(d.resid[i]))).attr("height", (i) => Math.max(0.5, Math.abs(y(d.resid[i]) - y(0)))).attr("fill", (i) => d.flagged.has(i) ? C.flag : C.bar);
    const placed = [];
    [...d.flagged].sort((a, b) => Math.abs(d.resid[b]) - Math.abs(d.resid[a])).forEach((i) => {
      const up = d.resid[i] > 0, px = Math.max(M.l + 26, Math.min(W - M.r - 26, x(days[i]))), py = y(d.resid[i]) + (up ? -5 : 13);
      if (placed.some(([qx, qy]) => Math.abs(qx - px) < 58 && Math.abs(qy - py) < 14)) return;
      placed.push([px, py]);
      svg.append("text").attr("class", "dist-label").attr("x", px).attr("y", py).attr("text-anchor", "middle").text(shortDate(d.weeks[i]));
    });
    const strip = PB + 18;
    if (d.s) {
      svg.append("text").attr("class", "axis-title").attr("x", M.l - 8).attr("y", strip + 4).attr("text-anchor", "end").text("Dates");
      svg.append("g").selectAll("path").data(weeks.filter((i) => d.events[i].length)).join("path").attr("d", d3.symbol(d3.symbolDiamond, 62)).attr("transform", (i) => `translate(${x(days[i])},${strip})`).attr("fill", (i) => d.events[i].some((e) => e.kind === "result") ? C.event : C.surface).attr("stroke", C.event).attr("stroke-width", 1.5);
    }
    svg.append("rect").attr("x", M.l).attr("width", W - M.l - M.r).attr("y", M.t).attr("height", strip + 10 - M.t).attr("fill", "transparent").on("pointermove", (e) => {
      const t = x.invert(d3.pointer(e)[0]), i = weeks[d3.minIndex(weeks, (k) => Math.abs(days[k] - t))];
      hover.attr("x", x(days[i]) - bw / 2 - 2).attr("opacity", 0.1);
      weekTip(e, d, i);
    }).on("pointerleave", () => {
      hover.attr("opacity", 0);
      S.tip.hide();
    });
    box.replaceChildren(svg.node());
  }
  function flaggedTable(d) {
    const cell = (tag, text, num) => S.el(tag, { text, class: num ? "num" : "" });
    const known = (i) => d.s ? d.events[i].map(eventText).join("; ") || "No date on file" : d.parts(i).slice(0, 3).map((p) => `${ticker(p.ric)} ${pc(p.v, 2)}`).join(", ");
    const rows = [...d.flagged].sort((a, b) => b - a);
    if (!rows.length) return S.el("p", { class: "note", text: `No week is beyond ±${LIMIT} standard deviations.` });
    return S.el("div", { style: "overflow-x:auto" }, S.el(
      "table",
      { class: "resid-table" },
      S.el("thead", {}, S.el(
        "tr",
        {},
        cell("th", "Week ending"),
        cell("th", "Residual", true),
        cell("th", "Std devs", true),
        cell("th", d.s ? "Results, updates and meetings that week" : "Biggest parts (weight × the holding’s residual)")
      )),
      S.el("tbody", {}, ...rows.map((i) => S.el(
        "tr",
        {},
        cell("td", date(d.weeks[i])),
        cell("td", pc(d.resid[i]), true),
        cell("td", S.fmt(d.resid[i] / d.sd, 1), true),
        cell("td", known(i))
      )))
    ));
  }
  function drawDots(box, d) {
    const W = Math.max(480, box.clientWidth), H = 330, M = { l: 52, r: 46, t: 10, b: 44 };
    const f = xBy === EXPECTED ? null : xBy, xs = f ? all()[model].factors[f] : d.fitted;
    const weeks = d3.range(d.weeks.length).filter((i) => S.isNum(d.resid[i]));
    const [lo, hi] = d3.extent(weeks, (i) => xs[i]), pad = (hi - lo) * 0.04 || 0.01;
    const x = d3.scaleLinear([lo - pad, hi + pad], [M.l, W - M.r]), y = yScale(d, [H - M.b, M.t]);
    const t = x.ticks(8), dp = t.length > 1 && t[1] - t[0] < 0.01 ? 1 : 0;
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `${d.label}: ${d.n} weekly residuals against ${f ? factorName(f) : "the return the model expects"}`);
    yAxis(svg, y, d, W, M);
    svg.append("g").selectAll("text").data(t).join("text").attr("class", "tick").attr("x", x).attr("y", H - M.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", C.muted).text((v) => f === "AU10Y" ? factorMove(f, v) : S.pct(v, dp, true));
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 6).attr("text-anchor", "end").text(f ? `${factorName(f)}: ${f === "AU10Y" ? "weekly change" : "weekly return"} →` : "Weekly return the model expects →");
    svg.append("g").selectAll("circle").data(weeks).join("circle").attr("cx", (i) => x(xs[i])).attr("cy", (i) => y(d.resid[i])).attr("r", 4).attr("fill", (i) => d.flagged.has(i) ? C.flag : C.bar).attr("fill-opacity", (i) => d.flagged.has(i) ? 1 : 0.8).attr("stroke", C.surface).attr("stroke-width", 1);
    const near = d3.Delaunay.from(weeks, (i) => x(xs[i]), (i) => y(d.resid[i]));
    const ring = svg.append("circle").attr("r", 7).attr("fill", "none").attr("stroke", C.ink).attr("stroke-width", 1.5).attr("opacity", 0);
    svg.append("rect").attr("x", M.l).attr("width", W - M.l - M.r).attr("y", M.t).attr("height", H - M.t - M.b).attr("fill", "transparent").on("pointermove", (e) => {
      const [px, py] = d3.pointer(e), i = weeks[near.find(px, py)], cx = x(xs[i]), cy = y(d.resid[i]);
      if (Math.hypot(cx - px, cy - py) > 40) {
        ring.attr("opacity", 0);
        S.tip.hide();
        return;
      }
      ring.attr("cx", cx).attr("cy", cy).attr("opacity", 1);
      weekTip(e, d, i);
    }).on("pointerleave", () => {
      ring.attr("opacity", 0);
      S.tip.hide();
    });
    box.replaceChildren(svg.node());
  }
  function draw(card) {
    const title = S.el("h3", { text: "What the factors don’t explain: residuals" });
    const M = all();
    if (!M) {
      card.replaceChildren(title, S.el("p", { class: "note", text: "The residuals arrive with the next data update." }));
      return;
    }
    if (xBy !== EXPECTED && !names().includes(xBy)) xBy = EXPECTED;
    const held = S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric)).filter((s) => s[model]?.resid);
    const other = who !== PORT && !S.isHeld(who) ? S.byRic.get(who) : null;
    const select = (label, opts, cur, pick) => S.el(
      "label",
      { class: "slider" },
      label,
      S.el(
        "select",
        { "aria-label": label, onchange: (e) => {
          pick(e.target.value);
          draw(card);
        } },
        ...opts.map(([v, t]) => S.el("option", { value: v, text: t, selected: v === cur }))
      )
    );
    const seg = S.el(
      "div",
      { class: "seg", role: "group", "aria-label": "Which model" },
      ...[["style", "Style factors"], ["macro", "Macro factors"]].map(([v, t]) => S.el("button", { "aria-pressed": String(v === model), text: t, onclick: () => {
        if (model !== v) {
          model = v;
          draw(card);
        }
      } }))
    );
    const controls = S.el(
      "div",
      { class: "controls dist-controls" },
      seg,
      select("Show", [
        [PORT, "Portfolio"],
        ...held.map((s) => [s.ric, `${s.ticker} · ${s.name}`]),
        ...other ? [[other.ric, `${other.ticker} · ${other.name} (not held)`]] : []
      ], who, (v) => {
        who = v;
      }),
      S.stockPicker({
        stocks: S.data.universe.filter((s) => s[model]?.resid),
        label: "Any ASX 300 stock",
        placeholder: "Or type any ticker",
        onPick: (s) => {
          who = s.ric;
          draw(card);
        }
      })
    );
    const intro = S.el("p", { class: "sub", text: "A residual is the part of a week’s return that the model doesn’t explain: the actual return minus what the alpha, the betas and that week’s factor returns add up to. A large one usually means news about the company itself, or something the factors miss." });
    const d = selection();
    if (!d) {
      card.replaceChildren(title, intro, controls, S.el("p", { class: "empty", text: who === PORT ? "None of the holdings has enough price history for this model." : `${ticker(who)} doesn’t have enough price history for this model.` }));
      return;
    }
    const last = (k) => M[k].weeks.at(-1);
    const bars = S.el("div", { class: "resid-chart" }), dots = S.el("div", { class: "resid-chart" });
    const sentences = [
      `${d.n} weeks to ${date(last(model))}.`,
      ...model === "style" && last("macro") > last("style") ? [`The style model stops there because AQR’s data arrives late. Macro runs to ${date(last("macro"))}.`] : [],
      ...d.s ? [] : ["This uses today’s weights in every week (cash left out), so it shows how today’s portfolio would have behaved, not what the fund actually returned."],
      ...d.missing?.length ? [`Left out, with too little price history: ${d.missing.map(ticker).join(", ")}.`] : [],
      ...d.part?.length ? [`Not in every week: ${d.part.map(ticker).join(", ")}. In the weeks they’re missing, the other holdings’ weights are scaled up, so the parts shown may not add up exactly.`] : []
    ];
    card.replaceChildren(
      title,
      intro,
      controls,
      S.el(
        "div",
        { class: "beta-hist-head" },
        S.el("b", { text: d.label }),
        d.s ? S.el("span", { class: "nm", text: d.s.name }) : S.el("span", { class: "nm", text: "today’s weights" }),
        S.el("span", { text: `R² ${S.fmt(d.r2, 2, false)}` }),
        S.el("span", { text: `residual sd ${S.pct(d.sd, 1)} a week` }),
        S.el("span", { text: `${d.flagged.size} of ${d.n} weeks beyond ±${LIMIT} sd` }),
        d.s ? S.el("button", { class: "ov-go", text: "Open stock page →", onclick: () => S.openStock(d.s.ric) }) : null
      ),
      S.el("p", { class: "note", text: sentences.join(" ") }),
      S.el("h4", { class: "resid-h", text: "Week by week" }),
      S.el(
        "div",
        { class: "legend resid-legend" },
        S.el("span", { class: "key" }, S.el("i", { class: "sw", style: `background:${C.flag}` }), `Beyond ±${LIMIT} sd (labelled with the week’s last trading day)`),
        ...d.s ? [
          S.el("span", { class: "key" }, S.el("i", { class: "dia full" }), "Result"),
          S.el("span", { class: "key" }, S.el("i", { class: "dia" }), "Update, meeting or other news")
        ] : []
      ),
      bars,
      S.el("p", { class: "note", text: d.s ? (d.events.some((e) => e.length) ? "Only the dates we have on file are marked, so a week without a diamond may still have had news. " : "We have no past dates for this stock in this period, so nothing is marked. ") + "A date in a flagged week may explain the move, but doesn’t prove it." : "Hover over a week for the holdings behind it and any that we know reported. Pick a holding to see its dates." }),
      flaggedTable(d),
      S.el("h4", { class: "resid-h", text: "All the residuals" }),
      S.el(
        "div",
        { class: "controls dist-controls" },
        select("Plot against", [[EXPECTED, "The return the model expects"], ...names().map((f) => [f, factorName(f)])], xBy, (v) => {
          xBy = v;
        })
      ),
      dots,
      S.el("p", { class: "note", text: "If the model fits well, the dots form a shapeless cloud around zero. A curve means the link isn’t a straight line, and a fan shape means the misses get bigger as you move across. A straight line through the dots is always flat, because of how the regression works, so a flat pattern doesn’t show the betas are right." })
    );
    drawBars(bars, d);
    drawDots(dots, d);
  }
  S.residualsCard = function() {
    const card = S.el("div", { class: "card resid-card" });
    card._draw = () => draw(card);
    return card;
  };
})();
