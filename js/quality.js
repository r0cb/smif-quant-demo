(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-quality");
  let measure = "Extended Q";
  const MEASURES = () => [...S.pillars, "Extended Q", "Core Q"];
  const getter = (m) => (s) => S.q(s, m);
  function equationCard() {
    const st = S.data.settings, P = st.pillars || {}, dir = st.pillar_directions || {};
    const [lo, hi] = st.quality_winsor || [0.05, 0.95], peers = st.min_peers || 6, years = st.min_roe_years || 3;
    const bankOut = new Set(st.bank_excluded || [
      "EBIT margin",
      "ROIC",
      "CFO / EBITDA",
      "Accruals",
      "CFO / Net income",
      "Debt / Equity",
      "Net debt / EBITDA",
      "Interest cover"
    ]);
    const el = S.el, names = Object.keys(P);
    const frac = (n, d) => el("span", { class: "frac", "aria-label": `${n} over ${d}` }, el("span", { text: n }), el("span", { text: d }));
    const op = (t) => el("span", { class: "eq-op", text: t });
    const v = (t, sub) => el("span", { class: "eq-v" }, t, sub ? el("sub", { text: sub }) : null);
    const z = (m) => el(
      "span",
      { class: "eq-z" },
      el("i", { text: "z" }),
      "(",
      el("span", { class: "eq-m", text: m }),
      dir[names.find((p) => P[p].includes(m))]?.[m] < 0 ? el("span", { class: "eq-down", title: "lower is better: flipped before scoring", text: "↓" }) : null,
      ")"
    );
    const zsum = (parts) => parts.flatMap(([m, d], j) => [j ? op("+") : null, d > 1 ? frac(1, d) : null, z(m)]).filter(Boolean);
    const equal = (ms) => ms.map((m) => [m, ms.length]);
    const term = (k) => el(
      "div",
      { class: "eq-term" },
      el(
        "div",
        { class: "eq-head" },
        el("div", { class: "eq-top" }, frac(1, names.length), el("span", { class: "eq-pillar", text: k })),
        el("div", { class: "eq-brace", "aria-hidden": "true" })
      ),
      el("div", { class: "eq-note" }, ...zsum(equal(P[k])))
    );
    const bankPillars = names.map((k) => P[k].filter((m) => !bankOut.has(m))).filter((ms) => ms.length);
    const bankParts = bankPillars.flatMap((ms) => ms.map((m) => [m, bankPillars.length * ms.length]));
    const where = (sym, text) => el("div", { class: "eq-where" }, el("span", { class: "eq-wsym" }, ...sym), el("span", { text }));
    return el(
      "div",
      { class: "card eq-card" },
      el("h3", { text: "How Extended Q is calculated" }),
      el(
        "div",
        { class: "eq-line", role: "math", "aria-label": `Extended Q equals the average of the ${names.length} pillars` },
        el("div", { class: "eq-lhs" }, el("span", { class: "eq-pillar big", text: "Extended Q" }), op("=")),
        ...names.flatMap((k, i) => [i ? el("div", { class: "eq-plus" }, op("+")) : null, term(k)]).filter(Boolean)
      ),
      // a clear break: the z formula below defines each z(...) above; it is not a second line of the same equation
      el("div", { class: "eq-divider", text: "where each z above is calculated as:" }),
      el(
        "div",
        { class: "eq-line eq-zline", role: "math", "aria-label": "z equals x minus the peer mean, over the peer standard deviation" },
        el("div", { class: "eq-lhs" }, el("span", { class: "eq-z big" }, el("i", { text: "z" }), "(metric)"), op("=")),
        el("span", { class: "frac big" }, el("span", {}, v("x"), op("−"), v("x̄", "peers")), el("span", {}, v("σ", "peers"))),
        el(
          "div",
          { class: "eq-wheres" },
          where([v("x")], `the stock’s value of the metric, clipped to its peers’ ${Math.round(lo * 100)}th to ${Math.round(hi * 100)}th percentile so one outlier can’t dominate. ↓ marks a metric where lower is better: it is multiplied by −1 first, so a high z is always good.`),
          where([v("x̄", "peers"), ", ", v("σ", "peers")], `the average and standard deviation of that metric across the stock’s peers: its GICS industry group when the group has at least ${peers} ASX 300 names, otherwise its SMIF sector.`)
        )
      ),
      el(
        "ul",
        { class: "eq-rules" },
        el("li", { text: `0 is an average stock in its peer group and +1 is one standard deviation better. Each pillar counts equally (1/${names.length}), and each metric equally within its pillar.` }),
        el("li", { text: "Missing data is left out, never counted as 0: a pillar averages the metrics the stock has, and Extended Q averages the pillars it has, so the others share the weight." }),
        P.Stability ? el("li", { text: `ROE volatility is the standard deviation of the last five years of ROE (at least ${years} years needed).` }) : null,
        el(
          "li",
          {},
          "Banks and diversified financials: leverage, cash-flow and EBITDA measures don’t apply to lenders, so only ",
          bankParts.map(([m]) => m).join(" and "),
          " count. Their Extended Q is ",
          el("span", { class: "eq-inline" }, ...zsum(bankParts)),
          "."
        )
      )
    );
  }
  const section = (title, line, ...content) => S.el(
    "section",
    { class: "q-section", "data-title": title },
    S.el("h3", { class: "q-section-title", text: title }),
    line ? S.el("p", { class: "sub", text: line }) : null,
    ...content
  );
  function jumpLine(page, title, text) {
    const go = (e) => {
      e.preventDefault();
      const sec = [...page.querySelectorAll(".q-section")].find((s) => s.dataset.title === title);
      if (sec) sec.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    };
    return S.el("p", { class: "q-jump" }, S.el("a", { href: "#quality", text, onclick: go }));
  }
  function render() {
    const page = S.el("div", { class: "page" });
    page.append(
      S.el("h2", { text: "Quality" }),
      S.el("p", { class: "lead", text: "How good the businesses we own are, each scored against similar companies (Extended Q). 0 is average; higher is better." })
    );
    page.append(jumpLine(page, "How the score works", "Click here to understand how the score is calculated"));
    const method = section(
      "How the score works",
      null,
      equationCard(),
      S.howTo(
        "This is the score presented to the fund on 3-Nov-2026; the tests prove it matches the team’s Excel model exactly. ROIC, CFO / net income and interest cover (from the 1-Sep update slides) are shown on each stock’s profile for information but are not in the score.",
        "The pillars, their metrics and the peer rules are set in smif/settings.py (QUALITY_PILLARS), so this equation always shows the model as built."
      )
    );
    const e = S.exposure(S.extQ);
    const word = !S.isNum(e.active) ? "" : Math.abs(e.active) < 0.05 ? "about the same as the ASX 300" : e.active > 0 ? "higher than the ASX 300" : "lower than the ASX 300";
    const left = S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Portfolio vs ASX 300, by pillar" }),
      S.el("p", { class: "sub", text: "Blue dot = the portfolio, grey ring = the ASX 300. Click a row to see which holdings drive it." })
    );
    const dumb = S.el("div");
    left.append(dumb, S.el(
      "div",
      { class: "legend", style: "margin-top:8px" },
      S.el("span", { class: "key" }, dot("#3987e5"), "Portfolio"),
      S.el("span", { class: "key" }, dot("#898781", true), "ASX 300")
    ));
    const right = S.el("div", { class: "card" });
    page.append(section(
      "How the portfolio compares",
      null,
      S.el(
        "div",
        { class: "tiles" },
        S.tile("Portfolio quality", S.fmt(e.portfolio), "weighted by position size"),
        S.tile("ASX 300 quality", S.fmt(e.benchmark), "weighted by company size"),
        S.tile("Difference", S.fmt(e.active), word)
      ),
      S.el("div", { class: "grid-2" }, left, right)
    ));
    const tableBox = S.el("div", { style: "overflow-x:auto" });
    page.append(section("Each holding", "Every holding's score on each pillar. Blue = better than its peers, red = worse. Click a column to sort, a row for the stock's page.", S.el("div", { class: "card" }, tableBox)));
    page.append(
      section("Try a change", "Move weight from one holding to another stock and see the portfolio's quality change.", swapCard()),
      method
    );
    panel.replaceChildren(page);
    drawContrib(right);
    drawDumbbell(dumb, right);
    const cols = [
      ...S.pillars.map((p) => ({ label: p, get: getter(p) })),
      { label: "Extended Q", get: S.extQ },
      { label: "Core Q", get: getter("Core Q"), title: "The fund's 2025 screen score: 0.4 ROE + 0.3 low D/E + 0.3 low ROE volatility" },
      { label: "Decile", get: (s) => s.q?.Decile, format: (v) => S.isNum(v) ? String(v) : "–", color: false, sortGet: (s) => -(s.q?.Decile ?? 99) },
      { label: "Weight", get: (s) => S.fundWeight(s.ric), format: (v) => S.pct(v, 1), color: false }
    ];
    S.heatTable(tableBox, cols, S.held(), {
      sortCol: 4,
      footer: [
        { label: "Portfolio", get: (c) => c.label === "Weight" ? 1 - S.cashWeight() : c.label === "Decile" ? NaN : S.exposure(c.get).portfolio },
        { label: "ASX 300", get: (c) => c.label === "Weight" || c.label === "Decile" ? NaN : S.exposure(c.get).benchmark }
      ]
    });
  }
  function dot(color, hollow) {
    const s = d3.create("svg").attr("width", 12).attr("height", 12);
    s.append("circle").attr("cx", 6).attr("cy", 6).attr("r", 4.5).attr("fill", hollow ? "none" : color).attr("stroke", color).attr("stroke-width", hollow ? 2 : 0);
    return s.node();
  }
  function drawDumbbell(box, contribBox) {
    const rows = MEASURES().map((m) => ({ m, ...S.exposure(getter(m)) }));
    const besideH = (contribBox.querySelector("svg")?.getBoundingClientRect().height || 0) - 26;
    const M = { l: 200, r: 56, t: 22, b: 8 };
    const W = Math.max(320, box.clientWidth || 480), rowH = Math.max(48, Math.min(96, (besideH - M.t - M.b) / rows.length || 0));
    const H = M.t + M.b + rows.length * rowH;
    const ext = d3.max(rows, (r) => Math.max(Math.abs(r.portfolio), Math.abs(r.benchmark))) || 0.5;
    const x = d3.scaleLinear([-ext * 1.3, ext * 1.3], [M.l, W - M.r]).nice();
    const svg = d3.create("svg").attr("width", W).attr("height", H);
    svg.append("g").selectAll("line").data(x.ticks(5)).join("line").attr("class", (d) => d === 0 ? "zero-line" : "gridline").attr("x1", x).attr("x2", x).attr("y1", M.t - 6).attr("y2", H - M.b);
    svg.append("g").selectAll("text").data(x.ticks(5)).join("text").attr("class", "tick").attr("x", x).attr("y", 12).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "#898781").text((d) => S.fmt(d, 1));
    const g = svg.selectAll("g.row").data(rows).join("g").attr("class", "row clickable").attr("transform", (d, i) => `translate(0,${M.t + i * rowH})`).on("click", (e, d) => {
      measure = d.m;
      drawContrib(contribBox);
      drawDumbbell(box, contribBox);
    }).on("pointerenter", (e, d) => S.tip.show(e, d.m, null, [
      ["Portfolio", S.fmt(d.portfolio)],
      ["ASX 300", S.fmt(d.benchmark)],
      ["Active", S.fmt(d.active)],
      ["Weight with data", S.pct(d.coverage, 0)]
    ])).on("pointermove", (e) => S.tip.move(e)).on("pointerleave", S.tip.hide);
    g.append("rect").attr("x", 0).attr("width", W).attr("height", rowH).attr("fill", (d) => d.m === measure ? "rgba(255,255,255,0.05)" : "transparent");
    g.append("text").attr("x", 10).attr("y", rowH / 2 - 2).attr("font-size", 13).attr("fill", (d) => d.m === measure ? "#f0efec" : "#c3c2b7").attr("font-weight", (d) => d.m.startsWith("Ext") ? 600 : 400).text((d) => d.m);
    g.append("text").attr("x", 10).attr("y", rowH / 2 + 14).attr("font-size", 11.5).attr("fill", "#898781").text((d) => !S.isNum(d.active) ? "no data" : Math.abs(d.active) < 0.03 ? "about the same as the ASX 300" : d.active > 0 ? "stronger than the ASX 300" : "weaker than the ASX 300");
    g.append("line").attr("x1", (d) => x(d.benchmark)).attr("x2", (d) => x(d.portfolio)).attr("y1", rowH / 2).attr("y2", rowH / 2).attr("stroke", (d) => d.active >= 0 ? "#3987e5" : "#e66767").attr("stroke-width", 2).attr("stroke-opacity", 0.6);
    g.append("circle").attr("cx", (d) => x(d.benchmark)).attr("cy", rowH / 2).attr("r", 5).attr("fill", "#151615").attr("stroke", "#898781").attr("stroke-width", 2);
    g.append("circle").attr("cx", (d) => x(d.portfolio)).attr("cy", rowH / 2).attr("r", 6).attr("fill", "#3987e5").attr("stroke", "#151615").attr("stroke-width", 2);
    g.append("text").attr("x", W - 6).attr("y", rowH / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).attr("fill", "#f0efec").text((d) => S.fmt(d.active));
    svg.append("text").attr("x", W - 6).attr("y", 12).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#898781").text("Active");
    box.replaceChildren(svg.node());
  }
  function drawContrib(box) {
    const rows = S.contributions(getter(measure));
    const chart = S.el("div");
    box.replaceChildren(
      S.el("h3", { text: `What drives the portfolio’s ${measure}` }),
      S.el("p", { class: "sub", text: "Each bar is the holding’s weight × its score. The bars add up to the portfolio number." }),
      chart
    );
    S.hbars(
      chart,
      rows.map((d) => ({
        label: d.s.ticker,
        value: d.c,
        ric: d.s.ric,
        sub: d.s.name,
        tip: [["Contribution", S.fmt(d.c, 3)], [measure, S.fmt(d.v)], ["Weight in sleeve", S.pct(d.w, 1)]]
      })),
      { format: (v) => S.fmt(v, 3), label: `Contribution to ${measure}` }
    );
  }
  function swapCard() {
    const held = S.held().sort((a, b) => a.ticker.localeCompare(b.ticker));
    const all = S.data.universe.filter((s) => S.isNum(S.extQ(s))).sort((a, b) => a.ticker.localeCompare(b.ticker));
    const from = S.el("select", { "aria-label": "Sell" }, ...held.map((s) => S.el("option", { value: s.ric, text: `${s.ticker}  (${S.fmt(S.extQ(s))})` })));
    const to = S.el("select", { "aria-label": "Buy" }, ...all.map((s) => S.el("option", { value: s.ric, text: `${s.ticker}  (${S.fmt(S.extQ(s))})` })));
    const amt = S.el("input", { type: "range", min: 0.01, max: 5, step: 0.01, value: 1, "aria-label": "Amount of the fund to move (%)" });
    const amtLabel = S.el("b", { text: "1.00%" });
    const out = S.el("div", { class: "tiles", style: "margin:14px 0 0" });
    const lowest = held.filter((s) => S.isNum(S.extQ(s))).sort((a, b) => S.extQ(a) - S.extQ(b))[0];
    if (lowest) from.value = lowest.ric;
    const best = all.filter((s) => !S.isHeld(s.ric)).sort((a, b) => S.extQ(b) - S.extQ(a))[0];
    if (best) to.value = best.ric;
    const heldPct = () => S.fundWeight(from.value) * 100;
    function setLimit() {
      const max = Math.max(0.01, Math.floor(heldPct() * 100) / 100);
      amt.max = max;
      if (+amt.value > max) amt.value = max;
    }
    from.addEventListener("input", setLimit);
    function update() {
      const x = +amt.value / 100;
      amtLabel.textContent = `${(+amt.value).toFixed(2)}% of ${heldPct().toFixed(2)}% held`;
      const before = S.exposure(S.extQ);
      const saved = S.holdings.map((h2) => ({ ...h2 }));
      const h = S.holdings.map((r) => ({ ...r }));
      const f = h.find((r) => r.ric === from.value);
      const take = Math.min(x * 100, f ? f.weight : 0);
      if (f) f.weight -= take;
      const t = h.find((r) => r.ric === to.value);
      if (t) t.weight += take;
      else h.push({ ric: to.value, weight: take });
      S.holdings = h;
      const after = S.exposure(S.extQ);
      S.holdings = saved;
      const d = after.portfolio - before.portfolio;
      out.replaceChildren(
        S.tile("Portfolio quality now", S.fmt(before.portfolio)),
        S.tile("After the swap", S.fmt(after.portfolio)),
        S.tile("Change", S.fmt(d, 3), `per 1% moved: ${S.fmt(d / (take || 1), 3)}`)
      );
    }
    [from, to, amt].forEach((e) => e.addEventListener("input", update));
    const card = S.el(
      "div",
      { class: "card" },
      S.el("p", { class: "sub", text: "Starts with the lowest-quality holding and the highest-quality stock we don't own. Rule of thumb: moving 1% of the fund from A to B changes the portfolio's quality by about (B's score − A's score) ÷ 100." }),
      S.el(
        "div",
        { class: "controls" },
        S.el("label", { class: "slider" }, "Sell", from),
        S.el("label", { class: "slider" }, "Buy", to),
        S.el("label", { class: "slider" }, "Amount", amt, amtLabel)
      ),
      out
    );
    setLimit();
    update();
    return card;
  }
  S.register("quality", render);
})();
