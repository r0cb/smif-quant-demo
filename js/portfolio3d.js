(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const isNum = S.isNum;
  const DEG = Math.PI / 180, VIEWS = { front: [0, 0], above: [0, -88], angle: [-38, 20] };
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still\b/.test(location.search);
  const qz = (s) => s.v?.["Quality z"], vz = (s) => s.v?.["Value z"], qmj = (s) => S.styleZ(s, "QMJ");
  let on = false, api = null, svg, root, timer, spin = false, size = 1;
  let yaw = 0, pitch = 0;
  let box, presetBox, seg, zoneKey;
  const ZONE = "#8fe8a0";
  const share = () => (S.qarpShare ? S.qarpShare() : null) ?? S.data.settings.qarp_quality_share ?? 0.5;
  function points() {
    const mode = api.mode(), held = new Set(S.held().map((s) => s.ric));
    const w = S.weights(), maxW = d3.max([...w.values()]) || 0.1;
    const r = d3.scaleSqrt([0, Math.max(maxW, 0.08)], [0, 22]);
    const use = (s) => isNum(S.extQ(s)) && isNum(qmj(s)) && isNum(vz(s));
    const inZone = (s) => S.extQ(s) > 0 && qmj(s) > 0 && vz(s) > 0;
    const all = S.data.universe.filter(use);
    const pick = mode === "holdings" ? all.filter((s) => held.has(s.ric)) : all;
    const span = (v, lo, hi) => Math.max(1.2, Math.abs(d3.quantile(v, lo)), Math.abs(d3.quantile(v, hi))) * 1.15;
    const ax = (f) => {
      const v = pick.map(f).filter(isNum).sort(d3.ascending);
      return mode === "holdings" ? span(v, 0, 1) : span(v, 0.01, 0.99);
    };
    const m = { x: ax(S.extQ), y: ax(qmj), z: ax(vz) };
    const q = share(), score = (s) => isNum(qz(s)) && isNum(vz(s)) ? q * qz(s) + (1 - q) * vz(s) : NaN;
    const ranked = S.data.universe.filter((s) => isNum(score(s))).sort((a, b) => score(b) - score(a));
    const top = new Set(ranked.slice(0, 20).map((s) => s.ric));
    const pts = all.filter((s) => mode === "asx" || held.has(s.ric)).map((s) => {
      const h = held.has(s.ric), fw = h ? S.fundWeight(s.ric) : 0;
      return {
        s,
        held: h,
        zone: inZone(s),
        top: top.has(s.ric),
        ric: s.ric,
        active: fw - (s.bw || 0),
        p: [S.extQ(s) / m.x, qmj(s) / m.y, vz(s) / m.z].map((v) => Math.max(-1.08, Math.min(1.08, v))),
        r: h ? api.sizeBy() === "equal" ? 3.6 : Math.max(5, r(fw)) : inZone(s) ? 3.6 : 2.4
      };
    });
    const ex = [S.exposure(S.extQ), S.exposure(qmj), S.exposure(vz)];
    const avg = (k) => ex.map((e, i) => e[k] / [m.x, m.y, m.z][i]);
    const zone = all.filter(inZone);
    return { pts, m, q, zone: [zone.length, zone.filter((s) => held.has(s.ric)).length], port: avg("portfolio"), bench: avg("benchmark") };
  }
  function project([x, y, z], W, H) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const k = Math.min(W, H) * 0.34 * size;
    return [W / 2 + x1 * k, H / 2 + 30 - y2 * k, z2];
  }
  function tip(e, { s, held, zone, active }) {
    S.tip.show(e, s.ticker, s.name, [
      ["Extended Q", S.fmt(S.extQ(s))],
      ["QMJ exposure", S.fmt(qmj(s))],
      ["Value z", S.fmt(vz(s))],
      ["Model portfolio zone", zone ? "in it" : "outside it"],
      ["Weight", held ? S.pct(S.fundWeight(s.ric), 1) : "not held"],
      ...held ? [["Weight vs ASX 300", S.pp(active * 100)]] : [],
      ["Sector", s.sector || "–"]
    ], S.STOCK_HINT);
  }
  function draw() {
    if (!on || !svg) return;
    const { width: W, height: H } = api.panel.getBoundingClientRect();
    if (!W || !H) return;
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    const d = cache || (cache = points()), P = (p) => project(p, W, H);
    root.selectAll("*").remove();
    zoneKey.textContent = `In the model portfolio zone: ${d.zone[0]} ASX 300 stocks, including ${d.zone[1]} we hold`;
    const path = (pts2) => "M" + pts2.map((p) => P(p).slice(0, 2).join(",")).join("L") + "Z";
    const g = root.append("g");
    const fl = -1.1;
    const faces = [
      [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
      [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]],
      [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
      [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
      [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]],
      [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]
    ];
    faces.forEach((f) => g.append("path").attr("class", "p3d-zone").attr("d", path(f)));
    const corner = P([1, 1, 1]);
    g.append("text").attr("class", "p3d-zone-label").attr("x", corner[0] + 6).attr("y", corner[1] - 6).text("Model portfolio zone");
    [
      [[-1.15, 0, 0], [1.15, 0, 0], "Extended Q →", "quality in the accounts"],
      [[0, -1.15, 0], [0, 1.15, 0], "QMJ ↑", "quality in returns"],
      [[0, 0, -1.15], [0, 0, 1.15], "Value z →", "cheaper"]
    ].forEach(([p0, p1, name, sub]) => {
      g.append("path").attr("class", "p3d-axis").attr("d", "M" + P(p0).slice(0, 2) + "L" + P(p1).slice(0, 2));
      const e = P(p1);
      g.append("text").attr("class", "p3d-axis-label").attr("x", e[0] + 6).attr("y", e[1] - 4).text(name);
      g.append("text").attr("class", "p3d-axis-sub").attr("x", e[0] + 6).attr("y", e[1] + 9).text(sub);
    });
    const pts = d.pts.map((p) => ({ ...p, sp: P(p.p) })).sort((a, b) => a.sp[2] - b.sp[2]);
    const depth = d3.scaleLinear(d3.extent(pts, (p) => p.sp[2]), [0, 1]).clamp(true);
    pts.forEach((p) => {
      p.dk = depth(p.sp[2]);
      p.rr = p.r * (0.82 + 0.36 * p.dk);
    });
    const nodes = g.selectAll("g.p3d-pt").data(pts, (p) => p.ric).join("g").attr("class", (p) => "p3d-pt" + (p.held ? " held" : "") + (p.zone ? " zone" : "") + (p.top ? " top" : "")).attr("transform", (p) => `translate(${p.sp[0]},${p.sp[1]})`).attr("opacity", (p) => p.zone ? 0.85 + 0.15 * p.dk : p.held ? 0.72 + 0.28 * p.dk : 0.35 + 0.45 * p.dk).on("pointerenter", tip).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", () => S.tip.hide());
    nodes.append("circle").attr("r", (p) => p.rr).attr("fill", (p) => p.zone ? ZONE : p.held ? S.div(p.active, 0.05) : "#898781");
    nodes.append("circle").attr("class", "p3d-shade").attr("r", (p) => p.rr).attr("fill", "url(#p3d-sphere)");
    nodes.filter((p) => p.top).append("circle").attr("class", "p3d-ring").attr("r", (p) => p.rr + 4);
    nodes.filter((p) => p.held).append("text").attr("class", "p3d-tk").attr("x", (p) => p.rr + 4).attr("y", 4).text((p) => p.s.ticker);
    const mark = (pt, cls, sym, text) => {
      const s = P(pt);
      g.append("path").attr("class", cls).attr("d", d3.symbol(sym, 110)()).attr("transform", `translate(${s[0]},${s[1]})`);
      g.append("text").attr("class", "p3d-avg-label").attr("x", s[0] + 8).attr("y", s[1] + 14).text(text);
    };
    if (d.port.every(isNum)) mark(d.port, "p3d-port", d3.symbolDiamond, "portfolio");
    if (d.bench.every(isNum)) mark(d.bench, "p3d-bench", d3.symbolCross, "ASX 300");
  }
  let cache = null;
  function animateTo([y, p], ms = 700) {
    spin = false;
    markPreset();
    const y0 = yaw, p0 = pitch, y1 = y * DEG, p1 = p * DEG;
    if (still()) {
      yaw = y1;
      pitch = p1;
      draw();
      return;
    }
    if (timer) timer.stop();
    timer = d3.timer((t) => {
      const k = d3.easeCubicInOut(Math.min(1, t / ms));
      yaw = y0 + (y1 - y0) * k;
      pitch = p0 + (p1 - p0) * k;
      draw();
      if (k >= 1) {
        timer.stop();
        timer = null;
      }
    });
  }
  function startSpin() {
    spin = true;
    markPreset();
    if (timer) timer.stop();
    let last = 0;
    timer = d3.timer((t) => {
      yaw += (t - last) * 35e-5;
      last = t;
      draw();
    });
  }
  function markPreset(name) {
    presetBox?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === (spin ? "spin" : name))));
  }
  function build() {
    svg = d3.select(api.panel).append("svg").attr("class", "p3d").attr("role", "img").attr("aria-label", "Holdings in three dimensions: Extended Q across, QMJ up, Value z in depth. Drag to turn, scroll to zoom.");
    const grad = svg.append("defs").append("radialGradient").attr("id", "p3d-sphere").attr("cx", "36%").attr("cy", "32%").attr("r", "68%");
    [[0, "#ffffff", 0.55], [0.35, "#ffffff", 0.08], [0.75, "#000000", 0.18], [1, "#000000", 0.5]].forEach(([o, c, a]) => grad.append("stop").attr("offset", o).attr("stop-color", c).attr("stop-opacity", a));
    root = svg.append("g");
    let start = null, moved = false;
    svg.on("pointerdown", (e) => {
      start = [e.clientX, e.clientY, yaw, pitch];
      moved = false;
      svg.node().setPointerCapture(e.pointerId);
      if (spin) {
        spin = false;
        timer?.stop();
        timer = null;
        markPreset();
      }
    }).on("pointermove", (e) => {
      if (!start) return;
      const dx = e.clientX - start[0], dy = e.clientY - start[1];
      if (Math.hypot(dx, dy) > 4) moved = true;
      if (!moved) return;
      yaw = start[2] + dx * 8e-3;
      pitch = Math.max(-89 * DEG, Math.min(89 * DEG, start[3] - dy * 8e-3));
      markPreset();
      draw();
    }).on("pointerup", (e) => {
      const wasClick = start && !moved;
      start = null;
      if (!wasClick) return;
      const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.closest?.("g.p3d-pt"));
      const p = hit && d3.select(hit.closest("g.p3d-pt")).datum();
      if (p) S.openStock(p.ric);
    }).on("wheel", (e) => {
      e.preventDefault();
      size = Math.max(0.6, Math.min(2.6, size * Math.exp(-e.deltaY * 15e-4)));
      draw();
    }, { passive: false });
    box = S.el(
      "div",
      { class: "p3d-panel" },
      S.el("div", { class: "p3d-title", text: "3D: quality × quality × value" }),
      S.el("p", { text: "Across: Extended Q (the accounts). Up: QMJ (the returns). Depth: Value z (cheaper further out). The shaded box is better on both quality measures and cheaper: where the model portfolio should sit. Ringed stocks are the QARP top 20 (at the Screener's quality weight)." }),
      S.el("div", { class: "p3d-key" }, S.el("i", { style: `background:${ZONE}` }), zoneKey = S.el("span")),
      presetBox = S.el(
        "div",
        { class: "seg", role: "group", "aria-label": "View" },
        ...[["front", "Front (2D)"], ["above", "From above"], ["angle", "Angle"], ["spin", "Spin"]].map(([v, t]) => S.el("button", {
          "data-v": v,
          "aria-pressed": "false",
          text: t,
          title: {
            front: "Extended Q across, QMJ up: the 2D map",
            above: "Extended Q across, Value z up: quality against cheapness",
            angle: "The default 3D view",
            spin: "Turn slowly"
          }[v],
          onclick: () => {
            if (v === "spin") startSpin();
            else {
              animateTo(VIEWS[v]);
              markPreset(v);
            }
          }
        }))
      ),
      S.el("div", { class: "p3d-hint", text: "Drag to turn · scroll to zoom · click a holding for its page" })
    );
    api.panel.append(box);
    new ResizeObserver(() => {
      if (on) draw();
    }).observe(api.panel);
  }
  function set(v) {
    on = v;
    seg?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.d === "3d" === on)));
    api.panel.classList.toggle("p3d-on", on);
    if (svg) svg.style("display", on ? "block" : "none");
    if (on) {
      api.pause();
      if (!svg) {
        build();
        svg.style("display", "block");
      }
      cache = null;
      size = 1;
      yaw = 0;
      pitch = 0;
      draw();
      animateTo(VIEWS.angle, 1100);
      markPreset("angle");
    } else {
      timer?.stop();
      timer = null;
      spin = false;
      api.resume();
    }
  }
  S.portfolio3d = {
    /** The "2D | 3D" control for the Portfolio tab. api: {panel, pause, resume, mode(), sizeBy()}. */
    control(a) {
      api = a;
      seg = S.el(
        "div",
        { class: "seg", role: "group", "aria-labelledby": "pf-dim-label" },
        S.el("button", { "data-d": "2d", "aria-pressed": "true", text: "2D", title: "Extended Q across, QMJ up", onclick: () => on && set(false) }),
        S.el("button", { "data-d": "3d", "aria-pressed": "false", text: "3D", title: "Add Value z in depth, with the QARP plane and the model portfolio zone", onclick: () => !on && set(true) })
      );
      return S.el("div", { class: "ctl-row" }, S.el("span", { class: "ctl-label p3d-ctl-label", id: "pf-dim-label", text: "Dimensions" }), seg);
    },
    isOn: () => on,
    /** Redraw (after the holdings, the view or the size changed). */
    refresh() {
      cache = null;
      draw();
    },
    hide() {
      timer?.stop();
      timer = null;
      spin = false;
    }
  };
})();
