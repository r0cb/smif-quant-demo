(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-portfolio");
  const M = { top: 112, right: 46, bottom: 104, left: 70 };
  const LEVEL1 = 1.6, LEVEL2 = 3;
  let svg, gGrid, gUni, gMarks, gTether, gNodes, defs, xs, ys, W, H;
  let transform = d3.zoomIdentity, zoom, sim, timer, mode = "holdings", nodes = [], level = 0;
  let statsBox, nodeSel, sizeSeg, sizeKey;
  const SIZE_STORE = "smifdemo.portfolio.size", EQUAL_R = 3.2;
  const dotR = (k) => 3 * Math.pow(k, 0.35);
  const sizePref = { holdings: "weight", asx: "weight" };
  try {
    Object.assign(sizePref, JSON.parse(localStorage.getItem(SIZE_STORE)) || {});
  } catch (e) {
  }
  let sizeBy = sizePref.holdings;
  let hovered = null;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still\b/.test(location.search);
  function holdingsNodes() {
    const w = S.weights();
    const maxW = d3.max([...S.holdings].filter((h) => h.ric !== "CASH"), (h) => h.weight / 100) || 0.1;
    const r = d3.scaleSqrt([0, Math.max(maxW, 0.08)], [0, 32]);
    const old = new Map(nodes.map((n) => [n.ric, n]));
    return [...w.keys()].map((ric, i) => {
      const s = S.byRic.get(ric);
      const n = old.get(ric) || { ric, s, phase: Math.random() * Math.PI * 2, x: void 0, y: void 0 };
      n.fw = S.fundWeight(ric);
      n.rw = Math.max(10, r(n.fw));
      n.r = sizeBy === "equal" ? EQUAL_R : n.rw;
      n.active = n.fw - (s.bw || 0);
      return n;
    });
  }
  function domains() {
    const pick = mode === "holdings" ? S.held() : S.data.universe;
    const xv = pick.map(S.extQ).filter(S.isNum), yv = pick.map((s) => S.styleZ(s, "QMJ")).filter(S.isNum);
    const span = (v, lo, hi, min) => Math.max(min, Math.abs(d3.quantile(v.sort(d3.ascending), lo)), Math.abs(d3.quantile(v, hi))) * 1.18;
    const xm = mode === "holdings" ? span(xv, 0, 1, 1.2) : span(xv, 0.01, 0.99, 1.2);
    const ym = mode === "holdings" ? span(yv, 0, 1, 1.2) : span(yv, 0.01, 0.99, 1.2);
    xs = d3.scaleLinear([-xm, xm], [M.left, W - M.right]);
    ys = d3.scaleLinear([-ym, ym], [H - M.bottom, M.top]);
  }
  function anchor(n) {
    const q = S.extQ(n.s), z = S.styleZ(n.s, "QMJ");
    n.missing = !S.isNum(q) || !S.isNum(z);
    n.ax = xs(S.isNum(q) ? q : 0);
    n.ay = ys(S.isNum(z) ? z : 0);
    if (n.x === void 0) {
      n.x = W / 2 + (Math.random() - 0.5) * 40;
      n.y = H / 2 + (Math.random() - 0.5) * 40;
    }
  }
  function build() {
    panel.replaceChildren();
    panel.style.background = "radial-gradient(ellipse at 50% 45%, #14171b 0%, #0b0c0d 72%)";
    svg = d3.select(panel).append("svg").attr("role", "img").attr("aria-label", "Holdings positioned by fundamental quality (Extended Q) and returns-based quality (QMJ)");
    defs = svg.append("defs");
    const g = defs.append("radialGradient").attr("id", "sheen").attr("cx", "35%").attr("cy", "30%").attr("r", "70%");
    g.append("stop").attr("offset", "0%").attr("stop-color", "#fff").attr("stop-opacity", 0.32);
    g.append("stop").attr("offset", "55%").attr("stop-color", "#fff").attr("stop-opacity", 0.04);
    g.append("stop").attr("offset", "100%").attr("stop-color", "#000").attr("stop-opacity", 0.18);
    defs.append("clipPath").attr("id", "plot-clip").append("rect").attr("class", "clip-rect");
    gGrid = svg.append("g");
    const plot = svg.append("g").attr("clip-path", "url(#plot-clip)");
    gUni = plot.append("g").attr("opacity", 0);
    gTether = plot.append("g");
    gNodes = plot.append("g");
    gMarks = plot.append("g").style("pointer-events", "none");
    statsBox = S.el("div", { class: "landing-title" });
    const ctl = S.el(
      "div",
      { class: "landing-controls" },
      S.el(
        "div",
        { class: "ctl-row" },
        S.el("span", { class: "ctl-label", id: "pf-view-label", text: "View" }),
        S.el(
          "div",
          { class: "seg", role: "group", "aria-labelledby": "pf-view-label" },
          S.el("button", { "aria-pressed": "true", text: "Holdings", onclick: (e) => setMode("holdings", e.target) }),
          S.el("button", { "aria-pressed": "false", text: "ASX 300", onclick: (e) => setMode("asx", e.target) })
        ),
        S.el("button", { class: "chip", text: "Reset view", title: "Zoom back out to the whole map", onclick: resetView })
      ),
      S.el(
        "div",
        { class: "ctl-row" },
        S.el("span", { class: "ctl-label", id: "pf-size-label", text: "Circle size" }),
        sizeSeg = S.el(
          "div",
          { class: "seg", role: "group", "aria-labelledby": "pf-size-label" },
          S.el("button", {
            "aria-pressed": String(sizeBy === "weight"),
            "data-size": "weight",
            text: "By weight",
            title: "Bigger circle = bigger portfolio weight",
            onclick: () => setSize("weight", true)
          }),
          S.el("button", {
            "aria-pressed": String(sizeBy === "equal"),
            "data-size": "equal",
            text: "Equal",
            title: "Each holding a dot the size of the other ASX 300 stocks, so nothing hides behind it (weight is on hover)",
            onclick: () => setSize("equal", true)
          })
        )
      )
    );
    if (S.portfolio3d) ctl.append(S.portfolio3d.control({
      panel,
      mode: () => mode,
      sizeBy: () => sizeBy,
      pause: () => {
        hide();
        svg.style("display", "none");
      },
      resume: () => {
        svg.style("display", null);
        render();
      }
    }));
    sizeKey = S.el("span", { class: "key" });
    const legend = S.el("div", { class: "landing-legend" }, S.el(
      "div",
      { class: "legend" },
      sizeKey,
      S.el("span", { class: "key" }, S.el("span", { class: "ramp" }), "Under ↔ over weight vs ASX 300"),
      S.el("span", { class: "key" }, svgKey("diamond"), "Portfolio average"),
      S.el("span", { class: "key" }, svgKey("plus"), "ASX 300 average")
    ));
    const hint = S.el("div", { class: "landing-hint", text: "Scroll or pinch to zoom for detail · drag a circle · click for the full profile" });
    panel.append(statsBox, ctl, legend, hint);
    drawSizeKey();
    zoom = d3.zoom().scaleExtent([0.7, 8]).on("zoom", (e) => {
      transform = e.transform;
      onZoom();
    });
    svg.call(zoom).on("dblclick.zoom", null);
    sim = d3.forceSimulation().alphaDecay(0).velocityDecay(0.16).force("magnet", magnet(0.022)).force("collide", d3.forceCollide(collideR).strength(0.85).iterations(2));
    new ResizeObserver(() => {
      if (panel.classList.contains("active")) layout();
    }).observe(panel);
  }
  function collideR(d) {
    return sizeBy === "equal" ? d.r + 1 : d.r + 3;
  }
  function magnet(k) {
    let ns = [];
    const force = () => ns.forEach((d) => {
      d.vx += (d.ax - d.x) * k;
      d.vy += (d.ay - d.y) * k;
    });
    force.initialize = (n) => {
      ns = n;
    };
    return force;
  }
  function svgKey(kind) {
    const s = d3.create("svg").attr("width", kind === "size" || kind === "equal" ? 34 : 14).attr("height", 14);
    if (kind === "size") {
      s.append("circle").attr("cx", 6).attr("cy", 8).attr("r", 4).attr("fill", "none").attr("stroke", "#898781");
      s.append("circle").attr("cx", 24).attr("cy", 7).attr("r", 6.5).attr("fill", "none").attr("stroke", "#898781");
    } else if (kind === "equal") {
      s.append("circle").attr("cx", 5).attr("cy", 7).attr("r", 3.2).attr("fill", "#3987e5").attr("stroke", "#f0efec").attr("stroke-width", 1.2);
      s.append("text").attr("x", 11).attr("y", 10.5).attr("font-size", 9).attr("fill", "#c3c2b7").text("BHP");
    } else if (kind === "diamond") {
      s.append("path").attr("d", d3.symbol(d3.symbolDiamond, 70)()).attr("transform", "translate(7,7)").attr("fill", "#f0efec");
    } else {
      s.append("path").attr("d", d3.symbol(d3.symbolCross, 60)()).attr("transform", "translate(7,7)").attr("fill", "#898781");
    }
    return s.node();
  }
  function layout() {
    const r = panel.getBoundingClientRect();
    W = r.width;
    H = r.height;
    if (!W || !H) return;
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    defs.select(".clip-rect").attr("x", 0).attr("y", M.top - 26).attr("width", W).attr("height", H - M.top - M.bottom + 40);
    domains();
    nodes.forEach(anchor);
    drawUniverse();
    onZoom();
    sim.alpha(1).restart();
  }
  function joinNodes() {
    nodes = holdingsNodes();
    nodes.forEach(anchor);
    sim.nodes(nodes);
    sim.force("collide").radius(collideR);
    nodeSel = gNodes.selectAll("g.node").data(nodes, (d) => d.ric).join((enter) => {
      const g = enter.append("g").attr("class", "node clickable").attr("tabindex", 0).attr("role", "button").attr("aria-label", (d) => `${d.s.ticker}: open profile`);
      g.append("circle").attr("class", "halo");
      g.append("circle").attr("class", "body");
      g.append("circle").attr("class", "sheen").attr("fill", "url(#sheen)").style("pointer-events", "none");
      g.append("g").attr("class", "ring");
      g.append("text").attr("class", "ticker");
      g.append("text").attr("class", "detail");
      g.append("g").attr("class", "card").style("display", "none");
      g.on("pointerenter", (e, d) => hover(d, e)).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", () => hover(null)).on("focus", (e, d) => hover(d)).on("blur", () => hover(null)).on("keydown", (e, d) => {
        if (e.key === "Enter" || e.key === " ") S.openStock(d.ric);
      }).call(dragBehaviour());
      return g;
    });
    nodeSel.select("text.ticker").text((d) => d.s.ticker);
    nodeSel.select("circle.body").attr("fill", (d) => S.div(d.active, 0.05)).attr("stroke", "#0b0c0d").attr("stroke-width", 2);
    nodeSel.select("circle.halo").attr("fill", (d) => S.div(d.active, 0.05)).attr("opacity", 0.13);
    drawRings();
    drawCards();
    updateStats();
    sim.alpha(1).restart();
  }
  function drawRings() {
    const arc = d3.arc();
    nodeSel.select("g.ring").selectAll("path").data((d) => S.pillars.map((p, i) => ({ d, p, i, v: S.q(d.s, p) }))).join("path").attr("fill", (a) => S.div(a.v)).attr("data-i", (a) => a.i);
  }
  function drawCards() {
    nodeSel.select("g.card").each(function(d) {
      const g = d3.select(this);
      g.selectAll("*").remove();
      const s = d.s;
      const lines = [
        [`${s.name}`, "card-title"],
        [`${s.sector} · decile ${s.q?.Decile ?? "–"}`, "card-text"],
        [`Weight ${S.pct(d.fw, 1)} (ASX 300 ${S.pct(s.bw, s.bw < 0.01 ? 2 : 1)})`, "card-text"],
        [`Extended Q ${S.fmt(S.extQ(s))} · QMJ ${S.fmt(S.styleZ(s, "QMJ"))}`, "card-text"],
        [`Value z ${S.fmt(s.v?.["Value z"])} · momentum ${S.pct(s.risk?.["Momentum 12-1m"], 0, true)}`, "card-text"],
        [`Biggest macro link: ${topMacro(s)}`, "card-text"]
      ];
      g.append("rect").attr("class", "card-bg").attr("rx", 2).attr("width", 230).attr("height", 18 + lines.length * 16);
      lines.forEach(([t, c], i) => g.append("text").attr("class", c).attr("x", 10).attr("y", 20 + i * 16).attr("font-size", i ? 11 : 12).text(t.length > 38 ? t.slice(0, 37) + "…" : t));
    });
  }
  function topMacro(s) {
    const sh = s.macro?.share;
    if (!sh) return "–";
    const [f, v] = Object.entries(sh).filter(([k]) => k !== "Market").sort((a, b) => b[1] - a[1])[0] || [];
    return f ? `${S.data.settings.macro_names[f]} (beta ${S.fmt(s.macro.beta[f])})` : "–";
  }
  function drawUniverse() {
    const others = S.data.universe.filter((s) => !S.isHeld(s.ric) && S.isNum(S.extQ(s)) && S.isNum(S.styleZ(s, "QMJ")));
    gUni.selectAll("circle").data(others, (s) => s.ric).join("circle").attr("class", "clickable").attr("r", 3.2).attr("fill", "#898781").attr("fill-opacity", 0.55).on("pointerenter", (e, s) => S.stockTip(e, s)).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide).on("click", (e, s) => S.openStock(s.ric));
  }
  function onZoom() {
    if (!xs) return;
    const zx = transform.rescaleX(xs), zy = transform.rescaleY(ys), k = transform.k;
    level = k < LEVEL1 ? 0 : k < LEVEL2 ? 1 : 2;
    const xt = zx.ticks(k > 2.5 ? 12 : 7), yt = zy.ticks(k > 2.5 ? 10 : 6);
    gGrid.selectAll("line.vx").data(xt).join("line").attr("class", (d) => "vx " + (d === 0 ? "zero-line" : "gridline")).attr("x1", (d) => zx(d)).attr("x2", (d) => zx(d)).attr("y1", M.top - 18).attr("y2", H - M.bottom + 6);
    gGrid.selectAll("line.hy").data(yt).join("line").attr("class", (d) => "hy " + (d === 0 ? "zero-line" : "gridline")).attr("y1", (d) => zy(d)).attr("y2", (d) => zy(d)).attr("x1", M.left - 6).attr("x2", W - M.right + 20);
    const zl = [
      { x: zx(0), y: M.top - 26, a: "middle", t: "PEER AVERAGE (EXTENDED Q = 0)", show: zx(0) > M.left + 120 && zx(0) < W - M.right - 120 },
      { x: W - M.right, y: zy(0) - 7, a: "end", t: "SECTOR AVERAGE (QMJ = 0)", show: zy(0) > M.top && zy(0) < H - M.bottom }
    ];
    gGrid.selectAll("text.zero-label").data(zl).join("text").attr("class", "zero-label").attr("x", (d) => d.x).attr("y", (d) => d.y).attr("text-anchor", (d) => d.a).style("display", (d) => d.show ? null : "none").text((d) => d.t);
    gGrid.selectAll("text.tx").data(xt).join("text").attr("class", "tick tx").attr("x", (d) => zx(d)).attr("y", H - M.bottom + 22).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, Number.isInteger(d) ? 0 : 1));
    gGrid.selectAll("text.ty").data(yt).join("text").attr("class", "tick ty").attr("x", M.left - 12).attr("y", (d) => zy(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, Number.isInteger(d) ? 0 : 1));
    gGrid.selectAll("text.axis-title").data([0, 1]).join("text").attr("class", "axis-title").attr("transform", (d) => d === 0 ? `translate(${W - M.right},${H - M.bottom + 40})` : `translate(${M.left - 50},${M.top - 4}) rotate(-90)`).attr("text-anchor", "end").text((d) => d === 0 ? "Fundamental quality: Extended Q →" : "Quality in returns: QMJ exposure →");
    const ql = [
      [W - M.right, M.top - 8, "end", "STRONG ON BOTH"],
      [W - M.right, H - M.bottom - 10, "end", "STRONG FUNDAMENTALS, TRADES LIKE JUNK"],
      [M.left + 8, M.top - 8, "start", "TRADES LIKE QUALITY, WEAKER FUNDAMENTALS"],
      [M.left + 8, H - M.bottom - 10, "start", "WEAK ON BOTH"]
    ];
    gGrid.selectAll("text.quadrant-label").data(ql).join("text").attr("class", "quadrant-label").attr("x", (d) => d[0]).attr("y", (d) => d[1]).attr("text-anchor", (d) => d[2]).text((d) => d[3]);
    gUni.selectAll("circle").attr("cx", (s) => zx(S.extQ(s))).attr("cy", (s) => zy(S.styleZ(s, "QMJ"))).attr("r", 3 * Math.pow(k, 0.35));
    if (!nodeSel) return;
    const rk = Math.pow(k, 0.5), dot = sizeBy === "equal";
    nodeSel.each(function(d) {
      const g = d3.select(this), r = dot ? dotR(k) : d.r * rk;
      d.rs = r;
      g.select("circle.body").attr("r", r).attr("stroke-width", dot ? 1.2 : 2).attr("stroke", dot ? "#f0efec" : "#0b0c0d");
      g.select("circle.sheen").attr("r", r).style("display", dot ? "none" : null);
      g.select("circle.halo").attr("r", dot ? r + 3 : r + 5 * rk);
      g.select("text.ticker").classed("beside", dot).attr("x", dot ? r + 3 : 0).attr("font-size", dot ? 10.5 : Math.max(9, Math.min(r * 0.55, 18))).style("display", dot || r > 9 ? null : "none");
      const arc = d3.arc().innerRadius(r + 4).outerRadius(r + 8.5).cornerRadius(2).padAngle(0.09);
      g.select("g.ring").style("display", level >= 1 ? null : "none").selectAll("path").attr("d", (a) => arc({ startAngle: a.i * Math.PI / 2, endAngle: (a.i + 1) * Math.PI / 2 }));
      g.select("text.detail").attr("x", dot ? r + 3 : 0).attr("y", dot ? 16 : r + 22).classed("beside", dot).attr("font-size", 11).style("display", level === 1 ? null : "none").text(`Q ${S.fmt(S.extQ(d.s))} · QMJ ${S.fmt(S.styleZ(d.s, "QMJ"))}`);
      g.select("g.card").style("display", level === 2 && d === hovered ? null : "none").attr("transform", `translate(${r + (dot ? 44 : 14)},${-40})`);
    });
    drawMarks(zx, zy);
  }
  function drawMarks(zx, zy) {
    const port = [S.exposure(S.extQ), S.exposure((s) => S.styleZ(s, "QMJ"))];
    const pts = [
      { id: "port", x: port[0].portfolio, y: port[1].portfolio, sym: d3.symbolDiamond, size: 150, fill: "#f0efec", label: "Portfolio" },
      { id: "bench", x: port[0].benchmark, y: port[1].benchmark, sym: d3.symbolCross, size: 110, fill: "#898781", label: "ASX 300" }
    ].filter((p) => S.isNum(p.x) && S.isNum(p.y));
    const g = gMarks.selectAll("g.mark").data(pts, (d) => d.id).join((enter) => {
      const e = enter.append("g").attr("class", "mark");
      e.append("path");
      e.append("text").attr("font-size", 11);
      return e;
    });
    g.attr("transform", (d) => `translate(${zx(d.x)},${zy(d.y)})`);
    g.select("path").attr("d", (d) => d3.symbol(d.sym, d.size)()).attr("fill", (d) => d.fill).attr("stroke", "#0b0c0d").attr("stroke-width", 2);
    g.select("text").text((d) => d.label).attr("fill", (d) => d.id === "port" ? "#f0efec" : "#898781").attr("text-anchor", (d) => d.id === "port" ? "start" : "end").attr("dx", (d) => d.id === "port" ? 10 : -10).attr("dy", (d) => d.id === "port" ? -8 : 16);
  }
  function dragBehaviour() {
    const pt = (e) => transform.invert(d3.pointer(e.sourceEvent ?? e, svg.node()));
    return d3.drag().on("start", (e, d) => {
      d.p0 = d3.pointer(e.sourceEvent, svg.node());
      d.moved = false;
      [d.fx, d.fy] = pt(e);
      if (!timer) {
        timer = d3.timer(frame);
        sim.alpha(1).restart();
      }
      d3.select(e.sourceEvent.target.closest("g.node")).raise();
      S.tip.hide();
    }).on("drag", (e, d) => {
      [d.fx, d.fy] = pt(e);
      const p = d3.pointer(e.sourceEvent, svg.node());
      if (Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) > 4) d.moved = true;
    }).on("end", (e, d) => {
      d.fx = d.fy = null;
      hover(null);
      if (!d.moved) S.openStock(d.ric);
    });
  }
  function hover(d, e) {
    hovered = d;
    nodeSel.select("g.card").style("display", (n) => level === 2 && n === d ? null : "none");
    if (d) {
      nodeSel.attr("opacity", (n) => n === d ? 1 : 0.38);
      nodeSel.filter((n) => n === d).raise();
      if (level === 2) S.tip.hide();
      else if (e) S.stockTip(e, d.s);
    } else {
      nodeSel.attr("opacity", 1);
      S.tip.hide();
    }
  }
  function setMode(m, btn) {
    mode = m;
    btn.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b === btn));
    domains();
    nodes.forEach(anchor);
    (still ? gUni : gUni.transition().duration(700)).attr("opacity", m === "asx" ? 1 : 0);
    gUni.style("pointer-events", m === "asx" ? null : "none");
    setSize(sizePref[m], false);
  }
  function setSize(by, picked) {
    sizeBy = by;
    if (picked) {
      sizePref[mode] = by;
      try {
        localStorage.setItem(SIZE_STORE, JSON.stringify(sizePref));
      } catch (e) {
      }
    }
    sizeSeg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.size === by));
    drawSizeKey();
    nodes.forEach((n) => {
      n.r = by === "equal" ? EQUAL_R : n.rw;
    });
    sim.force("collide").radius(collideR);
    if (S.portfolio3d?.isOn()) return S.portfolio3d.refresh();
    onZoom();
    if (still) {
      sim.tick(500);
      frame(0);
    } else sim.alpha(1).restart();
  }
  function drawSizeKey() {
    const eq = sizeBy === "equal";
    sizeKey.replaceChildren(svgKey(eq ? "equal" : "size"), eq ? "Same size as other stocks (weight on hover)" : "Size = portfolio weight");
  }
  function resetView() {
    svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity);
  }
  function updateStats() {
    const q = S.exposure(S.extQ), m = S.exposure((s) => S.styleZ(s, "QMJ"));
    const w = S.weights();
    const above = d3.sum([...w].filter(([r]) => S.extQ(S.byRic.get(r)) > 0), (p) => p[1]);
    statsBox.replaceChildren(
      S.el("div", { class: "big", text: `SMIF PORTFOLIO · ${w.size} HOLDINGS · ${S.pct(S.cashWeight(), 0)} CASH` }),
      S.el(
        "div",
        { class: "stats" },
        S.el("div", {}, S.el("b", { text: S.fmt(q.portfolio) }), `Extended Q (ASX 300 ${S.fmt(q.benchmark)})`),
        S.el("div", {}, S.el("b", { text: S.fmt(m.portfolio) }), "QMJ exposure"),
        S.el("div", {}, S.el("b", { text: S.pct(above, 0) }), "of weight in above-average quality")
      )
    );
  }
  function frame(t) {
    if (!nodeSel) return;
    const off = nodes.filter((d) => Math.hypot(d.x - d.ax, d.y - d.ay) * transform.k > 8);
    gTether.selectAll("g").data(off, (d) => d.ric).join((e) => {
      const g = e.append("g");
      g.append("line");
      g.append("circle");
      return g;
    }).each(function(d) {
      const [ax, ay] = transform.apply([d.ax, d.ay]), [sx, sy] = transform.apply([d.x, d.y]);
      const g = d3.select(this);
      g.select("line").attr("x1", ax).attr("y1", ay).attr("x2", sx).attr("y2", sy).attr("stroke", "#898781").attr("stroke-opacity", 0.45).attr("stroke-width", 1);
      g.select("circle").attr("cx", ax).attr("cy", ay).attr("r", 2.5).attr("fill", "#c3c2b7");
    });
    nodeSel.attr("transform", (d) => {
      const [sx, sy] = transform.apply([d.x, d.y]);
      const bob = d.fx == null && !still;
      const bx = bob ? Math.sin(t / 2700 + d.phase) * 2.4 : 0;
      const by = bob ? Math.cos(t / 3300 + d.phase * 1.7) * 3.4 : 0;
      return `translate(${sx + bx},${sy + by})`;
    });
  }
  function render() {
    if (!svg) build();
    if (S.portfolio3d?.isOn()) return S.portfolio3d.refresh();
    requestAnimationFrame(() => {
      layout();
      if (!xs) return;
      joinNodes();
      onZoom();
      if (still) {
        sim.stop();
        sim.tick(500);
        frame(0);
        return;
      }
      if (!timer) timer = d3.timer(frame);
      sim.alpha(1).restart();
    });
  }
  function hide() {
    if (timer) {
      timer.stop();
      timer = null;
    }
    if (sim) sim.stop();
    S.portfolio3d?.hide();
  }
  S.debug = { landing: () => ({ sim, nodes, transform }), redraw: () => frame(performance.now()) };
  S.register("portfolio", render);
  S.tabs.portfolio.hide = hide;
})();
