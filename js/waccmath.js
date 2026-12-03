(function(root) {
  const FORMAT = "SMIF WACC v1";
  const MODES = { wacc: "WACC", coe: "Cost of equity only" };
  const MARKETS = {
    ASX: ".AX",
    US: "",
    NZ: ".NZ",
    UK: ".L",
    Canada: ".TO",
    Germany: ".DE",
    France: ".PA",
    Switzerland: ".SW",
    Japan: ".T",
    "Hong Kong": ".HK"
  };
  const NEAREST = { "AA+": "AA", "AA-": "AA", "BBB+": "BBB", "BBB-": "BBB", "BB-": "BB", "CCC+": "CCC", "CCC-": "CCC" };
  const RATINGS = [
    "AAA",
    "AA+",
    "AA",
    "AA-",
    "A+",
    "A",
    "A-",
    "BBB+",
    "BBB",
    "BBB-",
    "BB+",
    "BB",
    "BB-",
    "B+",
    "B",
    "B-",
    "CCC+",
    "CCC",
    "CCC-",
    "CC",
    "C",
    "D"
  ];
  const FIXES = { beta: ["Beta", -2, 5], de: ["D/E", 0, 20], cash: ["Cash / (debt + equity)", 0, 0.95] };
  const OWN = {
    de: ["Current D/E", 0, 20],
    target_de: ["Target D/E", 0, 20],
    tax: ["Its tax rate", 0, 0.6],
    peer_tax: ["Its peers' tax rate", 0, 0.6],
    cover: ["Interest cover", -1e3, 1e5]
  };
  const LIMITS = { businesses: 10, peers: 40, why: 400, name: 80, note: 2e3 };
  const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  const text = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function toSymbol(ticker, market) {
    if (!has(MARKETS, market)) return null;
    const end = MARKETS[market];
    let t = String(ticker || "").trim().toUpperCase();
    if (end && t.endsWith(end)) t = t.slice(0, -end.length);
    if (market === "US") t = t.replace(".", "-");
    return /^[A-Z0-9][A-Z0-9-]{0,11}$/.test(t) ? t + end : null;
  }
  function marketOf(symbol) {
    const m = /^[A-Z0-9][A-Z0-9-]{0,11}(\.[A-Z]{1,2})?$/.exec(symbol || "");
    return m ? Object.keys(MARKETS).find((k) => MARKETS[k] === (m[1] || "")) || null : null;
  }
  function figure(ric, label, f, check) {
    if (!isObj(f)) throw new Error(`${ric}: ${label} must be a number with a reason.`);
    const out = { value: check(f.value), why: text(f.why, LIMITS.why), was: num(f.was) ? f.was : null, by: text(f.by, 120), at: text(f.at, 40) };
    if (!out.why) throw new Error(`${ric}: say why you entered ${label}.`);
    return out;
  }
  const between = (ric, [label, lo, hi]) => (v) => {
    if (!num(v) || v < lo || v > hi) throw new Error(`${ric}: ${label} must be a number between ${lo} and ${hi}.`);
    return v;
  };
  function entry(ric, e) {
    if (!isObj(e)) throw new Error(`The WACC entry for ${ric} must be a set of fields.`);
    const mode = e.mode === void 0 || e.mode === null ? "" : e.mode;
    if (mode !== "" && !(typeof mode === "string" && has(MODES, mode))) throw new Error(`${ric}: choose WACC or cost of equity only.`);
    const out = { mode, mode_why: mode ? text(e.mode_why, LIMITS.why) : "", note: text(e.note, LIMITS.note), businesses: [], fixes: {}, own: {} };
    if (mode && !out.mode_why) throw new Error(`${ric}: say why it should use ${MODES[mode]}.`);
    const list = e.businesses === void 0 || e.businesses === null ? [] : e.businesses;
    if (!Array.isArray(list) || list.length > LIMITS.businesses) throw new Error(`${ric}: there can be up to ${LIMITS.businesses} businesses.`);
    for (const b of list) {
      if (!isObj(b)) throw new Error(`${ric}: each business must be a set of fields.`);
      const name = text(b.name, LIMITS.name), w = b.weight === void 0 ? null : b.weight;
      if (!name) throw new Error(`${ric}: give each business a name.`);
      if (w !== null && !(num(w) && w > 0 && w <= 1)) throw new Error(`${ric}: ${name}'s share must be more than 0% and at most 100%.`);
      const peers = b.peers === void 0 || b.peers === null ? [] : b.peers;
      if (!Array.isArray(peers) || peers.length > LIMITS.peers) throw new Error(`${ric}: ${name} can have up to ${LIMITS.peers} peers.`);
      const seen = /* @__PURE__ */ new Set(), clean = [];
      for (const p of peers) {
        if (!isObj(p)) throw new Error(`${ric}: each peer must be a set of fields.`);
        const symbol = text(p.symbol, 20).toUpperCase();
        if (!marketOf(symbol)) throw new Error(`${ric}: "${symbol}" isn't a symbol from a market on the list.`);
        if (symbol === ric) throw new Error(`${ric} can't be its own peer.`);
        if (seen.has(symbol)) throw new Error(`${ric}: ${symbol} is in ${name} twice.`);
        seen.add(symbol);
        const why = text(p.why, LIMITS.why);
        if (!why) throw new Error(`${ric}: say why ${symbol} is ${p.on === false ? "left out" : "a peer"}.`);
        clean.push({ symbol, on: p.on !== false, why, by: text(p.by, 120), at: text(p.at, 40) });
      }
      out.businesses.push({ id: text(b.id, 40), name, weight: w, why: text(b.why, LIMITS.why), peers: clean });
    }
    for (const [key, set] of Object.entries(isObj(e.fixes) ? e.fixes : {})) {
      const symbol = key.trim().toUpperCase();
      if (!marketOf(symbol)) throw new Error(`${ric}: "${symbol}" isn't a symbol from a market on the list.`);
      const f = {};
      for (const k of Object.keys(FIXES)) if (isObj(set) && set[k] !== void 0 && set[k] !== null)
        f[k] = figure(ric, `${symbol}'s ${FIXES[k][0]}`, set[k], between(ric, [`${symbol}'s ${FIXES[k][0]}`, FIXES[k][1], FIXES[k][2]]));
      if (Object.keys(f).length) out.fixes[symbol] = f;
    }
    const own = isObj(e.own) ? e.own : {};
    for (const k of Object.keys(OWN)) if (own[k] !== void 0 && own[k] !== null) out.own[k] = figure(ric, OWN[k][0], own[k], between(ric, OWN[k]));
    if (own.rating !== void 0 && own.rating !== null) out.own.rating = figure(ric, "Credit rating", own.rating, (v) => {
      if (!RATINGS.includes(v)) throw new Error(`${ric}: choose a credit rating from the list.`);
      return v;
    });
    return out;
  }
  const isEmpty = (e) => !e.mode && !e.note && !e.businesses.length && !Object.keys(e.fixes).length && !Object.keys(e.own).length;
  const empty = () => ({ format: FORMAT, saved: null, stocks: {}, updated: {} });
  function normalise(doc) {
    if (!isObj(doc) || !isObj(doc.stocks)) throw new Error("The WACC file must have a 'stocks' section (one entry per ticker).");
    const out = { format: FORMAT, saved: text(doc.saved, 40) || null, stocks: {}, updated: {} };
    for (const [ric, u] of Object.entries(isObj(doc.updated) ? doc.updated : {}))
      if (isObj(u)) out.updated[ric.trim().toUpperCase()] = { by: text(u.by, 120), at: text(u.at, 40), v: Number.isInteger(u.v) ? Math.max(u.v, 0) : 0 };
    for (const [key, e] of Object.entries(doc.stocks)) {
      const ric = key.trim().toUpperCase(), clean = entry(ric, e);
      if (!isEmpty(clean)) out.stocks[ric] = clean;
    }
    return out;
  }
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  function median(v) {
    const s = [...v].sort((a, b) => a - b), k = Math.floor(s.length / 2);
    return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
  }
  const lever = (beta, de, tax) => beta * (1 + (1 - tax) * de);
  const unlever = (beta, de, tax) => beta / (1 + (1 - tax) * de);
  function ratingFromCover(cover, small, spreads) {
    const rows = spreads.filter((r) => r.size === (small ? "small" : "large")).sort((a, b) => (b.min ?? -Infinity) - (a.min ?? -Infinity));
    return rows.find((r) => r.min === null || cover >= r.min) || null;
  }
  function spreadFor(rating, spreads) {
    const name = NEAREST[rating] || rating, row = spreads.find((r) => r.rating === name);
    return row ? { rating: name, spread: row.spread } : null;
  }
  const defaultMode = (stock) => stock.bank || stock.group === "Insurance" ? "coe" : "wacc";
  function peerNumbers(data, fix = {}) {
    const out = { fixed: [], moved: [] };
    for (const k of Object.keys(FIXES)) {
      const d = data && num(data[k]) ? data[k] : null;
      out[k] = fix[k] ? fix[k].value : d;
      if (fix[k]) {
        out.fixed.push(k);
        if (fix[k].was !== null && d !== null && Math.abs(d - fix[k].was) > Math.max(5e-3, Math.abs(fix[k].was) * 0.1)) out.moved.push(k);
      }
    }
    return out;
  }
  function business(b, stock, e, peers, mode, rules, tax) {
    const need = mode === "wacc" ? ["beta", "de", "cash"] : ["beta"], names = /* @__PURE__ */ new Map();
    const rows = b.peers.map((p) => {
      const data = has(peers, p.symbol) ? peers[p.symbol] : null, n = peerNumbers(data, e.fixes[p.symbol]);
      const row = { ...p, data, ...n, state: "ok", problem: "" };
      if (!p.on) return { ...row, state: "off" };
      const missing = need.filter((k) => !num(n[k]));
      if (data?.key && (data.key === stock.key || names.has(data.key)))
        return { ...row, state: "same", problem: data.key === stock.key ? "This looks like the same company." : `This looks like the same company as ${names.get(data.key)}.` };
      if (data?.key) names.set(data.key, p.symbol);
      if (missing.length && (!data || data.pending)) return { ...row, state: "waiting", problem: "Waiting for data from the next update." };
      if (missing.length) return { ...row, state: "missing", problem: `${data.problem ? data.problem + " " : ""}Missing: ${missing.map((k) => FIXES[k][0]).join(", ")}.` };
      return row;
    });
    const used = rows.filter((r) => r.state !== "off"), ok = used.filter((r) => r.state === "ok");
    const out = { id: b.id, name: b.name, weight: b.weight, why: b.why, rows, n: used.length, ready: false };
    if (used.length < 2 || ok.length !== used.length) return out;
    out.ready = true;
    out.beta = mean(ok.map((r) => r.beta));
    const errors = ok.map((r) => r.data?.se).filter(num);
    out.se = errors.length === ok.length ? Math.sqrt(errors.reduce((a, x) => a + x * x, 0)) / ok.length : null;
    if (mode === "coe") return out;
    out.de = median(ok.map((r) => r.de));
    out.cash = median(ok.map((r) => r.cash));
    out.unlevered = unlever(out.beta, out.de, tax);
    out.operating = out.unlevered / (1 - out.cash);
    const t = ok.map((r) => r.data).filter((d) => d && num(d.mcap) && num(d.debt) && num(d.cash_aud));
    if (t.length === ok.length && !ok.some((r) => r.fixed.includes("de") || r.fixed.includes("cash"))) {
      const sum = (k) => t.reduce((a, d) => a + d[k], 0), E = sum("mcap"), D = sum("debt");
      out.totals = unlever(out.beta, D / E, tax) / (1 - sum("cash_aud") / (D + E));
    }
    return out;
  }
  function build(stock, saved, peers, rates, rules, spreads) {
    const e = saved || { mode: "", businesses: [], fixes: {}, own: {} }, own = e.own;
    const mode = e.mode || defaultMode(stock), problems = [], warnings = [];
    const val = (k, data) => own[k] ? own[k].value : num(data) ? data : null;
    const tax = own.tax ? own.tax.value : rules.tax, peerTax = own.peer_tax ? own.peer_tax.value : rules.tax;
    const out = { mode, problems, warnings, tax, peerTax, rf: rates?.rf, erp: rates?.erp, status: "none" };
    out.businesses = e.businesses.map((b) => business(b, stock, e, peers, mode, rules, peerTax));
    if (!out.businesses.some((b) => b.rows.length)) return out;
    let other = 0;
    const waiting = /* @__PURE__ */ new Set();
    for (const b of out.businesses) {
      const label = out.businesses.length > 1 ? `${b.name}: ` : "";
      for (const r of b.rows) if (!["ok", "off"].includes(r.state)) {
        if (r.state === "waiting") {
          waiting.add(r.symbol);
          continue;
        }
        other++;
        problems.push(`${label}${r.symbol}: ${r.problem}`);
      }
      if (b.n < 2) {
        other++;
        problems.push(`${label}${label ? "choose" : "Choose"} at least two peers.`);
      } else if (b.n < rules.min_peers) warnings.push(`${label}${label ? "only" : "Only"} ${b.n} peers. Use at least ${rules.min_peers}, and ${rules.good_peers} or more if you can.`);
      for (const r of b.rows) if (r.state === "ok" && r.moved.length)
        warnings.push(`${label}${r.symbol}'s ${r.moved.map((k) => FIXES[k][0]).join(" and ")} has changed in the data since it was corrected. Check the correction.`);
    }
    if (out.businesses.length === 1) out.businesses[0].share = 1;
    else {
      const total = out.businesses.reduce((a, b) => a + (b.weight || 0), 0);
      if (out.businesses.some((b) => b.weight === null) || Math.abs(total - 1) > 1e-3) {
        other++;
        problems.push(`The businesses' shares of value must add up to 100% (now ${(total * 100).toFixed(1).replace(/\.0$/, "")}%).`);
      }
      out.businesses.forEach((b) => {
        b.share = b.weight;
      });
    }
    if (!num(out.rf) || !num(out.erp)) {
      other++;
      problems.push("Adopt a risk-free rate and an ERP on Macro › Rates.");
    }
    if (mode === "wacc") {
      out.currentDe = val("de", stock.de);
      out.de = own.target_de ? own.target_de.value : out.currentDe;
      out.isTarget = !!own.target_de;
      if (out.de === null) {
        other++;
        problems.push("Its own D/E is missing. Enter it, or a target D/E.");
      } else if (out.de > 0) {
        const before = problems.length;
        if (own.rating) out.credit = { ...spreadFor(own.rating.value, spreads), from: "rating", actual: own.rating.value };
        else {
          out.cover = val("cover", stock.cover);
          if (out.cover === null) {
            other++;
            problems.push("It has debt, but no interest cover. Enter its credit rating or its interest cover.");
          } else if (!num(stock.mcap_usd)) {
            other++;
            problems.push("Its size in US$ is missing, so Damodaran's table can't be chosen. Enter its credit rating.");
          } else {
            const small = stock.mcap_usd < rules.small_usd, r = ratingFromCover(out.cover, small, spreads);
            out.credit = r && { rating: r.rating, spread: r.spread, from: small ? "small" : "large" };
            if (out.cover < 1.5) warnings.push(`Its interest cover is only ${out.cover.toFixed(1)}x, so the estimated rating may reflect an unusual year. Check it, or enter its actual rating.`);
            if (out.isTarget) warnings.push("The estimated rating uses today's interest cover, not what it would be at the target D/E.");
          }
        }
        if (problems.length === before && !num(out.credit?.spread)) {
          other++;
          problems.push("The credit spread table (inputs/credit_spreads.csv) is missing or incomplete.");
        }
      }
    }
    if (waiting.size) problems.unshift(`The next data update will fetch ${[...waiting].join(", ")}.`);
    if (problems.length) {
      out.status = other ? "incomplete" : "waiting";
      return out;
    }
    out.status = "ok";
    if (mode === "coe") {
      out.beta = out.businesses.reduce((a, b) => a + b.share * b.beta, 0);
      out.coe = out.rf + out.beta * out.erp;
      return out;
    }
    out.operating = out.businesses.reduce((a, b) => a + b.share * b.operating, 0);
    out.beta = lever(out.operating, out.de, tax);
    out.coe = out.rf + out.beta * out.erp;
    out.wd = out.de / (1 + out.de);
    out.we = 1 - out.wd;
    out.kd = out.de > 0 ? out.rf + out.credit.spread : null;
    out.kdAfter = out.kd === null ? null : out.kd * (1 - tax);
    out.wacc = out.we * out.coe + (out.kd === null ? 0 : out.wd * out.kdAfter);
    if (num(stock.cash) && num(stock.beta) && num(out.currentDe)) out.withCash = lever(out.operating * (1 - stock.cash), out.currentDe, tax);
    return out;
  }
  root.SMIF_WACC = {
    FORMAT,
    MODES,
    MARKETS,
    RATINGS,
    NEAREST,
    FIXES,
    OWN,
    LIMITS,
    toSymbol,
    marketOf,
    entry,
    isEmpty,
    empty,
    normalise,
    mean,
    median,
    lever,
    unlever,
    ratingFromCover,
    spreadFor,
    defaultMode,
    peerNumbers,
    build
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
