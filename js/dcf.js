(function() {
  const S = window.SMIF, D = window.SMIF_DCF;
  if (!S.data || !D) return;
  const DRAFT = "smifdemo.dcf.draft.v1";
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const empty = () => ({ format: "SMIF DCF v1", saved: null, stocks: {}, updated: {} });
  const isNum = S.isNum;
  const meta = () => {
    const base = S.data.meta.dcf || {
      r: S.data.meta.checks?.cost_of_equity || 0.09,
      exit_pe: S.data.meta.checks?.exit_pe,
      years: 10,
      tax: 0.3,
      flags: D.DEFAULT_FLAGS
    };
    const cur = S.adoptedRates ? S.adoptedRates() : null, res = cur?.results || {}, tg = cur?.inputs?.terminal_g;
    return {
      ...base,
      capm_rf: base.rf,
      capm_erp: base.erp,
      // the rates each stock's CAPM figure was made with
      ...isNum(res.rf) ? { rf: res.rf / 100, rf_at: cur.adopted } : {},
      ...isNum(res.erp) ? { erp: res.erp / 100 } : {},
      ...isNum(tg) ? { terminal_g: tg / 100 } : {}
    };
  };
  const tickerOf = (ric) => S.byRic.get(ric)?.ticker || ric.split(".")[0];
  const p1 = (x) => isNum(x) ? `${(x * 100).toFixed(1).replace("-", "−")}%` : "–";
  const x1 = (x) => isNum(x) ? `${x.toFixed(1)}x` : "–";
  const stamp = () => {
    const d = /* @__PURE__ */ new Date(), z = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
  };
  let saved = clone(S.data.dcf?.stocks ? S.data.dcf : empty());
  let draft = {}, bases = {}, server = null, fetched = false;
  try {
    const d = null;
    if (d && d.draft) {
      draft = d.draft;
      bases = d.bases || {};
    }
  } catch (e) {
  }
  const listeners = [];
  const notify = () => listeners.forEach((f) => {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
  const storeDraft = () => {
    try {
      if (Object.keys(draft).length) localStorage.setItem(DRAFT, JSON.stringify({ draft, bases, at: (/* @__PURE__ */ new Date()).toLocaleString("en-AU") }));
      else localStorage.removeItem(DRAFT);
    } catch (e) {
    }
  };
  const version = (ric) => saved.updated?.[ric]?.v || 0;
  const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
  const entriesOf = (ric) => draft[ric] || saved.stocks?.[ric] || {};
  const sheetOf = (ric) => S.data.views?.stocks?.[ric] || {};
  const unsaved = (ric) => ric in draft && !same(draft[ric], saved.stocks?.[ric]);
  async function fetchLatest() {
    fetched = true;
    const b = await S.backend();
    server = b.mode === "file" ? null : b.mode;
    if (!server) return;
    try {
      const j = await S.api("/api/dcf");
      if (j && j.stocks) {
        saved = j;
        for (const r of Object.keys(draft)) if (same(draft[r], saved.stocks?.[r])) {
          delete draft[r];
          delete bases[r];
        }
        storeDraft();
        notify();
      }
    } catch (e) {
    }
  }
  const FROM_BUILD = "From its build-up on Macro › WACC";
  function edit(ric, key, patch) {
    if (S.DEMO) {
      S.demoNote();
      notify();
      return;
    }
    const e = clone(entriesOf(ric));
    const cur = e[key] || { value: null, why: "" };
    if (key === "wacc" && "value" in patch && !("why" in patch) && patch.value !== cur.value && String(cur.why || "").startsWith(FROM_BUILD))
      patch = { ...patch, why: "" };
    const next = { ...cur, ...patch, by: S.userName(false) || "", at: stamp() };
    if ((next.value === null || next.value === void 0 || next.value === "") && !next.why) delete e[key];
    else e[key] = { value: next.value === "" ? null : next.value ?? null, why: next.why || "", by: next.by, at: next.at };
    if (!(ric in bases)) bases[ric] = version(ric);
    draft[ric] = e;
    storeDraft();
    notify();
  }
  const merged = (ric) => {
    const v = sheetOf(ric);
    return D.merge(v.dcf, v.dcf_updated, entriesOf(ric));
  };
  const coeOnly = (ric) => S.wacc?.mode(ric) === "coe";
  const peerWacc = (ric, others) => S.held().filter((s) => coeOnly(s.ric) === coeOnly(ric) && !(others && s.ric === ric)).map((s) => D.val(merged(s.ric), "wacc")).filter(isNum);
  function buildUp(ric) {
    const b = S.wacc?.of(ric);
    return b && b.status === "ok" ? {
      value: b.mode === "coe" ? b.coe : b.wacc,
      peers: b.businesses.reduce((a, x) => a + x.n, 0),
      b,
      saved: S.wacc.savedAt(ric)
    } : null;
  }
  function of(ric) {
    const v = sheetOf(ric), s = S.byRic.get(ric);
    return D.challenges(
      s?.dcfb,
      meta(),
      v.dcf,
      v.dcf_updated,
      entriesOf(ric),
      v.team_tp,
      peerWacc(ric),
      v.cons_tp ?? S.data.consensus?.[ric]?.tp,
      ((u) => ({ coeOnly: coeOnly(ric), build: u ? u.value : null, peers: u ? u.peers : 0 }))(buildUp(ric))
    );
  }
  function signed(ric, by) {
    const was = saved.stocks?.[ric] || {}, out = clone(draft[ric] || {});
    for (const [k, f] of Object.entries(out))
      if (!was[k] || was[k].value !== f.value || (was[k].why || "") !== (f.why || "")) f.by = by;
    return out;
  }
  async function post(ric, force) {
    const by = S.userName();
    return S.api("/api/dcf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ric, dcf: signed(ric, by), base: bases[ric] ?? version(ric), by, force: !!force })
    });
  }
  function download() {
    const doc = clone(saved);
    for (const [r, e] of Object.entries(draft)) {
      if (Object.keys(e).length) doc.stocks[r] = e;
      else delete doc.stocks[r];
    }
    const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), download: "dcf_assumptions.json" });
    document.body.append(a);
    a.click();
    a.remove();
  }
  async function save(ric, toast) {
    if (!fetched) await fetchLatest();
    if (!unsaved(ric)) {
      delete draft[ric];
      delete bases[ric];
      storeDraft();
      notify();
      return toast("ok", "Nothing to save: no changes.");
    }
    if (!server) {
      download();
      toast("ok", "Downloaded dcf_assumptions.json. Put it in the dashboard's inputs folder so everyone gets it with the next update.");
      return;
    }
    if (!S.userName()) return toast("err", "Add your name (asked when you save) so the team can see who saved what.");
    let j;
    try {
      j = await post(ric);
    } catch (e) {
      return toast("err", e.message);
    }
    if (j.conflict) return toast("warn", `${tickerOf(ric)}'s DCF assumptions were saved by ${j.by || "someone"} at ${j.at || "?"} after you started editing. Keep their version, or save yours over it?`, [
      ["Use theirs", () => {
        delete draft[ric];
        delete bases[ric];
        saved.stocks[ric] = j.theirs;
        storeDraft();
        fetchLatest();
        notify();
      }],
      ["Keep mine", async () => {
        try {
          const k = await post(ric, true);
          if (!k.ok) return toast("err", k.error || "Not saved.");
          saved = k.doc;
          delete draft[ric];
          delete bases[ric];
          storeDraft();
          notify();
          toast("ok", `Saved your DCF assumptions for ${tickerOf(ric)}.`);
        } catch (e) {
          toast("err", e.message);
        }
      }]
    ]);
    if (!j.ok) return toast("err", j.error || "Not saved.");
    saved = j.doc;
    delete draft[ric];
    delete bases[ric];
    storeDraft();
    notify();
    toast("ok", `Saved ${tickerOf(ric)}'s DCF assumptions ${server === "cloud" ? "for the fund" : "to inputs/dcf_assumptions.json"} at ${saved.saved}.`);
  }
  function discard(ric) {
    delete draft[ric];
    delete bases[ric];
    storeDraft();
    notify();
  }
  const pending = /* @__PURE__ */ new WeakMap();
  function lineBox(opts) {
    const box = S.el("div", { class: "dcf-linebox" });
    pending.set(box, (w) => drawLine(w, opts));
    return box;
  }
  function layout(root) {
    root.querySelectorAll(".dcf-linebox").forEach((box) => {
      const draw = pending.get(box);
      if (draw) box.replaceChildren(draw(Math.max(260, box.clientWidth || 340)));
    });
  }
  const measure = document.createElement("canvas").getContext("2d");
  let arrowId = 0;
  const textW = (t, bold) => {
    measure.font = `${bold ? "650 11px" : "10.5px"} ${getComputedStyle(document.body).fontFamily}`;
    return measure.measureText(t).width;
  };
  function drawLine(width, { marks = [], band, band2, median, fmt, flagged }) {
    const PAD = 34, GAP = 8, ROW = 13;
    const vals = [...marks.map((m) => m.v), ...band || [], ...band2 || [], median].filter(isNum);
    if (!vals.length) {
      const none = d3.create("svg").attr("class", "dcf-line").attr("width", width).attr("height", 66).attr("role", "img");
      none.append("text").attr("x", 4).attr("y", 40).attr("class", "dcf-none").text("No numbers to compare yet.");
      return none.node();
    }
    let lo = d3.min(vals), hi = d3.max(vals);
    const span = hi - lo || Math.max(Math.abs(hi) * 0.2, 0.01);
    lo -= span * 0.12;
    hi += span * 0.12;
    const x = d3.scaleLinear([lo, hi], [PAD, width - PAD]).clamp(true);
    const bench = marks.filter((m) => m.kind === "bench" && isNum(m.v)).sort((a, b) => a.v - b.v);
    const ours = marks.filter((m) => m.kind === "ours" && isNum(m.v)), limits = marks.filter((m) => m.kind === "limit" && isNum(m.v));
    const taken = { up: [[], [], []], down: [[], [], []] }, arrows = { up: [], down: [] };
    const free = (side, r, a, b, cx) => taken[side][r].every(([c, d]) => b + GAP <= c || a >= d + GAP) && arrows[side].every(([ax, ar]) => ar <= r || ax < a - 3 || ax > b + 3) && (r === 0 || taken[side].slice(0, r).every((row2) => row2.every(([c, d]) => cx < c - 3 || cx > d + 3)));
    const UP = [["up", 0], ["down", 0], ["up", 1], ["down", 1], ["up", 2], ["down", 2]];
    const DOWN = [["down", 0], ["up", 0], ["down", 1], ["up", 1], ["down", 2], ["up", 2]];
    const keyed = ours.length > 1;
    const glyph = (m) => keyed ? m.shape === "diamond" ? "◆ " : "● " : "";
    const place = (m, kind) => {
      const text = `${kind === "ours" ? glyph(m) : ""}${m.label} ${fmt(m.v)}`, w = textW(text, kind === "ours"), cx = x(m.v);
      const tx = Math.min(Math.max(cx, w / 2 + 2), width - w / 2 - 2), a = tx - w / 2, b = tx + w / 2;
      const crossed = (sd, r) => taken[sd].slice(0, r).reduce((n, rw) => n + rw.filter(([c, d]) => cx >= c - 3 && cx <= d + 3).length, 0);
      const order = kind === "bench" ? UP : DOWN;
      const [side, row2] = order.find(([sd, r]) => free(sd, r, a, b, cx)) || order.filter(([sd, r]) => taken[sd][r].every(([c, d]) => b + GAP <= c || a >= d + GAP)).sort((p, q) => crossed(...p) - crossed(...q))[0] || order[4];
      taken[side][row2].push([a, b]);
      if (row2 > 0) arrows[side].push([cx, row2]);
      return { m, kind, text, cx, tx, side, row: row2 };
    };
    const labels = [...ours.map((m) => place(m, "ours")), ...limits.map((m) => place(m, "limit")), ...bench.map((m) => place(m, "bench"))];
    const nUp = Math.max(1, ...labels.filter((l) => l.side === "up").map((l) => l.row + 1));
    const nDown = Math.max(1, ...labels.filter((l) => l.side === "down").map((l) => l.row + 1));
    const Y = 20 + ROW * nUp, H = Y + 24 + ROW * (nDown - 1) + 7;
    const ty = (l) => l.side === "up" ? Y - 18 - ROW * l.row : Y + 24 + ROW * l.row;
    const svg = d3.create("svg").attr("class", "dcf-line").attr("width", width).attr("height", H).attr("role", "img");
    const arrow = `dcf-arrow-${++arrowId}`;
    svg.append("defs").append("marker").attr("id", arrow).attr("viewBox", "0 0 6 6").attr("refX", 5).attr("refY", 3).attr("markerWidth", 6).attr("markerHeight", 6).attr("orient", "auto-start-reverse").append("path").attr("class", "dcf-arrowhead").attr("d", "M0,0 L6,3 L0,6 z");
    svg.append("line").attr("class", "dcf-axis").attr("x1", PAD - 8).attr("x2", width - PAD + 8).attr("y1", Y).attr("y2", Y);
    if (band && band.every(isNum)) svg.append("rect").attr("class", "dcf-band").attr("x", x(band[0])).attr("width", Math.max(2, x(band[1]) - x(band[0]))).attr("y", Y - 7).attr("height", 14);
    if (band2 && band2.every(isNum)) svg.append("rect").attr("class", "dcf-band2").attr("x", x(band2[0])).attr("width", Math.max(2, x(band2[1]) - x(band2[0]))).attr("y", Y - 7).attr("height", 14);
    if (isNum(median)) svg.append("line").attr("class", "dcf-median").attr("x1", x(median)).attr("x2", x(median)).attr("y1", Y - 10).attr("y2", Y + 10);
    marks.filter((m) => m.kind === "peer" && isNum(m.v)).forEach((m) => svg.append("circle").attr("class", "dcf-peer").attr("cx", x(m.v)).attr("cy", Y).attr("r", 2.6));
    const group = /* @__PURE__ */ new Map();
    labels.filter((l) => l.kind === "limit").forEach((l) => {
      const g = svg.append("g").attr("class", "dcf-limitg");
      group.set(l, g);
      g.append("line").attr("class", "dcf-limit").attr("x1", l.cx).attr("x2", l.cx).attr("y1", Y - 14).attr("y2", Y + 14);
    });
    labels.filter((l) => l.kind === "bench").forEach((l) => {
      const g = svg.append("g").attr("class", "dcf-bench" + (l.m.shape === "ring" ? " ring" : ""));
      group.set(l, g);
      if (l.m.shape === "tick") g.append("line").attr("x1", l.cx).attr("x2", l.cx).attr("y1", Y - 8).attr("y2", Y + 8);
      else g.append("circle").attr("cx", l.cx).attr("cy", Y).attr("r", 4.5);
    });
    labels.filter((l) => l.kind === "ours").forEach((l) => {
      const alt = l.m.shape === "diamond";
      const g = svg.append("g").attr("class", "dcf-ours" + (alt ? " alt" : flagged ? " flagged" : ""));
      group.set(l, g);
      if (l.m.shape === "diamond") g.append("path").attr("d", d3.symbol(d3.symbolDiamond, 90)()).attr("transform", `translate(${l.cx},${Y})`);
      else g.append("circle").attr("cx", l.cx).attr("cy", Y).attr("r", 6);
    });
    const arrowsG = svg.append("g").attr("class", "dcf-arrows");
    labels.forEach((l) => {
      const y = ty(l);
      if (l.row > 0 || Math.abs(l.tx - l.cx) > 30)
        arrowsG.append("line").attr("class", "dcf-leader").attr("x1", l.cx).attr("x2", l.cx).attr("marker-end", `url(#${arrow})`).attr("y1", l.side === "up" ? y + 4 : y - 12).attr("y2", l.side === "up" ? Y - 8 : Y + 9);
    });
    labels.forEach((l) => {
      const y = ty(l), g = svg.append("g").attr("class", group.get(l).attr("class") + " dcf-label");
      const t = g.append("text").attr("class", l.kind === "limit" ? "dcf-limit-label" : null).attr("x", l.tx).attr("y", y).attr("text-anchor", "middle");
      const key = l.kind === "ours" ? glyph(l.m) : "";
      if (key) {
        t.append("tspan").attr("class", "dcf-key").text(key);
        t.append("tspan").text(l.text.slice(key.length));
      } else t.text(l.text);
    });
    return svg.node();
  }
  function row(ric, open) {
    const c = of(ric), b = S.byRic.get(ric)?.dcfb;
    const chip = (text, cls, title) => S.el("button", { class: "chip-num dcf-chip" + (cls ? " " + cls : ""), title, onclick: open, text });
    const lab = S.el("span", { class: "th-rlabel", title: "DCF assumptions: ours vs the market" }, S.el("b", { text: "DCF assumptions" }), S.el("span", { text: "ours vs market" }));
    const chips = [];
    if (!c.entered) chips.push(chip("Enter our DCF numbers →", "add", "Exit multiple, terminal growth, WACC, revenue growth, margins, FCFF: each is set against the market, consensus and its own history"));
    else if (!c.flags.length) chips.push(chip("✓ no challenges", "ok", "Every assumption sits inside its benchmarks"));
    c.flags.slice(0, 2).forEach((f) => chips.push(chip(`⚑ ${f.short}`, "warn", f.q)));
    if (c.flags.length > 2) chips.push(chip(`+${c.flags.length - 2} more`, "warn"));
    const g = c.growth;
    if (isNum(g.ours) || isNum(g.price)) chips.push(chip(`growth: price ${p1(g.price)} · ours ${p1(g.ours)}`, "", "EPS growth a year for 10 years that today's price, and our target price, need"));
    if (!b) chips.push(S.el("span", { class: "note", text: "benchmarks arrive with the next data update" }));
    return S.el("div", { class: "th-rrow dcf-row" }, lab, ...chips);
  }
  function panel(ric, ctx) {
    const s = S.byRic.get(ric), b = s?.dcfb || {}, m = meta(), c = of(ric), mg = c.merged;
    const flagsFor = (keys) => c.flags.filter((f) => keys.includes(f.field) || keys.includes(D.reasonField(f.field)));
    const srcText = (k) => {
      const e = mg[k];
      if (!e || e.src === null) return null;
      if (e.src === "sheet") return `from the cover sheet${e.at ? ", " + e.at : ""}`;
      return `Updated ${String(e.at || "").slice(0, 10)}${!e.by ? "" : /^imported\b/i.test(e.by) ? " · " + e.by : " by " + e.by}`;
    };
    const numInput = (k, kind, label) => {
      const v = D.val(mg, k), shown = isNum(v) ? kind === "pct" ? +(v * 100).toFixed(2) : +v.toFixed(2) : "";
      const inp = S.el("input", {
        type: "text",
        inputmode: "decimal",
        class: "dcf-in",
        value: String(shown),
        "aria-label": label,
        "data-fk": k,
        placeholder: "–",
        title: srcText(k) || "Not entered yet"
      });
      inp.addEventListener("change", () => {
        const t = inp.value.replace(/[%x,\s]/gi, "");
        if (t === "") return edit(ric, k, { value: null });
        const n = Number(t);
        if (!Number.isFinite(n)) {
          inp.classList.add("bad");
          return;
        }
        edit(ric, k, { value: kind === "pct" ? n / 100 : n });
      });
      return S.el("label", { class: "dcf-field" }, S.el("span", { text: label }), inp, S.el("i", { text: kind === "pct" ? "%" : kind === "x" ? "x" : "" }));
    };
    const card = (title, keys, reasonKey, body, legend, inputs) => {
      const fl = flagsFor(keys);
      return S.el(
        "div",
        { class: "dcf-card" + (fl.length ? " flagged" : "") },
        S.el(
          "div",
          { class: "dcf-card-head" },
          S.el("h4", { text: title }),
          fl.length ? S.el("span", { class: "dcf-flagcount", text: `⚑ ${fl.length}` }) : keys.some((k) => isNum(D.val(mg, k))) ? S.el("span", { class: "dcf-okmark", text: "✓" }) : null
        ),
        body,
        legend ? S.el("div", { class: "dcf-legend", text: legend }) : null,
        inputs ? S.el("div", { class: "dcf-inputs" }, ...inputs) : null,
        ...fl.map((f) => S.el("p", { class: "dcf-q", text: f.q })),
        srcText(reasonKey) || keys.map(srcText).find(Boolean) ? S.el("div", { class: "dcf-src", text: keys.map(srcText).find(Boolean) || srcText(reasonKey) }) : null
      );
    };
    function waccCard() {
      const coe = coeOnly(ric), u = buildUp(ric), what = coe ? "cost of equity" : "WACC", Name = coe ? "Cost of equity" : "WACC";
      const mine = D.val(mg, "wacc"), p2 = (x) => S.pct(x, 2), on = (t) => t ? String(t).slice(0, 10) : "an unknown date";
      const dots = `Small dots: the other ${coe ? "banks' and insurers' costs of equity" : "holdings' WACCs (banks and insurers are left out)"}.`;
      const marks = [
        ...peerWacc(ric, true).map((v) => ({ v, kind: "peer" })),
        u ? { v: u.value, label: "build-up", kind: "bench" } : { v: b.coe, label: "CAPM", kind: "bench" },
        { v: m.r, label: "market", kind: "bench", shape: "tick" },
        { v: mine, label: "ours", kind: "ours" }
      ];
      const open = S.wacc ? S.el("button", { class: "btn", "data-fk": "wacc-open", text: u ? "See the build-up" : "Build it up", onclick: () => S.wacc.open(ric) }) : null;
      let legend, use = null;
      if (u) {
        const x = u.b, q = S.wacc.rates(), value = Math.round(u.value * 1e4) / 1e4;
        legend = `Build-up: ${p2(u.value)} from ${u.peers} peers (Macro › WACC, saved ${on(u.saved?.at)}${u.saved?.by ? ` by ${u.saved.by}` : ""}), on the rates adopted ${on(q.at)}: risk-free ${p2(x.rf)}, ERP ${p2(x.erp)}. ${x.warnings.length ? `It has ${x.warnings.length} thing${x.warnings.length > 1 ? "s" : ""} to check. ` : ""}${dots}`;
        const now = (/* @__PURE__ */ new Date()).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
        const why2 = `${FROM_BUILD}, ${now}: ${p2(value)} from ${u.peers} peers. Beta ${x.beta.toFixed(2)}, risk-free ${p2(x.rf)}, ERP ${p2(x.erp)}` + (coe ? "." : `, cost of equity ${p2(x.coe)}, ${x.kd === null ? "no debt" : `debt ${p2(x.kdAfter)} after tax and ${p2(x.wd)} of value (${x.isTarget ? "target" : "current"} D/E)`}.`);
        if (!isNum(mine) || Math.abs(mine - value) > 1e-9) use = S.el("button", {
          class: "btn",
          "data-fk": "wacc-use",
          text: `Use this ${what} (${p2(value)})`,
          title: "Fills in the box so you can check it. Nothing is saved until you save.",
          onclick: () => {
            edit(ric, "wacc", { value, why: why2 });
            ctx.toast?.("ok", `Filled in ${p2(value)} from the build-up. Check it, then save.`);
          }
        });
      } else {
        const rf = m.capm_rf, erp = m.capm_erp, moved = Math.abs((m.rf ?? rf) - rf) > 5e-6 || Math.abs((m.erp ?? erp) - erp) > 5e-6;
        legend = `CAPM: risk-free ${p1(rf)} + beta ${isNum(b.beta) ? b.beta.toFixed(2) : "–"} × ERP ${p1(erp)}, as of the data update on ${S.data.meta.built || "an unknown date"}. ` + (moved ? `The fund has since adopted ${p1(m.rf)} and ${p1(m.erp)} (${on(m.rf_at)}), so CAPM will change with the next update. ` : "") + (coe ? "" : "It's a cost of equity, so a WACC is usually a little lower. A build-up gives a fairer comparison. ") + dots;
      }
      const c4 = card(
        u ? `${Name} vs its build-up` : coe ? "Cost of equity vs CAPM" : "WACC vs the stock's cost of equity",
        ["wacc"],
        "wacc",
        lineBox({ fmt: p1, flagged: flagsFor(["wacc"]).length > 0, marks }),
        legend,
        [numInput("wacc", "pct", Name), use, open].filter(Boolean)
      );
      const why = mg.wacc?.why || "";
      if (why.startsWith(FROM_BUILD)) c4.append(S.el("p", { class: "dcf-src", text: why }));
      return c4;
    }
    const cards = [];
    const g = c.growth, team = sheetOf(ric).team_tp;
    const fg = c.forecast, mname = { pbt: "pre-tax", ebit: "EBIT" };
    cards.push(card(
      "Growth: what the price needs vs what our target needs",
      ["growth_view"],
      "growth_view",
      S.el(
        "div",
        {},
        lineBox({ fmt: p1, flagged: flagsFor(["growth_view"]).length > 0, marks: [
          { v: g.price, label: "price needs", kind: "bench" },
          { v: g.cons, label: "consensus", kind: "bench", shape: "tick" },
          { v: g.ours, label: "our target needs", kind: "ours" },
          { v: fg?.g, label: "our forecasts", kind: "ours", shape: "diamond" }
        ] }),
        S.el("p", { class: "dcf-explain" }, S.el("span", { class: "dcf-key-alt", text: "◆ " }), fg ? `Our forecasts: the earnings growth your DCF gives over its ${fg.years} years, revenue ${p1(fg.rev)} a year` + (fg.key ? ` with the ${mname[fg.key]} margin going from ${p1(fg.now)} to ${p1(fg.end)}.` : " (no margin entered, so revenue only).") + " Well below what our target needs means the target isn't coming from these forecasts." : "Enter your revenue growth and margins to see the earnings growth your forecasts give.")
      ),
      `EPS growth a year for ${m.years || 10} years that today's price and our target need (the Screener's growth gap, at the fund's ${p1(m.r)} cost of equity). ` + (isNum(team) ? `Our target A$${team.toFixed(2)} exits at ${g.exitFrom === "ours" ? "your" : "the ASX 300 median"} P/E of ${x1(g.exit)}.` : "Our target needs a team target price on the cover sheet.")
    ));
    const basis = D.val(mg, "exit_basis") || "P/E", ex = b.exit?.[basis];
    const basisSel = S.el("select", { class: "dcf-basis", "aria-label": "Exit multiple basis", "data-fk": "exit_basis" }, ...D.BASES.map((x) => S.el("option", { value: x, text: x })));
    basisSel.value = basis;
    basisSel.addEventListener("change", () => edit(ric, "exit_basis", { value: basisSel.value }));
    const ie = c.exitImp, ieP = ie?.price, ieC = ie?.cons;
    const reverse = !ie ? isNum(team) ? "Enter your exit multiple and terminal value share to see the exit today's price needs (a reverse DCF)." : null : !ieP ? "Today's price for the reverse DCF arrives with the next data update." : ieP.below ? `Today's price (A$${ieP.at.toFixed(2)}) is below what your forecast years alone are worth: it needs no terminal value at all.` : `Price needs (dashed ring): the exit at which your DCF equals today's price (A$${ieP.at.toFixed(2)})${isNum(ieC?.exit) ? `; consensus TP needs: the same for the consensus target (A$${ieC.at.toFixed(2)})` : ""}. Both keep your forecasts, WACC and ${p1(ie.tv)} terminal share. The gap to ours is upside that rests on the exit.`;
    cards.push(card(
      "Exit multiple vs its own history",
      ["exit_basis", "exit_multiple"],
      "exit_multiple",
      S.el(
        "div",
        {},
        lineBox({ fmt: x1, flagged: flagsFor(["exit_multiple"]).length > 0, band: ex ? [ex.lo, ex.hi] : null, median: ex?.med, marks: [
          { v: ex?.now, label: "today", kind: "bench" },
          basis === "P/E" ? { v: m.exit_pe, label: "ASX 300", kind: "bench", shape: "tick" } : null,
          { v: ieP?.exit, label: "price needs", kind: "bench", shape: "ring" },
          { v: ieC?.exit, label: "consensus TP needs", kind: "bench", shape: "tick" },
          { v: D.val(mg, "exit_multiple"), label: "ours", kind: "ours" }
        ].filter(Boolean) }),
        reverse ? S.el("p", { class: "dcf-explain", text: reverse }) : null
      ),
      ex ? `Shaded: its ${ex.freq === "monthly" ? ex.trailing ? "5-year monthly trailing" : "5-year monthly forward" : "10-year yearly"} ${basis} range (5th to 95th percentile, ${x1(ex.lo)} to ${x1(ex.hi)}), | median ${x1(ex.med)}.${ex.src ? ` From ${ex.src} and month-end prices.` : ""}` : `No ${basis} history yet${basis === "P/E" ? "" : " (it arrives once the workbook pulls the EV multiples)"}.`,
      [S.el("label", { class: "dcf-field" }, S.el("span", { text: "Basis" }), basisSel), numInput("exit_multiple", "x", "Exit multiple")]
    ));
    const tg = b.tg || {}, cs = D.consistency(b, m, mg);
    const tband = m.terminal_band || [0.02, 0.03];
    cards.push(card(
      "Terminal growth vs fair numbers",
      ["terminal_g"],
      "terminal_g",
      lineBox({ fmt: p1, flagged: flagsFor(["terminal_g"]).length > 0, band: tband, marks: [
        { v: m.rf, label: "risk-free", kind: "bench", shape: "tick" },
        { v: m.terminal_g, label: "fund", kind: "bench", shape: "tick" },
        { v: D.val(mg, "terminal_g"), label: "ours", kind: "ours" }
      ] }),
      // fair numbers only: the WACC and consensus long-term EPS growth would stretch the scale (their questions still fire)
      `Shaded: the RBA's ${p1(tband[0])} to ${p1(tband[1])} inflation target. Ceiling: the fund's risk-free rate${isNum(m.rf) ? ` (${p1(m.rf)}, Macro › Rates${m.rf_at ? `, adopted ${m.rf_at.slice(0, 10)}` : ""})` : " (Macro › Rates)"}, a stand-in for the economy's long-run growth.` + (cs.gordon ? ` Your terminal growth implies an exit ${cs.gordon.basis} of ${x1(cs.gordon.implied)} (yours: ${x1(cs.gordon.ex)}).` : ""),
      [numInput("terminal_g", "pct", "Terminal growth")]
    ));
    cards.push(waccCard());
    const rv = b.rev || {};
    cards.push(card(
      "Revenue growth vs consensus",
      ["rev_cagr", "years"],
      "rev_cagr",
      lineBox({ fmt: p1, flagged: flagsFor(["rev_cagr"]).length > 0, marks: [
        { v: rv.cons1, label: "cons FY1", kind: "bench" },
        { v: rv.cons2, label: "cons FY2", kind: "bench" },
        { v: rv.hist5, label: "last 5y", kind: "bench", shape: "tick" },
        { v: D.val(mg, "rev_cagr"), label: "ours", kind: "ours" }
      ] }),
      "Ours: the average yearly revenue growth over your forecast years. Is the optimism in sales, or in margins?",
      [numInput("rev_cagr", "pct", "Revenue CAGR"), numInput("years", "n", "Forecast years")]
    ));
    for (const [key, name] of D.MARGINS) {
      const st = b.m?.[key];
      cards.push(card(
        `${name[0].toUpperCase() + name.slice(1)} vs mid-cycle`,
        [key + "_avg", key + "_term"],
        key + "_term",
        lineBox({
          fmt: p1,
          flagged: flagsFor([key + "_avg", key + "_term"]).length > 0,
          band: st ? [st.min, st.max] : null,
          band2: st ? [st.q1, st.q3] : null,
          median: st?.med,
          marks: [
            { v: st?.last, label: "latest", kind: "bench" },
            { v: st?.cons1, label: "cons FY1", kind: "bench", shape: "tick" },
            { v: D.val(mg, key + "_avg"), label: "avg", kind: "ours" },
            { v: D.val(mg, key + "_term"), label: "terminal", kind: "ours", shape: "diamond" }
          ]
        }),
        st ? `Shaded: the last ${st.n} years (${p1(st.min)} to ${p1(st.max)}), darker: the middle half, | the median (mid-cycle, ${p1(st.med)}).` : `No ${name} history yet${key === "ebit" ? "" : " (it arrives once the workbook pulls it)"}.`,
        [numInput(key + "_avg", "pct", "Forecast avg"), numInput(key + "_term", "pct", "Terminal")]
      ));
    }
    const fc = b.fcf;
    cards.push(card(
      "FCFF margin vs its cash history",
      ["fcff_avg", "fcff_term"],
      "fcff_term",
      lineBox({ fmt: p1, flagged: flagsFor(["fcff_avg", "fcff_term"]).length > 0, band: fc ? [fc.min, fc.max] : null, median: fc?.med, marks: [
        { v: fc?.last, label: "latest", kind: "bench" },
        { v: D.val(mg, "fcff_avg"), label: "avg", kind: "ours" },
        { v: D.val(mg, "fcff_term"), label: "terminal", kind: "ours", shape: "diamond" }
      ] }),
      (fc ? `Shaded: free cash flow ÷ revenue over the last ${fc.n} years. ` : "No free-cash-flow history yet (it arrives once the workbook pulls it). ") + (cs.reinvest ? `Your terminal FCFF leaves ${p1(cs.reinvest.rate)} of after-tax EBIT for reinvestment` + (isNum(cs.reinvest.ronic) ? `, so ${p1(cs.reinvest.tg)} growth needs a ${p1(cs.reinvest.ronic)} return on new capital` + (isNum(b.roic) ? ` (ROIC today ${p1(b.roic)}).` : ".") : ".") : ""),
      [numInput("fcff_avg", "pct", "Forecast avg"), numInput("fcff_term", "pct", "Terminal")]
    ));
    cards.push(card(
      "Terminal value share",
      ["tv_share"],
      "tv_share",
      lineBox({ fmt: p1, flagged: flagsFor(["tv_share"]).length > 0, band: [0, (m.flags || D.DEFAULT_FLAGS).tv_share_max], marks: [
        { v: 1, label: "all", kind: "bench", shape: "tick" },
        { v: D.val(mg, "tv_share"), label: "ours", kind: "ours" }
      ] }),
      `How much of your value comes after the forecast years. Shaded: up to ${p1((m.flags || D.DEFAULT_FLAGS).tv_share_max)}.`,
      [numInput("tv_share", "pct", "Terminal value share")]
    ));
    const dirty = unsaved(ric);
    const head = S.el(
      "div",
      { class: "th-cats-head dcf-head" },
      S.el(
        "div",
        {},
        S.el("h3", { text: `DCF assumptions: ${tickerOf(ric)}, ours vs the market` }),
        S.el("p", { class: "note", text: c.entered ? `${c.flags.length ? `${c.flags.length} challenge${c.flags.length > 1 ? "s" : ""}. ` : "No challenges. "}Each flag is a question you should be able to answer, not a rule.` : "Type your DCF's numbers (or fill the cover sheet's DCF Assumptions columns): each is set against the market, consensus and its own history." })
      ),
      S.el(
        "div",
        { class: "controls", style: "margin:0" },
        S.el("span", { class: "th-menu-status" + (dirty ? " unsaved" : ""), text: dirty ? "● Unsaved" : saved.updated?.[ric]?.at ? `Saved ${saved.updated[ric].at}` : "" }),
        dirty ? S.el("button", { class: "btn", text: "Discard", onclick: () => {
          if (confirm(`Discard your unsaved DCF changes for ${tickerOf(ric)}?`)) discard(ric);
        } }) : null,
        S.el("button", { class: "btn" + (dirty ? " primary" : ""), text: server === "cloud" ? "Save for the fund" : server ? "Save" : "Save (download)", onclick: () => save(ric, ctx.toast) }),
        ctx.close ? S.el("button", { class: "remove", text: "×", "aria-label": "Close", onclick: ctx.close }) : null
      )
    );
    return [head, S.el("div", { class: "dcf-grid" }, ...cards)];
  }
  function portfolio(held) {
    return (held || S.held()).map((s) => ({ s, c: of(s.ric) }));
  }
  S.dcfTile = function(held) {
    const rows = portfolio(held), withFlags = rows.filter((r) => r.c.flags.length);
    const none = rows.filter((r) => !r.c.entered).length, total = d3.sum(rows, (r) => r.c.flags.length);
    const worst = rows.flatMap((r) => r.c.flags.map((f) => ({ ...f, ric: r.s.ric, open: !r.c.merged[D.reasonField(f.field)]?.why }))).sort((a, b) => b.sev - a.sev).slice(0, 5);
    const go = (ric) => S.show("theses", tickerOf(ric) + "/dcf");
    return S.el(
      "div",
      { class: "tile ov-tile dcf-tile", role: "group", "aria-label": "Assumption challenges" },
      S.el("div", { class: "label", text: "Assumption challenges" }),
      S.el("div", { class: "value", text: String(withFlags.length) }),
      S.el("div", { class: "ov-chips" }, ...worst.map((f) => S.el("button", {
        class: "ov-chip dcf-ov-chip",
        title: f.q,
        onclick: () => go(f.ric),
        text: `⚑ ${tickerOf(f.ric)} · ${f.short}`
      }))),
      S.el("div", { class: "delta", text: rows.length ? `holdings with a DCF challenge · ${total} challenge${total === 1 ? "" : "s"} in all` + (none ? ` · ${none} with no DCF numbers yet` : "") : "no holdings" })
    );
  };
  S.dcfOverviewChart = function(box, width) {
    const rows = portfolio().map((r) => ({ ...r, g: r.c.growth })).filter((r) => isNum(r.g.price) || isNum(r.g.ours));
    const missing = portfolio().filter((r) => !isNum(r.c.growth.ours)).map((r) => tickerOf(r.s.ric));
    const W = Math.max(280, width || 420), wide = W >= 900, RH = wide ? 22 : 18, M = { l: 50, r: wide ? 190 : 16, t: wide ? 26 : 10, b: 42 };
    rows.sort((a, b) => (b.g.ours ?? b.g.price) - (b.g.price ?? 0) - ((a.g.ours ?? a.g.price) - (a.g.price ?? 0)));
    const H = M.t + M.b + Math.max(1, rows.length) * RH;
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("class", "dcf-ov").attr("role", "img").attr("aria-label", "EPS growth a year that each holding's price needs, against what our target price needs");
    if (!rows.length) {
      box.replaceChildren(S.el("p", { class: "note", text: "No growth data yet: it arrives with the next data update." }));
      return;
    }
    const vals = rows.flatMap((r) => [r.g.price, r.g.ours, r.g.cons]).filter(isNum);
    const lo = Math.max(-0.2, Math.min(-0.02, d3.min(vals))), hi = Math.min(0.4, Math.max(0.15, d3.max(vals)));
    const x = d3.scaleLinear([lo, hi], [M.l, W - M.r]).nice().clamp(true);
    const nt = wide ? 10 : 5;
    svg.append("g").selectAll("line").data(x.ticks(nt)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t - 6).attr("y2", H - M.b + 4);
    svg.append("g").selectAll("text").data(x.ticks(nt)).join("text").attr("class", "dcf-ov-tick").attr("x", x).attr("y", H - M.b + 18).attr("text-anchor", "middle").text((d) => `${Math.round(d * 100)}%`);
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 2).attr("text-anchor", "end").text("EPS growth a year, next 10 years →");
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("class", (d) => "dcf-ov-row" + (d.c.flags.length ? " flagged" : "")).attr("transform", (d, i) => `translate(0,${M.t + i * RH + RH / 2})`).style("cursor", "pointer").on("click", (e, d) => S.show("theses", tickerOf(d.s.ric) + "/dcf")).on("pointerenter", (e, d) => S.tip.show(
      e,
      `${tickerOf(d.s.ric)} · ${d.s.name}`,
      d.c.flags.length ? `${d.c.flags.length} challenge${d.c.flags.length > 1 ? "s" : ""}` : d.c.entered ? "no challenges" : "no DCF numbers yet",
      [["Price needs", p1(d.g.price)], ["Consensus", p1(d.g.cons)], ["Our target needs", p1(d.g.ours)], ...d.c.flags.slice(0, 3).map((f) => ["⚑", f.short])],
      "Click to open its DCF assumptions"
    )).on("pointerleave", () => S.tip.hide());
    g.append("rect").attr("class", (d, i) => "dcf-ov-hit" + (i % 2 ? " odd" : "")).attr("x", 0).attr("y", -RH / 2).attr("width", W).attr("height", RH);
    if (wide) {
      const cGap = W - M.r + 96, cFlag = W - 16;
      const pts = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pts`;
      svg.append("text").attr("class", "dcf-ov-key").attr("x", cGap).attr("y", M.t - 12).attr("text-anchor", "end").text("Ours − price");
      svg.append("text").attr("class", "dcf-ov-key").attr("x", cFlag).attr("y", M.t - 12).attr("text-anchor", "end").text("Challenges");
      g.append("text").attr("class", "dcf-ov-num").attr("x", cGap).attr("y", 4).attr("text-anchor", "end").text((d) => isNum(d.g.price) && isNum(d.g.ours) ? pts(d.g.ours - d.g.price) : "–");
      g.append("text").attr("class", (d) => "dcf-ov-num" + (d.c.flags.length ? " warn" : "")).attr("x", cFlag).attr("y", 4).attr("text-anchor", "end").text((d) => d.c.flags.length ? `⚑ ${d.c.flags.length}` : d.c.entered ? "✓" : "–").append("title").text((d) => d.c.flags.length ? d.c.flags.map((f) => "⚑ " + f.short).join("\n") : d.c.entered ? "No challenges" : "No DCF numbers entered yet");
    }
    g.append("text").attr("class", "dcf-ov-tk").attr("x", M.l - 8).attr("y", 4).attr("text-anchor", "end").text((d) => tickerOf(d.s.ric));
    g.filter((d) => isNum(d.g.price) && isNum(d.g.ours)).append("line").attr("class", "dcf-ov-gap").attr("x1", (d) => x(d.g.price)).attr("x2", (d) => x(d.g.ours)).attr("y1", 0).attr("y2", 0);
    g.filter((d) => isNum(d.g.cons)).append("line").attr("class", "dcf-ov-cons").attr("x1", (d) => x(d.g.cons)).attr("x2", (d) => x(d.g.cons)).attr("y1", -5).attr("y2", 5);
    g.filter((d) => isNum(d.g.price)).append("circle").attr("class", "dcf-ov-price").attr("cx", (d) => x(d.g.price)).attr("r", 4.2);
    g.filter((d) => isNum(d.g.ours)).append("circle").attr("class", "dcf-ov-ours").attr("cx", (d) => x(d.g.ours)).attr("r", 4.6);
    box.replaceChildren(svg.node(), missing.length ? S.el("p", { class: "note", text: `No target-implied growth yet (no team target or EPS data): ${missing.join(", ")}.` }) : null);
  };
  S.dcfOpenWorst = function() {
    const rows = portfolio().sort((a, b) => b.c.flags.length - a.c.flags.length || S.fundWeight(b.s.ric) - S.fundWeight(a.s.ric));
    if (rows.length) S.show("theses", tickerOf(rows[0].s.ric) + "/dcf");
  };
  S.dcfOverviewLegend = function() {
    const sym = (cls, d) => {
      const s = d3.create("svg").attr("width", 14).attr("height", 14).attr("aria-hidden", "true");
      s.append(d.tag).attr("class", cls).call((e) => Object.entries(d.attrs).forEach(([k, v]) => e.attr(k, v)));
      return s.node();
    };
    return S.el(
      "div",
      { class: "legend dcf-ov-legend" },
      S.el("span", { class: "key" }, sym("dcf-ov-price", { tag: "circle", attrs: { cx: 7, cy: 7, r: 4.2 } }), "Price needs"),
      S.el("span", { class: "key" }, sym("dcf-ov-ours", { tag: "circle", attrs: { cx: 7, cy: 7, r: 4.6 } }), "Our target needs"),
      S.el("span", { class: "key" }, sym("dcf-ov-cons", { tag: "line", attrs: { x1: 7, x2: 7, y1: 2, y2: 12 } }), "Consensus"),
      S.el("span", { class: "key" }, sym("dcf-ov-gap warn", { tag: "line", attrs: { x1: 1, x2: 13, y1: 7, y2: 7 } }), "Has a challenge")
    );
  };
  listeners.push(() => {
    if (S.current === "overview" && S.tabs.overview) S.tabs.overview.render();
  });
  S.dcf = { of, row, panel, layout, savedAt: (ric) => saved.updated?.[ric]?.at || null, edit, save, discard, unsaved, onChange: (f) => listeners.push(f), fetch: fetchLatest, refresh: notify };
  S.backend().then(() => fetchLatest());
  S.backend().then(() => S.ratesLatest ? S.ratesLatest() : null).then(() => notify()).catch(() => {
  });
})();
