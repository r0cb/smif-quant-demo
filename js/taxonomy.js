window.SMIF_TAXONOMY = {
  // which part of the shareholder's return the driver argues for
  components: [
    {
      name: "EPS growth",
      help: "earnings per share grow faster than the price assumes",
      keywords: [
        "earnings",
        "eps",
        "profit",
        "revenue",
        "sales",
        "growth",
        "orders",
        "volume",
        "recover",
        "recovery",
        "rollout",
        "expansion",
        "new stores",
        "showrooms",
        "uk",
        "market share",
        "consensus",
        "upgrade"
      ]
    },
    {
      name: "Dividend yield",
      help: "cash returned to shareholders, and its safety",
      keywords: [
        "dividend",
        "payout",
        "yield",
        "franked",
        "franking",
        "cash return",
        "buyback",
        "capital return",
        "fund the stock",
        "funds the",
        "deposit",
        "cash flow",
        "free cash"
      ]
    },
    {
      name: "Multiple",
      help: "the P/E holds or re-rates as risk or quality is re-assessed",
      keywords: [
        "multiple",
        "re-rate",
        "rerate",
        "p/e",
        "pe ",
        "valuation",
        "moat",
        "barrier",
        "durable",
        "quality",
        "through the cycle",
        "cannot copy",
        "rivals",
        "risk",
        "de-risk",
        "margin holds",
        "defensive"
      ]
    }
  ],
  sides: [
    { name: "Demand", keywords: [
      "demand",
      "customers",
      "customer",
      "orders",
      "consumer",
      "spending",
      "housing",
      "house prices",
      "rates",
      "confidence",
      "traffic",
      "brand",
      "recognition",
      "like-for-like",
      "sales per",
      "per square metre",
      "per m2",
      "market share",
      "volume"
    ] },
    { name: "Supply", keywords: [
      "supply",
      "cost",
      "costs",
      "margin",
      "factory",
      "factories",
      "direct buying",
      "sourcing",
      "freight",
      "inventory",
      "stock",
      "deposit",
      "capacity",
      "showrooms",
      "stores",
      "sites",
      "rollout",
      "scale",
      "system",
      "process",
      "rivals",
      "competitor",
      "barrier"
    ] }
  ],
  // what kind of driver it is; each type also carries a default side, component and mispricing
  types: [
    {
      name: "Volume",
      side: "Demand",
      component: "EPS growth",
      mispricing: "Cyclical trough priced as permanent",
      keywords: [
        "volume",
        "orders",
        "units",
        "demand",
        "housing",
        "house prices",
        "rates",
        "cycle",
        "cyclical",
        "recovery",
        "recover",
        "traffic",
        "like-for-like",
        "customers",
        "spending"
      ]
    },
    {
      name: "Price / mix",
      side: "Demand",
      component: "EPS growth",
      mispricing: "Consensus too low",
      keywords: ["price", "pricing", "mix", "premium", "average selling price", "asp", "price rise", "upsell"]
    },
    {
      name: "Margin",
      side: "Supply",
      component: "Multiple",
      mispricing: "Margin durability doubted",
      keywords: [
        "margin",
        "gross margin",
        "ebit margin",
        "discount",
        "discounting",
        "promotional",
        "operating leverage",
        "break-even",
        "breakeven"
      ]
    },
    {
      name: "Cost",
      side: "Supply",
      component: "EPS growth",
      mispricing: "Margin durability doubted",
      keywords: [
        "cost",
        "costs",
        "freight",
        "input",
        "direct from factories",
        "direct buying",
        "buy direct",
        "sourcing",
        "procurement",
        "scale",
        "landed cost",
        "wages"
      ]
    },
    {
      name: "Cash conversion",
      side: "Supply",
      component: "Dividend yield",
      mispricing: "Cash generation under-appreciated",
      keywords: [
        "deposit",
        "deposits",
        "working capital",
        "inventory",
        "cash conversion",
        "cash flow",
        "float",
        "funded",
        "fund the",
        "prepaid",
        "made to order",
        "capex"
      ]
    },
    {
      name: "Capacity / rollout",
      side: "Supply",
      component: "EPS growth",
      mispricing: "Runway not priced",
      keywords: [
        "rollout",
        "roll-out",
        "openings",
        "new stores",
        "showrooms",
        "sites",
        "network",
        "capacity",
        "expansion",
        "runway",
        "parks",
        "white space",
        "new markets"
      ]
    },
    {
      name: "Brand",
      side: "Demand",
      component: "EPS growth",
      mispricing: "Runway not priced",
      keywords: ["brand", "recognition", "awareness", "advertising", "marketing", "loyalty", "reputation"]
    },
    {
      name: "Moat",
      side: "Supply",
      component: "Multiple",
      mispricing: "Moat under-appreciated",
      keywords: [
        "moat",
        "barrier",
        "barriers",
        "rivals",
        "competitor",
        "competitors",
        "copy",
        "replicate",
        "cannot copy",
        "process power",
        "switching",
        "network effect",
        "entrants",
        "system",
        "transplanted",
        "capability"
      ]
    },
    {
      name: "Capital allocation",
      side: "Supply",
      component: "Dividend yield",
      mispricing: "Cash generation under-appreciated",
      keywords: ["buyback", "acquisition", "m&a", "capital allocation", "payout", "dividend", "reinvest", "return on capital"]
    },
    {
      name: "Balance sheet",
      side: "Supply",
      component: "Multiple",
      mispricing: "Risk overstated",
      keywords: ["net cash", "debt", "leverage", "gearing", "refinancing", "freehold", "balance sheet", "covenant"]
    },
    {
      name: "Management",
      side: "Supply",
      component: "Multiple",
      mispricing: "Risk overstated",
      keywords: ["management", "ceo", "founder", "succession", "successor", "key man", "board", "governance", "incentives"]
    }
  ],
  // what the market is getting wrong
  mispricings: [
    { name: "Cyclical trough priced as permanent", keywords: ["permanent", "trough", "cyclical", "cycle", "temporary", "never recovers", "fall in volume"] },
    { name: "Runway not priced", keywords: ["runway", "rollout", "openings", "white space", "pays for less", "not priced", "countable"] },
    { name: "Moat under-appreciated", keywords: ["moat", "barrier", "cannot copy", "rivals", "replicate", "rare", "costly to"] },
    { name: "Margin durability doubted", keywords: ["margin holds", "through the cycle", "discounting", "margin"] },
    { name: "Cash generation under-appreciated", keywords: ["cash", "deposit", "funds", "float", "dividend", "free cash flow"] },
    { name: "Consensus too low", keywords: ["consensus", "above consensus", "upgrade", "beat", "forecast"] },
    { name: "Re-rate not priced", keywords: ["re-rate", "rerate", "multiple expansion", "index inclusion", "de-rating", "derating"] },
    { name: "Risk overstated", keywords: ["risk", "overstated", "fear", "balance sheet", "net cash", "succession"] }
  ]
};
window.SMIF_SUGGEST = function(text) {
  const T = window.SMIF_TAXONOMY, low = " " + String(text || "").toLowerCase().replace(/[^a-z0-9%&/+\-\s.]/g, " ") + " ";
  const hits = (list) => list.map((item) => {
    const words = item.keywords.filter((k) => {
      const re = new RegExp("(^|[^a-z])" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(s|es)?([^a-z]|$)");
      return re.test(low);
    });
    return { item, words, score: words.reduce((a, w) => a + 1 + (w.includes(" ") ? 0.5 : 0), 0) };
  }).filter((h) => h.score > 0).sort((a, b) => b.score - a.score);
  const best = (list) => {
    const h = hits(list)[0];
    return h ? { name: h.item.name, words: h.words } : null;
  };
  const type = best(T.types);
  const typeItem = type && T.types.find((t) => t.name === type.name);
  const pick = (own, fallback) => own || (fallback ? { name: fallback, words: [] } : null);
  return {
    type,
    side: pick(best(T.sides), typeItem?.side),
    component: pick(best(T.components), typeItem?.component),
    mispricing: pick(best(T.mispricings), typeItem?.mispricing)
  };
};
