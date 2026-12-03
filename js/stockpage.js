(function() {
  const S = window.SMIF;
  if (!S.data) return;
  function stepper(ric) {
    const held = S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric)).map((s) => s.ric);
    const i = held.indexOf(ric);
    if (i < 0 || held.length < 2) return [];
    const prev = held[(i - 1 + held.length) % held.length], next = held[(i + 1) % held.length];
    const tk = (r) => S.byRic.get(r)?.ticker || r;
    return [
      S.el("button", { class: "btn", text: `← ${tk(prev)}`, title: "Previous holding (by weight)", onclick: () => S.openStockPage(prev) }),
      S.el("span", { class: "note", text: `holding ${i + 1} of ${held.length}` }),
      S.el("button", { class: "btn", text: `${tk(next)} →`, title: "Next holding (by weight)", onclick: () => S.openStockPage(next) })
    ];
  }
  S.renderStockPage = function(panel, ric) {
    const s = S.byRic.get(ric);
    if (!s) {
      panel.replaceChildren(S.el("div", { class: "page wide" }, S.el("p", { class: "note", text: "Stock not found." })));
      return;
    }
    const boxes = [0, 1, 2, 3].map(() => S.el("div", { class: "card chart-card" }));
    const page = S.el(
      "div",
      { class: "page wide" },
      S.el(
        "div",
        { class: "sp-head" },
        S.el("div", {}, ...S.stockHeader(s)),
        S.el(
          "div",
          { class: "controls", style: "margin:0" },
          ...stepper(ric),
          S.openLab ? S.el("button", { class: "btn", text: "Test against a macro driver", title: "Open this stock in the Macro lab", onclick: () => S.openLab(ric) }) : null,
          S.el("button", { class: "btn", text: "Close", title: "Close this stock's tab", onclick: () => S.closeSub("stocks", "stock:" + ric) })
        )
      ),
      S.el("h4", { class: "sp-section", text: `Sense checks: ${s.ck?.n ?? 0} of 5 amber (stretched) · ${s.ck?.nc ?? 0} of 4 green (cheap)` }),
      S.checkTiles(s),
      S.el("div", { class: "grid-2", style: "margin-top:12px" }, ...boxes),
      S.el("div", { class: "card sp-profile" }, S.el("h3", { text: "Profile: quality, factors and thesis" }), ...S.stockBody(s))
    );
    panel.replaceChildren(page);
    S.charts.valuationBand(boxes[0], s);
    S.charts.tsrVsIndex(boxes[1], s);
    S.charts.midCycle(boxes[2], s);
    S.charts.shortInterest(boxes[3], s);
  };
})();
