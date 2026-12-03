(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-factors");
  const F = S.data.settings.style_factors, N = S.data.settings.style_names;
  const AQR_URL = "https://www.aqr.com/Insights/Datasets/Quality-Minus-Junk-Factors-Daily";
  const BAB_URL = "https://www.aqr.com/Insights/Datasets/Betting-Against-Beta-Equity-Factors-Daily";
  let factor = "QMJ";
  let units = "z";
  let distFactor = "QMJ";
  const beta = (f) => (s) => s.style?.beta?.[f];
  const benchBeta = (f) => S.exposure(beta(f)).benchmark;
  const activeBeta = (f) => {
    const b0 = benchBeta(f);
    return (s) => {
      const b = beta(f)(s);
      return S.isNum(b) ? b - b0 : NaN;
    };
  };
  function render() {
    const meta = S.data.meta;
    const hasBab = F.includes("BAB");
    const count = ["", "one", "two", "three", "four", "five", "six", "seven"][F.length] || String(F.length);
    const page = S.el("div", { class: "page" });
    page.append(
      S.el("h2", { text: "Factors" }),
      S.el("p", { class: "lead", text: "How each stock’s weekly returns move with the AQR style factors: the market, size (small minus big), value (cheap minus expensive), momentum (winners minus losers), quality (quality minus junk)" + (hasBab ? " and low beta (betting against beta: low-beta stocks minus high-beta ones)" : "") + ". Switch between comparing each holding with its sector peers (z) and with the ASX 300 (raw β): every chart and table below follows." }),
      // the QMJ file has five factors; BAB comes from AQR's second file when it was uploaded (the update refuses monthly versions)
      S.el(
        "p",
        { class: "note source" },
        "Source: AQR Capital Management, ",
        S.el("a", { href: AQR_URL, target: "_blank", rel: "noopener", text: "Quality Minus Junk: Factors, Daily ↗" }),
        " and ",
        S.el("a", { href: BAB_URL, target: "_blank", rel: "noopener", text: "Betting Against Beta: Equity Factors, Daily ↗" }),
        `. Market, size, value (AQR’s HML Devil), momentum and QMJ${hasBab ? ", plus BAB" : ""}, Australia series, published in US$ and converted here to A$ with AUD/USD. Used to ${fmtD(meta.style_window[1])}.` + (hasBab ? "" : " No Betting Against Beta file was uploaded, so there is no low-beta factor in this build.")
      ),
      S.howTo(
        `Each stock is regressed on the ${count} factors together over ${fmtD(meta.style_window[0])} to ${fmtD(meta.style_window[1])} (156 weeks, AQR data in A$, which arrives with a lag). Beta = how much the stock’s weekly return moves per 1% factor return.`,
        "Raw β tilts: portfolio beta (holding-weighted) minus ASX 300 beta (market-cap-weighted). +0.10 on Quality means the fund gains about 0.10% more than the index for every 1% QMJ return. Raw betas are not sector-adjusted, so sector bets show up here (e.g. a Materials overweight pulls Quality down).",
        "z vs sector: each beta compared with the average stock in the same sector. The tilt is their holding-weighted average, so it shows stock selection within sectors, with sector bets taken out; 0 is the sector average, not the index. That is why the two views can differ.",
        "p-value: how often an exposure this large would show up by chance if the stock had no real exposure. Below 0.05 = a clear relationship; above 0.10 = it could be noise."
      )
    );
    const isZ = units === "z";
    page.append(S.el(
      "div",
      { class: "units-bar" },
      S.el("span", { class: "units-label", text: "Show as" }),
      S.el("div", { class: "seg", role: "group", "aria-label": "Units for the whole tab" }, ...[["z", "z vs sector"], ["beta", "Raw β"]].map(([v, t]) => S.el("button", { "aria-pressed": String(v === units), text: t, onclick: () => {
        if (units !== v) {
          units = v;
          render();
        }
      } }))),
      S.el("span", { class: "note", text: isZ ? "Each holding against its own sector peers, so sector bets drop out (as on the Quality tab)." : "The actual betas against the ASX 300, sector bets included." })
    ));
    const left = S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: isZ ? "Portfolio style tilts vs sector peers" : "Portfolio style tilts vs ASX 300" }),
      S.el("p", { class: "sub", text: isZ ? "Each factor: our holdings' weighted z-score against their sector peers (0 = sector average). Click one to see which holdings create it." : "Each factor: the portfolio's beta minus the ASX 300's. Click one to see which holdings create it." })
    );
    const barBox = S.el("div");
    left.append(barBox);
    const right = S.el("div", { class: "card" });
    page.append(S.el("div", { class: "grid-2" }, left, right));
    const tableCard = S.el("div", { class: "card" });
    const distCard = S.el("div", { class: "card" });
    const residCard = S.residualsCard?.();
    page.append(tableCard, distCard, ...residCard ? [residCard] : []);
    panel.replaceChildren(page);
    drawContrib(right);
    drawTilts(barBox, right);
    drawTable(tableCard);
    drawDistribution(distCard);
    residCard?._draw();
  }
  const ALL = "__all";
  let distSector = null;
  function drawDistribution(card) {
    const isZ = units === "z";
    const val = (s) => isZ ? S.styleZ(s, distFactor) : s.style?.beta?.[distFactor];
    const held = S.held(), heldSet = new Set(held.map((s) => s.ric));
    const sectors = [...new Set(S.data.universe.map((s) => s.sector).filter(Boolean))].sort();
    if (distSector == null) {
      const biggest = [...held].sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric))[0];
      distSector = biggest?.sector || ALL;
    }
    const select = (label, opts, cur, pick) => S.el(
      "label",
      { class: "slider" },
      label,
      S.el(
        "select",
        { "aria-label": label, onchange: (e) => {
          pick(e.target.value);
          drawDistribution(card);
        } },
        ...opts.map(([v, t]) => S.el("option", { value: v, text: t, selected: v === cur }))
      )
    );
    const box = S.el("div"), note = S.el("p", { class: "note" });
    card.replaceChildren(
      S.el("h3", { text: "Where our holdings sit in their sector" }),
      S.el("p", { class: "sub", text: "The spread of every ASX 300 stock in the sector you pick: bars count the stocks in each range, the curve smooths them, the dashed line is the sector's median, and blue markers are our holdings. Hover for the numbers; click a holding for its page." }),
      S.el(
        "div",
        { class: "controls dist-controls" },
        select("Factor", F.map((f) => [f, N[f]]), distFactor, (v) => {
          distFactor = v;
        }),
        select("Sector", [[ALL, "All ASX 300"], ...sectors.map((sec) => [sec, sec])], distSector, (v) => {
          distSector = v;
        })
      ),
      box,
      note
    );
    const pts = S.data.universe.filter((s) => (distSector === ALL || s.sector === distSector) && S.isNum(val(s)));
    if (pts.length < 3) {
      box.replaceChildren(S.el("p", { class: "empty", text: "Too few stocks with this factor in this sector to draw." }));
      note.textContent = "";
      return;
    }
    const vals = pts.map(val).sort(d3.ascending);
    const [lo0, hi0] = isZ ? [-3, 3] : [d3.quantile(vals, 0.01), d3.quantile(vals, 0.99)];
    const pad = (hi0 - lo0) * 0.05 || 0.5, lo = lo0 - pad, hi = hi0 + pad;
    const clip = (v) => Math.max(lo, Math.min(hi, v));
    const W = Math.max(480, box.clientWidth || card.clientWidth - 32);
    const M = { l: 44, r: 20, t: 34 }, PLOT_H = 230, ROW_H = 18;
    const x = d3.scaleLinear([lo, hi], [M.l, W - M.r]);
    const PB = M.t + PLOT_H;
    const ours = pts.filter((s) => heldSet.has(s.ric)).sort((a, b) => val(a) - val(b));
    const rowEnd = [];
    const stripRow = new Map(ours.map((s) => {
      const px = x(clip(val(s))), w = 12 + s.ticker.length * 7;
      let row = rowEnd.findIndex((end) => px - 6 > end);
      if (row < 0) {
        row = rowEnd.length;
        rowEnd.push(-Infinity);
      }
      rowEnd[row] = px + w;
      return [s.ric, row];
    }));
    const STRIP_TOP = PB + 34, rows = Math.max(1, rowEnd.length);
    const H = STRIP_TOP + rows * ROW_H + 18;
    const step = (hi - lo) / 24;
    const bins = d3.bin().domain([lo, hi]).thresholds(d3.range(1, 24).map((k) => lo + k * step))(vals.map(clip));
    const bw = step;
    const n = vals.length, sd = d3.deviation(vals) || 1, iqr = d3.quantile(vals, 0.75) - d3.quantile(vals, 0.25);
    const h = 1.06 * Math.min(sd, iqr / 1.34 || sd) * Math.pow(n, -0.2) || 0.3;
    const xs = d3.range(lo, hi + 1e-9, (hi - lo) / 160);
    const dens = xs.map((t) => [t, n * bw * d3.mean(vals, (v) => Math.exp(-0.5 * ((t - v) / h) ** 2)) / (h * Math.sqrt(2 * Math.PI))]);
    const yMax = Math.max(d3.max(bins, (b) => b.length), d3.max(dens, (d) => d[1])) * 1.08;
    const y = d3.scaleLinear([0, yMax], [PB, M.t]);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `Distribution of ${N[distFactor]} ${isZ ? "z-scores" : "betas"} for ${distSector === ALL ? "the ASX 300" : distSector}, with our holdings marked`);
    svg.append("g").selectAll("line").data(y.ticks(4)).join("line").attr("class", "gridline").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
    svg.append("g").selectAll("text").data(y.ticks(4).filter(Number.isInteger)).join("text").attr("class", "tick").attr("x", M.l - 8).attr("y", (d) => y(d) + 4).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text((d) => d);
    svg.append("g").selectAll("text").data(x.ticks(8)).join("text").attr("class", "tick").attr("x", x).attr("y", PB + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 1));
    svg.append("text").attr("class", "axis-title").attr("x", W - M.r).attr("y", H - 4).attr("text-anchor", "end").text(isZ ? `${N[distFactor]}: z vs sector →` : `${N[distFactor]}: raw β →`);
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${PB}) rotate(-90)`).attr("text-anchor", "start").text("Stocks →");
    svg.append("text").attr("class", "axis-title").attr("x", M.l - 8).attr("y", STRIP_TOP + 4).attr("text-anchor", "end").text("Ours");
    svg.append("g").selectAll("rect").data(bins).join("rect").attr("x", (b) => x(b.x0) + 1).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 2)).attr("y", (b) => y(b.length)).attr("height", (b) => y(0) - y(b.length)).attr("rx", 1.5).attr("fill", "#5a5955").attr("fill-opacity", 0.6).on("pointerenter", (e, b) => {
      const ours2 = held.filter((s) => heldSet.has(s.ric) && pts.includes(s) && clip(val(s)) >= b.x0 && clip(val(s)) < b.x1).map((s) => s.ticker);
      S.tip.show(e, `${S.fmt(b.x0, 2)} to ${S.fmt(b.x1, 2)}`, null, [["Stocks", String(b.length)], ["Ours", ours2.join(", ") || "none"]]);
    }).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide);
    svg.append("line").attr("class", "zero-line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(0)).attr("y2", y(0));
    svg.append("path").attr("d", d3.line().x((d) => x(d[0])).y((d) => y(d[1])).curve(d3.curveBasis)(dens)).attr("fill", "none").attr("stroke", "#c3c2b7").attr("stroke-width", 2).attr("pointer-events", "none");
    const med = d3.median(vals);
    svg.append("line").attr("x1", x(clip(med))).attr("x2", x(clip(med))).attr("y1", M.t - 4).attr("y2", y(0)).attr("stroke", "#f0efec").attr("stroke-opacity", 0.6).attr("stroke-width", 1.5).attr("stroke-dasharray", "4 4");
    const mean = d3.mean(vals), meanLeft = mean < med;
    svg.append("line").attr("x1", x(clip(mean))).attr("x2", x(clip(mean))).attr("y1", M.t + 14).attr("y2", y(0)).attr("stroke", "#fab219").attr("stroke-opacity", 0.8).attr("stroke-width", 1.5);
    svg.append("text").attr("x", x(clip(med)) + (meanLeft ? 4 : -4)).attr("y", M.t + 8).attr("text-anchor", meanLeft ? "start" : "end").attr("font-size", 10.5).attr("fill", "#c3c2b7").text(`median ${S.fmt(med)}`);
    svg.append("text").attr("x", x(clip(mean)) + (meanLeft ? -4 : 4)).attr("y", M.t + 22).attr("text-anchor", meanLeft ? "end" : "start").attr("font-size", 10.5).attr("fill", "#fab219").text(`mean ${S.fmt(mean)}`);
    const guide = svg.append("line").attr("y1", M.t).attr("y2", PB).attr("stroke", "#3987e5").attr("stroke-width", 2).attr("opacity", 0).attr("pointer-events", "none");
    const tip = (e, s) => S.tip.show(e, s.ticker, s.name, [
      ["z vs sector", S.fmt(S.styleZ(s, distFactor))],
      ["Raw β", S.fmt(s.style?.beta?.[distFactor])],
      ["p-value", S.fmt(s.style?.p?.[distFactor], 2, false)],
      ["Weight", S.pct(S.fundWeight(s.ric), 1)],
      ["Stocks below it", `${pts.filter((o) => val(o) < val(s)).length} of ${pts.length}`]
    ], S.STOCK_HINT);
    const hg = svg.append("g").selectAll("g").data(ours).join("g").attr("class", "clickable").on("pointerenter", (e, s) => {
      const px = x(clip(val(s)));
      guide.attr("x1", px).attr("x2", px).attr("opacity", 0.9);
      tip(e, s);
    }).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", () => {
      guide.attr("opacity", 0);
      S.tip.hide();
    }).on("click", (e, s) => S.openStock(s.ric));
    hg.each(function(s) {
      const px = x(clip(val(s))), ry = STRIP_TOP + stripRow.get(s.ric) * ROW_H, g = d3.select(this);
      g.append("line").attr("x1", px).attr("x2", px).attr("y1", PB).attr("y2", PB + 6).attr("stroke", "#3987e5").attr("stroke-width", 2);
      g.append("line").attr("x1", px).attr("x2", px).attr("y1", PB + 6).attr("y2", ry).attr("stroke", "#3987e5").attr("stroke-opacity", 0.25);
      g.append("rect").attr("x", px - 6).attr("y", ry - 8).attr("width", 14 + s.ticker.length * 7).attr("height", 16).attr("fill", "transparent");
      g.append("circle").attr("cx", px).attr("cy", ry).attr("r", 4.5).attr("fill", "#3987e5").attr("stroke", "#151615").attr("stroke-width", 1.5);
      g.append("text").attr("class", "dist-label").attr("x", px + 7).attr("y", ry + 4).text(s.ticker);
    });
    box.replaceChildren(svg.node());
    note.replaceChildren(
      `${pts.length} stocks${distSector === ALL ? " in the ASX 300" : ` in ${distSector}`}, ${ours.length} of them ours. ` + (isZ ? "z vs sector compares each stock with the average stock in its own sector, so 0 is the sector average. " : "A raw beta is how much the stock's weekly return moves per 1% factor return. ") + (vals.some((v) => v < lo || v > hi) ? "A few extreme values are drawn at the edges." : ""),
      ...skewNote(pts, val, mean, med)
    );
  }
  function skewNote(pts, val, mean, med) {
    const vals = pts.map(val), sd = d3.deviation(vals);
    if (!sd || vals.length < 10) return [];
    const skew = d3.mean(vals, (v) => ((v - mean) / sd) ** 3);
    if (Math.abs(skew) < 1) return [];
    const left = skew < 0, edge = left ? med - 1.5 * sd : med + 1.5 * sd;
    const tail = pts.filter((s) => left ? val(s) < edge : val(s) > edge);
    const bySector = d3.rollups(tail, (g) => g.length, (s) => s.sector || "Other").sort((a, b) => b[1] - a[1]);
    const top = bySector.slice(0, 2).map(([sec, k]) => `${sec} (${k})`).join(" and ");
    return [S.el(
      "span",
      { class: "skew-note" },
      S.el("b", { text: `Skewed to the ${left ? "left" : "right"}: ` }),
      `the mean (${S.fmt(mean)}) is ${left ? "below" : "above"} the median (${S.fmt(med)}) because of a long tail: ${tail.length} stocks ${left ? "below" : "above"} ${S.fmt(edge)}` + (top ? `, mostly ${top}` : "") + "."
    )];
  }
  function downloadBetas() {
    const esc = (v) => {
      const t = v == null || typeof v === "number" && !Number.isFinite(v) ? "" : String(v);
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const num = (v, d = 4) => S.isNum(v) ? v.toFixed(d) : "";
    const win = S.data.meta.style_window || [];
    const short = (f) => N[f].replace(/ beta$/i, "");
    const head = [
      "Ticker",
      "RIC",
      "Company",
      "Sector",
      "Held",
      "Fund weight (%)",
      ...F.flatMap((f) => [`${short(f)} beta`, `${short(f)} p-value`, `${short(f)} z vs sector`]),
      "R²",
      "Window start",
      "Window end"
    ];
    const rows = S.data.universe.filter((s) => s.style?.beta).sort((a2, b) => a2.ticker.localeCompare(b.ticker)).map((s) => [
      s.ticker,
      s.ric,
      s.name,
      s.sector,
      S.isHeld(s.ric) ? "yes" : "no",
      S.isHeld(s.ric) ? num(S.fundWeight(s.ric) * 100, 2) : "",
      ...F.flatMap((f) => [num(s.style.beta?.[f]), num(s.style.p?.[f]), num(s.style.z?.[f])]),
      num(s.style.r2),
      win[0] || "",
      win[1] || ""
    ]);
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
    const a = S.el("a", {
      href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })),
      download: `style-betas-${(win[1] || "").slice(0, 10) || "latest"}.csv`
    });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
  }
  const DIM = {
    z: { key: "smifdemo.factors.dim.z", def: 1, max: 3, step: 0.1 },
    beta: { key: "smifdemo.factors.dim.beta", def: 0.4, max: 1.5, step: 0.05 }
  };
  const dimCut = Object.fromEntries(Object.entries(DIM).map(([u, d]) => {
    let v = NaN;
    try {
      v = parseFloat(localStorage.getItem(d.key));
    } catch {
    }
    return [u, Number.isFinite(v) && v >= 0 && v <= d.max ? v : d.def];
  }));
  function drawTable(card) {
    const isBeta = units === "beta";
    const D = DIM[units];
    const value = (s, f) => isBeta ? s.style?.beta?.[f] : S.styleZ(s, f);
    const dimmed = (s, f) => {
      const v = value(s, f);
      return S.isNum(v) && Math.abs(v) < dimCut[units];
    };
    const toggle = S.el(
      "div",
      { class: "dist-controls", style: "margin:2px 0 10px" },
      S.el("button", {
        class: "chip",
        text: "Download raw betas (CSV)",
        onclick: downloadBetas,
        title: "Every ASX 300 stock: raw beta, p-value and z vs sector for each factor, R² and the regression window"
      })
    );
    const tb = S.el("div", { style: "overflow-x:auto" });
    const dp = D.step < 0.1 ? 2 : 1;
    const dimText = () => `Dimmed = between −${dimCut[units].toFixed(dp)} and +${dimCut[units].toFixed(dp)}` + (isBeta ? " (raw β), so only the larger betas stand out. " : ", so only the strong exposures stand out. ");
    const dimNote = S.el("span", { text: dimText() });
    const readout = S.el("b", { text: `±${dimCut[units].toFixed(dp)}`, style: "min-width:3.2em;display:inline-block" });
    const slider = S.el("input", {
      type: "range",
      min: 0,
      max: D.max,
      step: D.step,
      value: dimCut[units],
      "aria-label": isBeta ? "Dim raw betas inside plus or minus this value" : "Dim z-scores inside plus or minus this value"
    });
    const reset = S.el("button", { class: "chip", text: "Reset", title: `Back to ±${D.def}`, onclick: () => {
      slider.value = D.def;
      setDim(D.def);
    } });
    function setDim(v) {
      dimCut[units] = +v;
      try {
        localStorage.setItem(D.key, String(dimCut[units]));
      } catch {
      }
      readout.textContent = `±${dimCut[units].toFixed(dp)}`;
      dimNote.textContent = dimText();
      applyDim();
    }
    slider.addEventListener("input", () => setDim(slider.value));
    const dimBar = S.el(
      "div",
      { class: "dist-controls", style: "margin:2px 0 10px;align-items:center;gap:10px" },
      S.el("span", { class: "units-label", text: isBeta ? "Dim raw β inside" : "Dim z inside" }),
      slider,
      readout,
      reset
    );
    card.replaceChildren(
      S.el("h3", { text: isBeta ? "Holdings: raw style betas" : "Holdings ranked vs sector peers: style z-scores" }),
      S.el(
        "p",
        { class: "sub" },
        isBeta ? "β = how much the stock’s weekly return moves per 1% factor return. Colour = β minus the ASX 300 β (blue above the index, red below). " : "z = the stock’s beta vs the average stock in its sector (+1 = one standard deviation more exposed). ",
        dimNote,
        "Bold = statistically clear (p < 0.05). Hover a cell for " + (isBeta ? "the z-score" : "the raw beta") + "; click a row for the full profile."
      ),
      dimBar,
      toggle,
      tb
    );
    const cols = F.map((f) => {
      const b0 = benchBeta(f);
      return isBeta ? {
        label: N[f],
        get: beta(f),
        format: (v) => S.fmt(v),
        shade: (v) => v - b0,
        span: 1,
        bold: (s) => s.style?.p?.[f] < 0.05,
        faded: (s) => dimmed(s, f),
        title: `${N[f]}: raw beta (ASX 300 ${S.fmt(b0)}). Click to sort.`
      } : {
        label: N[f],
        get: (s) => S.styleZ(s, f),
        format: (v) => S.fmt(v),
        bold: (s) => s.style?.p?.[f] < 0.05,
        faded: (s) => dimmed(s, f),
        title: `${N[f]}: z-score vs sector peers. Click to rank by it.`
      };
    });
    cols.push({ label: "R²", get: (s) => s.style?.r2, format: (v) => S.fmt(v, 2, false), color: false });
    S.heatTable(tb, cols, S.held(), {
      sortCol: 4,
      footer: isBeta ? [{ label: "Portfolio", get: (c) => S.exposure(c.get).portfolio }, { label: "ASX 300", get: (c) => S.exposure(c.get).benchmark }] : []
    });
    const rowsOf = () => [...tb.querySelectorAll("tbody tr")].map((tr) => [tr, S.held().find((x) => x.ticker === tr.firstChild?.firstChild?.textContent)]).filter(([, s]) => s);
    function applyDim() {
      rowsOf().forEach(([tr, s]) => [...tr.children].slice(1, 1 + F.length).forEach((td, i) => {
        td.style.opacity = dimmed(s, F[i]) ? ".32" : "";
      }));
    }
    const hovers = () => rowsOf().forEach(([tr, s]) => [...tr.children].slice(1, 1 + F.length).forEach((td, i) => td.title = (isBeta ? `z vs sector ${S.fmt(S.styleZ(s, F[i]))}` : `β ${S.fmt(s.style?.beta?.[F[i]])}`) + ` · p ${S.fmt(s.style?.p?.[F[i]], 2, false)}`));
    hovers();
    tb.addEventListener("click", (e) => {
      if (e.target.closest("thead")) hovers();
    });
  }
  const fmtD = (d) => d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
  const MEANING = {
    Market: ["moves more than the market", "moves less than the market (more defensive)"],
    SMB: ["leans to smaller companies", "leans to larger companies"],
    HML: ["leans to cheaper (value) stocks", "leans to pricier (growth) stocks"],
    UMD: ["leans to recent winners", "leans away from recent winners"],
    QMJ: ["leans to higher-quality companies", "leans to lower-quality companies"],
    BAB: ["moves like low-beta (defensive) stocks", "moves like high-beta stocks"]
  };
  const sameFor = () => units === "z" ? 0.1 : 0.03;
  const Z_MEANING = {
    Market: ["more market-sensitive than their sector peers", "less market-sensitive than their sector peers"],
    SMB: ["more like small caps than their sector peers", "more like large caps than their sector peers"],
    HML: ["more value-like than their sector peers", "more growth-like than their sector peers"],
    UMD: ["more like recent winners than their sector peers", "less like recent winners than their sector peers"],
    QMJ: ["higher quality than their sector peers", "lower quality than their sector peers"],
    BAB: ["more like low-beta stocks than their sector peers", "more like high-beta stocks than their sector peers"]
  };
  const meaning = (f, v) => !S.isNum(v) ? "no data" : Math.abs(v) < sameFor() ? units === "z" ? "about the same as their sector peers" : "about the same as the index" : ((units === "z" ? Z_MEANING : MEANING)[f] || ["", ""])[v > 0 ? 0 : 1];
  const zOf = (f) => (s) => S.styleZ(s, f);
  function drawTilts(box, contribBox) {
    const isZ = units === "z";
    const rows = F.map((f) => {
      const e = S.exposure(isZ ? zOf(f) : beta(f)), v = isZ ? e.portfolio : e.portfolio - e.benchmark;
      return { key: f, label: N[f], value: v, meaning: meaning(f, v), e };
    });
    S.lollipops(box, rows, {
      selected: factor,
      same: sameFor(),
      span: isZ ? 0.6 : 0.2,
      label: isZ ? "Our holdings' style z-scores against their sector peers" : "The portfolio's tilt on each style factor against the ASX 300",
      matchHeight: contribBox.querySelector("svg")?.getBoundingClientRect().height,
      // end level with the card beside it
      tip: (d) => isZ ? [["Holdings' weighted z", S.fmt(d.value)], ["0 means", "the average stock in each holding's sector"]] : [["Portfolio β", S.fmt(d.e.portfolio)], ["ASX 300 β", S.fmt(d.e.benchmark)], ["Tilt (difference)", S.fmt(d.value)]],
      onPick: (f) => {
        factor = f;
        drawContrib(contribBox);
        drawTilts(box, contribBox);
      }
    });
  }
  function drawContrib(box) {
    const isZ = units === "z", b0 = benchBeta(factor);
    const rows = S.contributions(isZ ? zOf(factor) : activeBeta(factor));
    const chart = S.el("div");
    box.replaceChildren(
      S.el("h3", { text: `Who creates the ${N[factor].toLowerCase().replace("qmj", "QMJ").replace("bab", "BAB")} tilt` }),
      S.el("p", { class: "sub", text: isZ ? "Weight × the holding's z against its sector peers; the bars add up to the tilt." : `Weight × (holding β − ASX 300 β of ${S.fmt(b0)}); the bars add up to the tilt.` }),
      chart
    );
    S.hbars(
      chart,
      rows.map((d) => ({
        label: d.s.ticker,
        value: d.c,
        ric: d.s.ric,
        sub: d.s.name,
        tip: [
          ["Contribution", S.fmt(d.c, 3)],
          ["z vs sector", S.fmt(S.styleZ(d.s, factor))],
          ["β", S.fmt(d.s.style.beta[factor])],
          ["β − ASX 300", S.fmt(d.s.style.beta[factor] - b0)],
          ["p-value", S.fmt(d.s.style.p[factor], 2, false)],
          ["Weight in sleeve", S.pct(d.w, 1)]
        ]
      })),
      { format: (v) => S.fmt(v, 3) }
    );
  }
  S.register("factors", render);
})();
