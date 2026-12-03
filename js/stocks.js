(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-stocks");
  const MAX_OPEN = 6;
  let open = [];
  S.openStockPage = function(ric) {
    if (!S.byRic.has(ric)) return;
    S.closeStock && S.closeStock();
    open = open.filter((r) => r !== ric).concat([ric]).slice(-MAX_OPEN);
    S.show("stocks", "stock:" + ric);
  };
  const search = document.getElementById("stock-search");
  if (search) {
    S.stockPicker({
      input: search,
      stocks: S.data.universe,
      onPick: (s) => S.openStockPage(s.ric),
      onMiss: () => {
        search.classList.add("miss");
        setTimeout(() => search.classList.remove("miss"), 900);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      search.focus();
    });
  }
  function card(s) {
    const ck = s.ck || {}, nTh = S.data.theses?.stocks?.[s.ric]?.length || 0;
    const px = (s.px || []).filter(S.isNum), r12 = px.length > 2 ? px[px.length - 1] / px[0] - 1 : null;
    const q = S.extQ(s), dec = s.q?.Decile;
    const go = () => S.openStockPage(s.ric);
    return S.el(
      "div",
      {
        class: "stk-card",
        role: "button",
        tabindex: 0,
        title: `Open ${s.ticker}'s stock page`,
        onclick: go,
        onkeydown: (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        }
      },
      S.el("div", { class: "stk-head" }, S.el("b", { text: s.ticker }), S.el("span", { class: "note", text: S.isHeld(s.ric) ? S.pct(S.fundWeight(s.ric), 1) : "not held" })),
      S.el("div", { class: "stk-name", text: s.name }),
      spark(px),
      S.el(
        "div",
        { class: "stk-facts" },
        S.el("span", { class: "chip-num" }, "Ext Q ", S.el("b", { text: S.fmt(q) }), S.isNum(dec) ? ` · decile ${dec}` : ""),
        S.el("span", { class: "chip-num" }, "1 year ", S.el("b", { text: S.isNum(r12) ? S.pct(r12, 0, true) : "–" })),
        ck.n || 0 ? S.el("span", { class: "chip-num amber", title: "Amber flags: looks stretched", text: `⚑ ${ck.n}` }) : null,
        ck.nc || 0 ? S.el("span", { class: "chip-num green", title: "Green flags: looks unusually cheap", text: `⚑ ${ck.nc}` }) : null,
        nTh ? S.el("span", { class: "chip-num", text: `${nTh} ${nTh > 1 ? "theses" : "thesis"}` }) : null
      )
    );
  }
  function spark(px) {
    if (px.length < 3) return S.el("div", { class: "stk-spark" });
    const w = 240, h = 34, x = d3.scaleLinear([0, px.length - 1], [1, w - 1]), y = d3.scaleLinear(d3.extent(px), [h - 3, 3]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", "100%").attr("height", h).attr("class", "stk-spark").attr("preserveAspectRatio", "none").attr("aria-hidden", "true");
    svg.append("path").attr("d", d3.line().x((v, i) => x(i)).y(y)(px)).attr("fill", "none").attr("stroke", px[px.length - 1] >= px[0] ? "#3987e5" : "#898781").attr("stroke-width", 1.5).attr("vector-effect", "non-scaling-stroke");
    return svg.node();
  }
  function overview() {
    const held = S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric));
    const grid = S.el("div", { class: "stk-grid" });
    for (const team of [...S.TEAMS.map(([t]) => t), "Other"]) {
      const list = held.filter((s) => S.teamOf(s) === team);
      if (!list.length && team === "Other") continue;
      grid.append(S.el(
        "div",
        { class: "th-hsec" },
        S.el("b", { text: team }),
        S.el("span", { text: list.length ? `${list.length} holding${list.length > 1 ? "s" : ""} · ${S.pct(d3.sum(list, (s) => S.fundWeight(s.ric)), 1)} of the fund` : "no holdings" })
      ));
      list.forEach((s) => grid.append(card(s)));
    }
    const recent = open.filter((r) => !S.isHeld(r)).map((r) => S.byRic.get(r)).filter(Boolean);
    if (recent.length) {
      grid.append(S.el("div", { class: "th-hsec" }, S.el("b", { text: "Other stocks you opened" })));
      recent.forEach((s) => grid.append(card(s)));
    }
    return S.el(
      "div",
      { class: "page wide" },
      S.el("h2", { text: "Stocks" }),
      S.el("p", { class: "lead", text: "Every holding's full page: the five sense checks, its charts (valuation vs its own history, total return, earnings vs mid-cycle, short interest), quality, factor and macro exposures, and its thesis. Click a card, or find any ASX 300 stock with the search box at the top (press / to jump to it). Clicking a stock anywhere on the site opens its page here." }),
      grid
    );
  }
  function render() {
    const sub = S.subOf("stocks") || "all";
    if (sub.startsWith("stock:")) {
      const ric = sub.slice(6);
      if (!open.includes(ric) && S.byRic.has(ric)) open = open.concat([ric]).slice(-MAX_OPEN);
      return S.renderStockPage(panel, ric);
    }
    panel.replaceChildren(overview());
  }
  S.register("stocks", render, {
    subs: () => [
      { id: "all", label: "All stocks", title: "Every holding by sector team" },
      ...open.map((r) => ({ id: "stock:" + r, label: S.byRic.get(r)?.ticker || r, closable: true, kind: "stock", title: S.byRic.get(r)?.name || r }))
    ],
    initial: "all",
    onClose: (id) => {
      open = open.filter((r) => "stock:" + r !== id);
    }
  });
})();
