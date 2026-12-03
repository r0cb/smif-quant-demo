(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-overview");
  const isNum = S.isNum;
  const qz = (s) => s.v?.["Quality z"], vz = (s) => s.v?.["Value z"];
  const view = (ric) => S.data.views?.stocks?.[ric] || null;
  const CHART_M = { l: 60, r: 18, t: 16, b: 40 };
  let sharedW = 0;
  const chartSize = (box) => {
    const W = Math.max(300, sharedW || box.clientWidth);
    return [W, Math.round(Math.min(420, Math.max(300, W * 0.72)))];
  };
  const BLUE = "#3987e5", RED = "#e66767";
  const swatch = (symbol, color, hollow) => {
    const svg = d3.create("svg").attr("width", 14).attr("height", 14).attr("aria-hidden", "true");
    svg.append("path").attr("transform", "translate(7,7)").attr("d", d3.symbol(symbol, 70)()).attr("fill", hollow ? "none" : color).attr("stroke", hollow ? color : "none").attr("stroke-width", 1.5);
    return svg.node();
  };
  const fmtDate = (iso) => iso ? (/* @__PURE__ */ new Date(iso + "T00:00")).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "–";
  function render() {
    const held = S.held();
    const page = S.el("div", { class: "page" });
    page.append(
      S.el("h2", { text: "Overview" }),
      S.el("p", { class: "lead", text: "The fund at a glance: how good and how cheap our holdings are compared with the ASX 300, and where the sector teams expect returns. Click anything to go into the detail." }),
      S.el("p", { class: "note ov-asof", text: `${held.length} holdings · ${S.pct(S.cashWeight(), 0)} cash · prices to ${fmtDate(S.data.meta.prices_to)} · data updated ${S.data.meta.built}` + (S.edited ? " · using edited holdings from Inputs" : "") }),
      workflows(),
      // where to go first, above the figures
      tiles(held)
    );
    const coming = S.calendarCard?.();
    if (coming) page.append(coming);
    const card = (title, sub, box, ...foot) => S.el(
      "div",
      { class: "card ov-chart" },
      S.el("h3", { text: title }),
      S.el("p", { class: "sub", text: sub }),
      box,
      S.el("div", { class: "ov-foot" }, ...foot)
    );
    const qarpBox = S.el("div");
    const qarp = card(
      "Quality vs value",
      "Up = better business, right = cheaper. Top right is what we want. Bigger dot = bigger position.",
      qarpBox,
      S.qarpCaution(true),
      goLink("See every ASX 300 stock on the Screener's map", () => S.show("screener", "map"))
    );
    const tgtBox = S.el("div"), tgtNote = S.el("p", { class: "note" });
    const tgt = card(
      "Upside to target vs conviction",
      "Upside to our target vs how sure the team is. Bigger dot = bigger position.",
      tgtBox,
      S.el(
        "div",
        { class: "legend" },
        S.el("span", { class: "key" }, swatch(d3.symbolCircle, BLUE), "Upside"),
        S.el("span", { class: "key" }, swatch(d3.symbolCircle, RED), "Past target"),
        S.el(
          "span",
          { class: "key", title: "No sector team target, so the fund uses the consensus target" },
          swatch(d3.symbolCircle, "#c3c2b7", true),
          "Consensus target"
        )
      ),
      tgtNote,
      goLink("Open Theses & DCF assumptions", () => S.show("theses", "home"))
    );
    const dcfBox = S.el("div");
    const dcf = S.dcfOverviewChart ? card(
      "Ours vs the market",
      "Earnings growth the price needs vs what our target needs. A gap is a view to explain.",
      dcfBox,
      S.dcfOverviewLegend(),
      goLink("Open the DCF assumptions", S.dcfOpenWorst)
    ) : null;
    dcf?.classList.add("ov-wide");
    page.append(S.el("div", { class: "grid-2 ov-charts" }, qarp, tgt), ...dcf ? [dcf] : []);
    panel.replaceChildren(page);
    requestAnimationFrame(() => {
      sharedW = Math.min(qarpBox.clientWidth, tgtBox.clientWidth);
      drawQarp(qarpBox, held);
      drawTargets(tgtBox, tgtNote, held);
      if (dcf) S.dcfOverviewChart(dcfBox, dcfBox.clientWidth);
    });
  }
  const goLink = (text, go) => S.el("button", { class: "ov-go", text: text + " →", onclick: go });
  function tiles(held) {
    const q = S.exposure(S.extQ), w = S.weights();
    const above = d3.sum([...w].filter(([r]) => S.extQ(S.byRic.get(r)) > 0), (p) => p[1]);
    const gap = q.portfolio - q.benchmark;
    const qWord = !isNum(gap) ? "No quality scores yet" : Math.abs(gap) < 0.05 ? "In line with" : gap > 0 ? "Higher than" : "Lower than";
    const up = held.map((s) => ({ s, u: view(s.ric)?.to_target, w: w.get(s.ric) })).filter((d) => isNum(d.u));
    const avgUp = d3.sum(up, (d) => d.u * d.w) / (d3.sum(up, (d) => d.w) || NaN);
    const medUp = d3.median(up, (d) => d.u);
    const stretched = held.filter((s) => (s.ck?.n || 0) > 0).sort((a, b) => b.ck.n - a.ck.n || a.ticker.localeCompare(b.ticker));
    const tile = (label, value, visual, line, title, go) => S.el(
      "button",
      { class: "tile ov-tile", title, onclick: go },
      S.el("div", { class: "label", text: label }),
      S.el("div", { class: "value", text: value }),
      visual ? S.el("div", { class: "ov-mini" }, visual) : null,
      S.el("div", { class: "delta", text: line })
    );
    return S.el(
      "div",
      { class: "tiles ov-tiles" },
      tile(
        "Quality",
        S.fmt(q.portfolio),
        qualityMarker(q.portfolio, q.benchmark),
        `${qWord} the ASX 300 (${S.fmt(q.benchmark)})`,
        "Extended Q: the portfolio's weighted quality score, where 0 is the average for each stock's peers. Blue dot = the portfolio, grey tick = the ASX 300. Opens the Quality tab.",
        () => S.show("quality")
      ),
      tile(
        "Higher quality score",
        S.pct(above, 0),
        fillBar(above),
        "of our money is in stocks with an above-average quality score",
        "Share of the money invested in shares (cash left out) that is in holdings with a quality score (Extended Q) above 0, the average. Some holdings sit very close to 0, so this can move a lot after an update. Opens the Portfolio map.",
        () => S.show("portfolio")
      ),
      tile(
        "Upside to target",
        isNum(avgUp) ? S.consPct(avgUp) : "–",
        up.length ? upsideSplit(up) : null,
        up.length ? `average, by position size · middle holding ${S.consPct(medUp)}` : "no target prices yet",
        `Price upside from last week's average price to the fund's target, for the ${up.length} holdings with a target. The bar splits them into those still below their target (upside left) and those whose price is already above it. A few far-off targets pull the average up, so the middle holding is shown too. Opens the Theses board.`,
        () => S.show("theses")
      ),
      tile(
        "Screener warnings",
        String(stretched.length),
        stretched.length ? S.el("div", { class: "ov-chips" }, ...stretched.map((s) => S.el("span", { class: "ov-chip", text: `⚑ ${s.ticker} · ${flagReasons(s).join(", ")}` }))) : null,
        stretched.length ? "holdings with a warning on at least one check" : "none of the holdings has a warning",
        "Holdings with an amber warning on any of the Screener's five checks: P/E high against the stock's own 5-year past, a big 5-year run-up, a price that expects more growth than analysts forecast, profits unusually high for the company, or heavy short selling. A reason to look, not to sell. Opens the Screener.",
        () => S.show("screener", "table")
      ),
      // the analysts' DCF assumptions against the market: the worst challenges, each opening its DCF drawer (site/js/dcf.js)
      S.dcfTile ? S.dcfTile(held) : null
    );
  }
  const FLAG_REASON = {
    val: "P/E high vs its past",
    tsr: "big run-up",
    growth: "price expects a lot of growth",
    mc: "profits unusually high",
    short: "heavily shorted"
  };
  const flagReasons = (s) => Object.keys(FLAG_REASON).filter((k) => s.ck?.flags?.[k]).map((k) => FLAG_REASON[k]);
  const mini = (h = 16) => d3.create("svg").attr("viewBox", `0 0 200 ${h}`).attr("preserveAspectRatio", "none").attr("width", "100%").attr("height", h).attr("aria-hidden", "true");
  function qualityMarker(port, bench) {
    const m = Math.max(1, Math.abs(port) * 1.2, Math.abs(bench) * 1.2), x = d3.scaleLinear([-m, m], [6, 194]).clamp(true);
    const svg = mini();
    svg.append("line").attr("x1", 6).attr("x2", 194).attr("y1", 8).attr("y2", 8).attr("stroke", "#383835").attr("stroke-width", 2);
    svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 3).attr("y2", 13).attr("stroke", "#5a5955");
    if (isNum(bench)) svg.append("line").attr("x1", x(bench)).attr("x2", x(bench)).attr("y1", 1).attr("y2", 15).attr("stroke", "#c3c2b7").attr("stroke-width", 2);
    if (isNum(port)) svg.append("circle").attr("cx", x(port)).attr("cy", 8).attr("r", 5).attr("fill", BLUE).attr("stroke", "#151615").attr("stroke-width", 1.5);
    return svg.node();
  }
  function fillBar(share) {
    const svg = mini(10);
    svg.append("rect").attr("x", 0).attr("y", 2).attr("width", 200).attr("height", 6).attr("rx", 3).attr("fill", "#2c2c2a");
    if (isNum(share)) svg.append("rect").attr("x", 0).attr("y", 2).attr("width", 200 * Math.max(0, Math.min(1, share))).attr("height", 6).attr("rx", 3).attr("fill", BLUE);
    return svg.node();
  }
  function upsideSplit(up) {
    const n = up.length, below = up.filter((d) => d.u >= 0).length, above = n - below;
    return S.el(
      "div",
      { class: "ov-split" },
      S.el(
        "div",
        { class: "ov-split-bar" },
        below ? S.el("span", { style: `flex:${below};background:${BLUE}` }) : null,
        above ? S.el("span", { style: `flex:${above};background:${RED}` }) : null
      ),
      S.el(
        "div",
        { class: "ov-split-key" },
        S.el("span", { text: `${below} with upside` }),
        above ? S.el("span", { text: `${above} already past target` }) : null
      )
    );
  }
  function drawQarp(box, held) {
    const pts = held.filter((s) => isNum(qz(s)) && isNum(vz(s)));
    if (!pts.length) {
      box.replaceChildren(S.el("p", { class: "empty", text: "No quality and value scores yet." }));
      return;
    }
    const heldSet = new Set(held.map((s) => s.ric));
    const [W, H] = chartSize(box), M = CHART_M;
    const xm = Math.max(1, d3.max(pts, (s) => Math.abs(vz(s))) * 1.15);
    const ym = Math.max(1, d3.max(pts, (s) => Math.abs(qz(s))) * 1.15);
    const x = d3.scaleLinear([-xm, xm], [M.l, W - M.r]).clamp(true), y = d3.scaleLinear([-ym, ym], [H - M.b, M.t]).clamp(true);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Scatter of the fund's holdings by value (across) and quality (up), against the ASX 300 average");
    svg.append("rect").attr("x", x(0)).attr("y", M.t).attr("width", x(xm) - x(0)).attr("height", y(0) - M.t).attr("fill", "rgba(57,135,229,0.07)");
    svg.append("line").attr("class", "zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("line").attr("class", "zero-line").attr("y1", y(0)).attr("y2", y(0)).attr("x1", M.l).attr("x2", W - M.r);
    svg.append("text").attr("class", "tick").attr("x", M.l - 8).attr("y", y(0) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text("average");
    svg.append("text").attr("class", "tick").attr("x", x(0)).attr("y", H - M.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text("average");
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 6).attr("text-anchor", "end").text("Cheaper →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${M.t}) rotate(-90)`).attr("text-anchor", "end").text("Better quality →");
    const narrow = W - M.l - M.r < 440;
    [
      [W - M.r - 6, M.t + 12, "end", narrow ? "GOOD, FAIR PRICE" : "GOOD QUALITY, FAIR PRICE"],
      [M.l + 6, M.t + 12, "start", narrow ? "GOOD, PRICEY" : "GOOD QUALITY, PRICEY"],
      [W - M.r - 6, H - M.b - 8, "end", narrow ? "CHEAP, WEAKER" : "CHEAP, WEAKER BUSINESS"],
      [M.l + 6, H - M.b - 8, "start", narrow ? "PRICEY, WEAKER" : "PRICEY, WEAKER BUSINESS"]
    ].forEach(([tx, ty, a, t]) => svg.append("text").attr("class", "quadrant-label").attr("x", tx).attr("y", ty).attr("text-anchor", a).text(t));
    const tip = (e, s) => S.tip.show(e, s.ticker, s.name, [
      ["Quality vs peers", S.fmt(qz(s))],
      ["Cheapness vs sector", S.fmt(vz(s))],
      ["Weight", heldSet.has(s.ric) ? S.pct(S.fundWeight(s.ric), 1) : "not held"],
      ["Sector", s.sector || "–"]
    ], S.STOCK_HINT);
    const hover = (sel) => sel.attr("class", "clickable").on("pointerenter", tip).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide).on("click", (e, s) => S.openStock(s.ric));
    const rw = /* @__PURE__ */ ((sc) => (s) => sc(S.fundWeight(s.ric)))(d3.scaleSqrt([0, d3.max(pts, (s) => S.fundWeight(s.ric)) || 0.1], [3.5, 12]));
    const heldPts = pts.filter((s) => heldSet.has(s.ric)).sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric));
    const dots = heldPts.map((s) => ({ x: x(vz(s)), y: y(qz(s)), r: rw(s) })), placed = [];
    const hg = svg.append("g").selectAll("g").data(heldPts).join("g").attr("transform", (s) => `translate(${x(vz(s))},${y(qz(s))})`).call(hover);
    hg.append("circle").attr("r", (s) => Math.max(11, rw(s) + 3)).attr("fill", "transparent");
    hg.append("circle").attr("r", rw).attr("fill", BLUE).attr("fill-opacity", 0.9).attr("stroke", "#151615").attr("stroke-width", 2);
    hg.append("text").attr("class", "ov-label").text((s) => s.ticker).each(function(s) {
      placeLabel(this, s, rw(s), placed, dots);
    });
    box.replaceChildren(svg.node());
  }
  function placeLabel(node, s, r, placed, dots) {
    const cx = x0(node), cy = y0(node), w = s.ticker.length * 7 + 2, h = 12, o = r + 3;
    const spots = [[o, 4, "start"], [-o, 4, "end"], [o - 2, -o, "start"], [o - 2, o + 9, "start"]];
    const boxOf = ([dx, dy, a]) => {
      const l = a === "start" ? cx + dx : cx + dx - w;
      return [l, cy + dy - h + 2, l + w, cy + dy + 2];
    };
    const hits = (b) => placed.some((p) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1]) || dots.some((d) => (d.x !== cx || d.y !== cy) && d.x + d.r > b[0] && d.x - d.r < b[2] && d.y + d.r > b[1] && d.y - d.r < b[3]);
    const spot = spots.find((sp) => !hits(boxOf(sp))) || spots[0];
    placed.push(boxOf(spot));
    d3.select(node).attr("x", spot[0]).attr("y", spot[1]).attr("text-anchor", spot[2]);
  }
  const pos = (node) => node.parentNode.getAttribute("transform").match(/-?[\d.]+/g).map(Number);
  const x0 = (node) => pos(node)[0], y0 = (node) => pos(node)[1];
  function drawTargets(box, note, held) {
    const w = S.weights();
    const rows = held.map((s) => ({ s, b: view(s.ric) })).filter((d) => isNum(d.b?.to_target)).map((d) => ({ ...d, up: d.b.to_target, conv: d.b.conviction > 0 ? d.b.conviction : null, w: w.get(d.s.ric) || 0 }));
    if (!rows.length) {
      box.replaceChildren(S.el("p", { class: "empty", text: "No target prices yet: add the 'Holdings & Price Targets' sheet to the input workbook." }));
      note.textContent = "";
      return;
    }
    const [W, H] = chartSize(box), M = CHART_M;
    const LANES = 4, LANE_W = 44, STRIP = 16 + LANES * LANE_W;
    const top = Math.max(0.3, d3.max(rows, (d) => d.up) * 1.06);
    const bottom = Math.min(-0.1, d3.min(rows, (d) => d.up) * 1.12);
    const y02 = d3.scaleLinear([bottom, top], [H - M.b, M.t]);
    const x = d3.scaleLinear([0, 1], [M.l + STRIP + 10, W - M.r]);
    const r = d3.scaleSqrt([0, d3.max(rows, (d) => d.w) || 0.1], [3, 12]);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Each holding's upside to target (up) against its sector team's conviction (across)");
    const gy = svg.append("g");
    svg.append("g").selectAll("line").data([0.25, 0.5, 0.75, 1]).join("line").attr("class", "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("g").selectAll("text").data([0, 0.25, 0.5, 0.75, 1]).join("text").attr("class", "tick").attr("x", x).attr("y", H - M.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => d.toFixed(2).replace(/\.?0+$/, ""));
    svg.append("rect").attr("x", M.l).attr("y", M.t).attr("width", STRIP).attr("height", H - M.b - M.t).attr("fill", "rgba(255,255,255,0.025)");
    svg.append("text").attr("class", "tick").attr("x", M.l + STRIP / 2).attr("y", H - M.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text("Not set");
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 6).attr("text-anchor", "end").text("More conviction →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${M.t}) rotate(-90)`).attr("text-anchor", "end").text("More upside to target →");
    const tip = (e, d) => S.tip.show(
      e,
      d.s.ticker,
      d.s.name,
      [
        ["Upside to target", S.consPct(d.up)],
        ["Fund target", `A$${d.b.target.toFixed(2)} (${d.b.target_from === "team" ? "sector team" : "consensus"})`],
        ["From", `A$${isNum(d.b.price) ? d.b.price.toFixed(2) : "–"} (last week's average price)`],
        ["Conviction", d.conv != null ? d.conv.toFixed(2) : "not set"],
        ["Weight", S.pct(S.fundWeight(d.s.ric), 1)]
      ],
      "Click to open its thesis map ↗"
    );
    const g = svg.append("g").selectAll("g").data(rows.sort((a, b) => b.w - a.w)).join("g").attr("class", "clickable").on("pointerenter", tip).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide).on("click", (e, d) => S.openTheses ? S.openTheses(d.s.ric) : S.openStock(d.s.ric));
    g.append("circle").attr("r", (d) => Math.max(10, r(d.w) + 3)).attr("fill", "transparent");
    const col = (d) => d.up >= 0 ? BLUE : RED;
    g.append("circle").attr("r", (d) => r(d.w)).attr("fill", (d) => d.b.target_from === "team" ? col(d) : "#151615").attr("stroke", (d) => d.b.target_from === "team" ? "#151615" : col(d)).attr("stroke-width", (d) => d.b.target_from === "team" ? 2 : 1.5);
    const label = g.append("text").attr("class", "ov-label").attr("x", (d) => r(d.w) + 3).attr("y", 4);
    function draw(y) {
      const [lo, hi] = y.domain();
      const ticks = y.ticks(6);
      gy.selectAll("line").data(ticks, (d) => d).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
      gy.selectAll("text.tick").data(ticks, (d) => d).join("text").attr("class", "tick").attr("x", M.l - 8).attr("y", (d) => y(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text((d) => S.consPct(d));
      gy.selectAll("text.at").data(lo < 0 && hi > 0 ? [0] : []).join("text").attr("class", "at tick").attr("x", W - M.r - 4).attr("y", y(0) - 5).attr("text-anchor", "end").attr("font-size", 10.5).attr("fill", "#898781").text("at target");
      rows.forEach((d) => {
        d.out = d.up > hi ? "up" : d.up < lo ? "down" : null;
        d.py = y(Math.max(lo, Math.min(hi, d.up)));
      });
      const lanes = Array.from({ length: LANES }, () => []);
      rows.filter((d) => d.conv == null).sort((a, b) => b.w - a.w).forEach((d) => {
        const rd = r(d.w);
        const clash = (lane) => d3.max(lane, (o) => Math.max(14, o.r + rd + 2) - Math.abs(d.py - o.py)) ?? -Infinity;
        let k = lanes.findIndex((lane) => clash(lane) <= 0);
        if (k < 0) k = d3.minIndex(lanes, clash);
        lanes[k].push({ py: d.py, r: rd });
        d.px = M.l + 16 + k * LANE_W;
      });
      rows.forEach((d) => {
        if (d.conv != null) d.px = x(d.conv);
      });
      g.attr("transform", (d) => `translate(${d.px},${d.py})`).attr("opacity", (d) => d.out ? 0.75 : 1);
      label.text((d) => !d.out ? d.s.ticker : `${d.s.ticker} ${d.out === "up" ? "↑" : "↓"}` + (d.conv != null ? ` ${S.consPct(d.up)}` : ""));
    }
    draw(y02);
    box.replaceChildren(svg.node());
    const unset = rows.filter((d) => d.conv == null).length;
    note.textContent = unset ? `${unset} holding${unset > 1 ? "s have" : " has"} no conviction score yet.` : "";
    note.title = `Conviction comes from the input workbook's cover sheet; holdings without one sit under "Not set".`;
  }
  const goToPart = (tab, sub, find) => () => {
    S.show(tab, sub);
    requestAnimationFrame(() => setTimeout(() => {
      const el = find(document.getElementById("tab-" + tab));
      if (el) el.scrollIntoView({ block: "start" });
    }, 60));
  };
  const byHeading = (text) => (panel2) => [...panel2.querySelectorAll("h3")].find((h) => h.textContent.trim().startsWith(text))?.closest(".q-section, .card");
  const STAGES = [
    { title: "Review", line: "How are we doing?", items: [
      ["Review our holdings", "Every holding as a card by sector team, with its weight, quality and flags.", () => S.show("stocks")],
      ["See the portfolio map", "Where each holding sits on quality, and how the portfolio compares with the index.", () => S.show("portfolio")],
      ["Review or update a thesis", "Why we own each stock: the drivers, what they lead to, and the return we expect.", () => S.show("theses")]
    ] },
    { title: "Find ideas", line: "What could we buy?", items: [
      ["Find new ideas", "Screen the ASX 300 for good quality at a fair price, with five price checks.", () => S.show("screener", "table")],
      ["Look up a stock", "Any ASX 300 company: its quality, price checks, charts and our thesis.", () => {
        const box = document.getElementById("stock-search");
        if (box && box.offsetParent) {
          box.focus();
          box.select();
        } else S.show("screener", "table");
      }]
    ] },
    { title: "Check the risks", line: "Before we change anything", items: [
      ["Check our quality", "How the quality score is built, how the portfolio compares with the index, and which holdings drive it.", () => S.show("quality")],
      ["See our style tilts", "How the portfolio leans on the academic style factors (market, size, value, momentum, quality), measured with AQR's research data.", () => S.show("factors")],
      ["Macro and rates", "How holdings move with rates, commodities and the dollar; the fund's discount rate.", () => S.show("macro")]
    ] },
    { title: "Test a change", line: "What would it do?", items: [
      ["Try different holdings", "Change weights or drop in a file, and every page shows the portfolio as it would be.", () => S.show("inputs", "holdings")],
      [
        "Swap weight between two stocks",
        "Move 1% from one holding to another stock and see the portfolio's quality change.",
        goToPart("quality", void 0, byHeading("Try a change"))
      ],
      [
        "Run a macro what-if",
        "Move oil, metals, the dollar or yields and see each holding's estimated move.",
        goToPart("macro", "exposures", byHeading("What if"))
      ]
    ] },
    { title: "Update the inputs", line: "Keep the numbers current", items: [
      ["Update the data", "Drop in the refreshed input workbook (weights, targets, Refinitiv data) and rebuild.", () => S.show("inputs", "update")],
      ["Set the fund's rates", "The risk-free rate, equity risk premium and cost of equity the fund adopts.", () => S.show("macro", "rates")],
      ["Check the data status", "How fresh each data source is, any warnings, and what changed since the last update.", () => S.show("inputs", "status")]
    ] }
  ];
  function workflows() {
    return S.el(
      "section",
      { class: "ov-flows-wrap", "aria-label": "The fund's process" },
      S.el("h3", { class: "ov-flows-title", text: "Common workflows" }),
      S.el("ol", { class: "ov-stages" }, ...STAGES.map((st, i) => S.el(
        "li",
        { class: "ov-stage" },
        S.el(
          "div",
          { class: "ov-stage-head" },
          S.el("span", { class: "ov-stage-n", text: String(i + 1) }),
          S.el("b", { text: st.title, title: st.line })
        ),
        ...st.items.map(([title, line, go]) => S.el(
          "button",
          { class: "ov-flow", onclick: go, title: line },
          S.el("b", { text: title }),
          S.el("i", { text: "→", "aria-hidden": "true" })
        ))
      )))
    );
  }
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (S.current === "overview") render();
    }, 200);
  });
  S.register("overview", render);
})();
