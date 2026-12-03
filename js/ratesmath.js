(function(root) {
  const INPUT_KEYS = [
    "gov_yield",
    "default_spread",
    "div_yield",
    "buyback_yield",
    "growth_5y",
    "terminal_g",
    "mature_erp",
    "vol_multiplier",
    "payout"
  ];
  const METHODS = ["implied", "country"], BETAS = ["blume", "raw"];
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  function impliedReturn(cashYield, growth, terminalG, years = 5) {
    if (![cashYield, growth, terminalG].every(isNum) || cashYield <= 0) return NaN;
    const cf0 = cashYield / 100, g = growth / 100, gt = terminalG / 100;
    const cfs = [];
    for (let t = 1; t <= years; t++) cfs.push(cf0 * (1 + g) ** t);
    const value = (r) => {
      let pv = 0;
      for (let i = 0; i < years; i++) pv += cfs[i] / (1 + r) ** (i + 1);
      return pv + cfs[years - 1] * (1 + gt) / (r - gt) / (1 + r) ** years;
    };
    let lo = gt + 1e-6, hi = 1;
    if (value(hi) > 1) return NaN;
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2;
      if (value(mid) > 1) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2 * 100;
  }
  function results(v, method) {
    const n = (k) => isNum(v[k]) ? v[k] : NaN;
    const spread = isNum(v.default_spread) ? v.default_spread : 0;
    const rf = n("gov_yield") - spread;
    const tg = isNum(v.terminal_g) ? v.terminal_g : rf;
    const r = impliedReturn(n("div_yield") + (isNum(v.buyback_yield) ? v.buyback_yield : 0), n("growth_5y"), tg);
    const crp = spread * (isNum(v.vol_multiplier) ? v.vol_multiplier : 1);
    const erpCountry = n("mature_erp") + crp;
    const erp = method === "implied" ? r - rf : erpCountry;
    return { rf, tg, r, erpImplied: r - rf, crp, erpCountry, erp, coe: rf + erp };
  }
  function savedResults(v, method) {
    const x = results(v, method);
    const round = (y) => isNum(y) ? Math.round(y * 1e6) / 1e6 : null;
    return {
      rf: round(x.rf),
      implied_return: round(x.r),
      erp_implied: round(x.erpImplied),
      crp: round(x.crp),
      erp_country: round(x.erpCountry),
      erp: round(x.erp),
      coe_market: round(x.coe)
    };
  }
  function normaliseVersion(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Each saved version must be a set of inputs.");
    const raw = v.inputs && typeof v.inputs === "object" ? v.inputs : {};
    const inputs = {};
    for (const k of INPUT_KEYS) {
      const x = raw[k];
      if (x === null || x === void 0 || x === "") {
        inputs[k] = null;
        continue;
      }
      const num = typeof x === "boolean" ? Number(x) : typeof x === "string" ? x.trim() === "" ? NaN : Number(x) : x;
      if (!isNum(num)) throw new Error(`'${k}' must be a number.`);
      inputs[k] = num;
    }
    const method = METHODS.includes(v.method) ? v.method : "country";
    const beta = BETAS.includes(v.beta) ? v.beta : "blume";
    const str = (x, n) => String(x ?? "").trim().slice(0, n);
    return {
      adopted: String(v.adopted || "").slice(0, 40),
      analyst: str(v.analyst, 120),
      note: str(v.note, 4e3),
      inputs,
      method,
      beta,
      results: savedResults(inputs, method)
    };
  }
  root.SMIF_RATES = { INPUT_KEYS, METHODS, BETAS, impliedReturn, results, savedResults, normaliseVersion };
})(typeof globalThis !== "undefined" ? globalThis : window);
