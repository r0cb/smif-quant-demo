(function() {
  const S = window.SMIF, W = window.SMIF_WACC;
  if (!S.data || !W) return;
  const isNum = S.isNum, clone = (x) => JSON.parse(JSON.stringify(x));
  const DRAFT = "smifdemo.wacc.draft.v1";
  const data = () => S.data.wacc || null;
  const blank = () => ({ mode: "", mode_why: "", note: "", businesses: [], fixes: {}, own: {} });
  let saved = data()?.team?.stocks ? clone(data().team) : W.empty();
  let draft = {}, bases = {}, server = null, fetched = false, saving = false;
  let ric = null, message = null, form = null, box = null;
  let adds = {};
  try {
    const d = null;
    if (d && d.draft) {
      draft = d.draft;
      bases = d.bases || {};
    }
  } catch (e) {
  }
  const storeDraft = () => {
    try {
      if (Object.keys(draft).length) localStorage.setItem(DRAFT, JSON.stringify({ draft, bases }));
      else localStorage.removeItem(DRAFT);
    } catch (e) {
    }
  };
  const version = (r) => saved.updated?.[r]?.v || 0;
  const entryOf = (r) => draft[r] || saved.stocks?.[r] || blank();
  const unsaved = (r) => r in draft;
  const drop = (r) => {
    delete draft[r];
    delete bases[r];
    storeDraft();
  };
  const newId = () => "b-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const tickerOf = (r) => r.split(".")[0];
  const pct = (x, d = 1) => S.pct(x, d);
  const beta = (x, d = 2) => S.fmt(x, d, false);
  const times = (x) => isNum(x) ? `${x.toFixed(1)}x` : "–";
  const bn = (x) => !isNum(x) ? "–" : x >= 1e11 ? `A$${Math.round(x / 1e9)}bn` : `A$${(x / 1e9).toFixed(1)}bn`;
  const day = (d) => d ? (/* @__PURE__ */ new Date(String(d).slice(0, 10) + "T00:00:00Z")).toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "unknown date";
  const month = (m) => m ? (/* @__PURE__ */ new Date(m + "-01T00:00:00Z")).toLocaleDateString("en-AU", { timeZone: "UTC", month: "long", year: "numeric" }) : "unknown date";
  const asInput = (kind, v) => !isNum(v) ? "" : String(kind === "pct" ? +(v * 100).toFixed(4) : +v.toFixed(4));
  const typed = (kind, text) => {
    const t = String(text ?? "").replace(/[%x×,\s]/gi, "").replace("−", "-");
    if (t === "") return null;
    const n = Number(t);
    return !Number.isFinite(n) ? void 0 : kind === "pct" ? +(n / 100).toFixed(6) : n;
  };
  const wrong = (kind, [label, lo, hi], v) => v === void 0 ? `${label} must be a number.` : v !== null && (v < lo || v > hi) ? `${label} must be between ${kind === "pct" ? `${asInput(kind, lo)}% and ${asInput(kind, hi)}%` : `${lo} and ${hi}`}.` : "";
  const who = (x) => x?.by || x?.at ? `${x.by || "someone"}${x.at ? `, ${x.at}` : ""}` : "not saved yet";
  const credit = (verb, x) => `${x.by || x.at ? `${verb} by ${who(x)}` : "Not saved yet"}: ${x.why}`;
  function rates() {
    const cur = S.adoptedRates ? S.adoptedRates() : null, r = cur?.results || {};
    return { rf: isNum(r.rf) ? r.rf / 100 : null, erp: isNum(r.erp) ? r.erp / 100 : null, at: cur?.adopted || "", beta: cur?.beta || "blume" };
  }
  function stockData(r) {
    const s = S.byRic.get(r), p = data().peers[r], usd = data().rules.audusd;
    return {
      ric: r,
      key: p?.key || "",
      group: s?.group,
      bank: !!s?.bank,
      beta: s?.risk?.["Beta (3y)"],
      mcap_usd: isNum(s?.mcap) && isNum(usd) ? s.mcap * usd : null,
      cover: s?.m?.["Interest cover"],
      de: p?.de,
      cash: p?.cash
    };
  }
  const buildWith = (r, entry) => W.build(stockData(r), entry, data().peers, rates(), data().rules, data().spreads);
  function ownBeta(r) {
    const raw = S.byRic.get(r)?.risk?.["Beta (3y)"], q = rates();
    if (!isNum(raw)) return null;
    const b = q.beta === "raw" ? raw : 0.67 * raw + 0.33;
    return { beta: b, coe: isNum(q.rf) && isNum(q.erp) ? q.rf + b * q.erp : null, name: q.beta === "raw" ? "raw" : "Blume-adjusted" };
  }
  const analyst = (r) => {
    const v = S.dcf ? S.dcf.of(r).merged.wacc?.value : null;
    return isNum(v) ? v : null;
  };
  const conditional = () => Object.entries(S.data.views?.stocks || {}).filter(([, v]) => v.conditional).map(([r]) => r);
  const stocks = () => [.../* @__PURE__ */ new Set([
    ...S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric)).map((s) => s.ric),
    ...conditional()
  ])].filter((r) => S.byRic.has(r));
  function suggestions(r, b) {
    const me = S.byRic.get(r), used = new Set(b.peers.map((p) => p.symbol)), key = data().peers[r]?.key;
    if (!me?.group || !isNum(me.mcap)) return [];
    return S.data.universe.filter((s) => s.group === me.group && s.ric !== r && isNum(s.mcap) && s.mcap > 0 && !used.has(s.ric) && !(key && data().peers[s.ric]?.key === key)).sort((a, c) => Math.abs(Math.log(a.mcap / me.mcap)) - Math.abs(Math.log(c.mcap / me.mcap))).slice(0, 8);
  }
  const say = (kind, text, buttons) => {
    message = { kind, text, buttons };
    draw();
  };
  const clean = (r, text) => text.startsWith(r + ": ") ? text[r.length + 2].toUpperCase() + text.slice(r.length + 3) : text;
  function change(fn) {
    if (S.DEMO) {
      S.demoNote();
      return;
    }
    const e = clone(entryOf(ric));
    let next;
    try {
      fn(e);
      next = W.entry(ric, e);
    } catch (err) {
      say("err", clean(ric, err.message));
      return false;
    }
    const was = W.entry(ric, saved.stocks?.[ric] || blank());
    if (JSON.stringify(next) === JSON.stringify(was)) drop(ric);
    else {
      if (!(ric in bases)) bases[ric] = version(ric);
      draft[ric] = next;
      storeDraft();
    }
    form = null;
    message = null;
    draw();
    return true;
  }
  function signed(entry, by, at) {
    const e = clone(entry), sign = (x) => {
      if (!x.by) {
        x.by = by;
        x.at = at;
      }
    };
    e.businesses.forEach((b) => b.peers.forEach(sign));
    Object.values(e.fixes).forEach((f) => Object.values(f).forEach(sign));
    Object.values(e.own).forEach(sign);
    return e;
  }
  async function fetchLatest() {
    fetched = true;
    const b = await S.backend();
    server = b.mode === "file" ? null : b.mode;
    if (!server || !data()) return;
    try {
      const j = await S.api("/api/wacc");
      if (j && j.stocks) took(j);
    } catch (e) {
    }
  }
  function took(doc) {
    saved = doc;
    data().team = doc;
    draw();
    S.dcf?.refresh?.();
  }
  async function save() {
    if (saving || !unsaved(ric)) return;
    const r = ric, by = S.userName();
    if (!by) return say("err", "Not saved: add your name, so the team can see who chose these numbers.");
    saving = true;
    try {
      if (!fetched) await fetchLatest();
      const now = /* @__PURE__ */ new Date(), opts = { timeZone: "Australia/Sydney" };
      const at = `${now.toLocaleDateString("en-CA", opts)} ${now.toLocaleTimeString("en-GB", { ...opts, hour: "2-digit", minute: "2-digit" })}`;
      const entry = signed(draft[r], by, at);
      if (!server) {
        const doc = clone(saved);
        if (W.isEmpty(entry)) delete doc.stocks[r];
        else doc.stocks[r] = entry;
        const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), download: "wacc.json" });
        document.body.append(a);
        a.click();
        a.remove();
        return say("ok", "Downloaded wacc.json. Put it in the dashboard's inputs folder so everyone gets it with the next update.");
      }
      const j = await S.api("/api/wacc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ric: r, entry, base: bases[r] ?? version(r), by })
      });
      if (j.conflict) return say("warn", `Not saved: ${j.by || "someone"} saved ${tickerOf(r)} at ${j.at || "an unknown time"}, after you started. Which version should the fund keep?`, [
        ["Use theirs", () => {
          drop(r);
          message = null;
          fetchLatest();
          draw();
        }],
        ["Keep mine", () => {
          bases[r] = j.v;
          storeDraft();
          message = null;
          save();
        }]
      ]);
      if (!j.ok) return say("err", clean(r, j.error || "Not saved."));
      drop(r);
      message = { kind: "ok", text: `Saved ${tickerOf(r)}'s build-up${j.saved ? ` at ${j.saved}` : ""}.` };
      took(j.doc);
    } catch (e) {
      say("err", e.message);
    } finally {
      saving = false;
    }
  }
  function pick(r, scroll) {
    ric = r;
    form = null;
    message = null;
    adds = {};
    draw();
    if (scroll) box?.querySelector(".wc-detail")?.scrollIntoView({ block: "start" });
  }
  S.renderWacc = function(panel) {
    if (!data()) {
      box = null;
      panel.replaceChildren(S.el(
        "div",
        { class: "page" },
        S.el("h2", { text: "Macro: WACC" }),
        S.el("p", { class: "empty", text: "No peer data yet. It arrives with the next data update (Inputs › Update data)." })
      ));
      return;
    }
    if (!fetched) fetchLatest();
    if (S.ratesLatest) S.ratesLatest().then(draw);
    box = S.el("div", { class: "page wc-page" });
    panel.replaceChildren(box);
    draw();
  };
  function draw() {
    if (!box || !box.isConnected || S.current !== "macro" || S.subOf("macro") !== "wacc") return;
    const list = stocks();
    if (!ric || !list.includes(ric)) ric = list.find((r) => saved.stocks?.[r]) || list[0] || null;
    const keep = box.contains(document.activeElement) ? document.activeElement.getAttribute("data-f") : null;
    const scrolled = box.querySelector(".wc-scroll")?.scrollLeft || 0;
    box.replaceChildren(...[
      S.el("h2", { text: "Macro: WACC" }),
      S.el("p", { class: "lead", text: "What each stock's WACC should be, built up from its peers. Their betas are averaged, their debt and cash are taken out, then the stock's own debt is put back in." }),
      rulesCard(),
      howTo(),
      tableCard(list),
      ric ? detail() : null
    ].filter(Boolean));
    box.querySelector(".wc-scroll").scrollLeft = scrolled;
    if (keep) box.querySelector(`[data-f="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
  }
  function rulesCard() {
    const q = rates(), rules = data().rules;
    return S.el(
      "div",
      { class: "tiles wc-rules" },
      S.tile("Risk-free rate", pct(q.rf, 2), q.at ? `Macro › Rates, adopted ${day(q.at)}` : "Adopt one on Macro › Rates"),
      S.tile("Equity risk premium", pct(q.erp, 2), q.at ? `Macro › Rates, adopted ${day(q.at)}` : "Adopt one on Macro › Rates"),
      S.tile("Tax rate", pct(rules.tax, 0), "Unless a stock has its own"),
      S.tile("Peers per business", `${rules.good_peers}+`, `${rules.min_peers} at the least`),
      S.tile("Credit spreads", "Damodaran", month(data().spreads_as_of))
    );
  }
  const howTo = () => {
    const rules = data().rules;
    return S.howTo(
      "This is Aswath Damodaran's bottom-up beta. One stock's own beta is a noisy estimate. The average of many similar companies' betas is much steadier, so it's used instead.",
      "For each business: take a simple average of the peers' betas, take out debt using their median D/E, then take out cash using their median cash share. Combine the businesses by their share of the company's value. Then put back the stock's own debt (its current or target D/E).",
      "The stock's own cash isn't put back, because a DCF of the business adds cash at the end.",
      "Peers' betas use 3 years of weekly returns against their own market's index, and aren't Blume-adjusted. ASX 300 peers use the dashboard's beta. If a company also trades on the ASX, use its ASX listing. A beta against a small market can be skewed when the company makes up a lot of that market: Fisher & Paykel Healthcare's beta was about 1.4 against New Zealand's index, but 0.6 against the ASX 300 (November 2026).",
      "± is the standard error: the beta's likely range from chance alone. The average's ± assumes peers' errors are unrelated. They often aren't, so its real range is wider.",
      "Debt and cash come from each company's latest accounts on Yahoo. In the companies checked, debt includes leases. Check important numbers against the company's accounts.",
      `Cost of debt is the risk-free rate plus a spread for the company's credit rating. Without its actual rating, Damodaran estimates one from interest cover (EBIT ÷ interest). He uses a stricter table for smaller companies, here those worth under US$${rules.small_usd / 1e9}bn.`,
      "Banks and insurers get a cost of equity only. For them debt is part of the business, so their peers' betas are averaged as they are."
    );
  };
  const STATUS = { ok: ["Complete", "ok"], none: ["No peers yet", ""], waiting: ["Waiting for data", "warn"], incomplete: ["Not finished", "warn"] };
  function tableCard(list) {
    const head = ["Stock", "Status", "Peers", "Business beta", "D/E", "Beta", "Cost of equity", "Debt after tax", "Debt share", "WACC", "Analyst's", "Analyst's less ours"];
    const rows = list.map((r) => {
      const b = buildWith(r, entryOf(r)), s = S.byRic.get(r), ok = b.status === "ok", coeOnly = b.mode === "coe", mine = analyst(r);
      const own = ok ? null : ownBeta(r), ours = ok ? coeOnly ? b.coe : b.wacc : null;
      const [words, cls] = STATUS[b.status], n = d3.sum(b.businesses, (x) => x.n);
      const gap = isNum(mine) && isNum(ours) ? mine - ours : null;
      return S.el(
        "tr",
        { class: r === ric ? "on" : "", onclick: () => pick(r, true) },
        S.el(
          "td",
          { class: "l" },
          S.el("button", {
            class: "wc-pick",
            "data-f": "pick-" + r,
            "aria-pressed": String(r === ric),
            "aria-label": `${s.name}: show its build-up`,
            onclick: (ev) => {
              ev.stopPropagation();
              pick(r, true);
            }
          }, S.el("b", { text: tickerOf(r) })),
          S.isHeld(r) ? null : S.el("span", { class: "note", text: " conditional" })
        ),
        S.el(
          "td",
          { class: "l" },
          S.el("span", { class: "wc-state " + cls, text: words }),
          S.el("span", { class: "note", text: [coeOnly ? "cost of equity only" : "", b.warnings.length ? `${b.warnings.length} to check` : "", unsaved(r) ? "not saved" : ""].filter(Boolean).map((t) => ` · ${t}`).join("") })
        ),
        S.el("td", { text: n ? String(n) : "–" }),
        S.el("td", { text: ok && !coeOnly ? beta(b.operating) : "–" }),
        S.el("td", { text: ok && !coeOnly ? pct(b.de, 0) : "–", title: ok && b.isTarget ? "Target D/E" : null }),
        S.el("td", { class: ok ? "" : "wc-own", text: ok ? beta(b.beta) : own ? beta(own.beta) : "–", title: own ? `Its own ${own.name} beta, until it has peers` : null }),
        S.el("td", { class: ok ? "" : "wc-own", text: ok ? pct(b.coe) : own ? pct(own.coe) : "–", title: own ? `From its own ${own.name} beta, until it has peers` : null }),
        S.el("td", { text: ok && isNum(b.kdAfter) ? pct(b.kdAfter) : "–" }),
        S.el("td", { text: ok && !coeOnly ? pct(b.wd, 0) : "–" }),
        S.el("td", {}, S.el("b", { text: ok && !coeOnly ? pct(b.wacc) : "–" })),
        S.el("td", { text: pct(mine) }),
        S.el("td", { text: isNum(gap) ? `${S.fmt(gap * 100, 1)} pts` : "–", title: isNum(gap) && coeOnly ? "Compared with the cost of equity" : null })
      );
    });
    return S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Holdings and conditional buys" }),
      S.el("p", { class: "sub", text: "Choose a stock to see how its number is built. Grey numbers use the stock's own beta until its build-up is finished. They're not a WACC." }),
      S.el("div", { class: "wc-scroll" }, S.el(
        "table",
        { class: "plain wc-table" },
        S.el("thead", {}, S.el("tr", {}, ...head.map((h, i) => S.el("th", { class: i < 2 ? "l" : "", scope: "col", text: h })))),
        S.el("tbody", {}, ...rows)
      ))
    );
  }
  function detail() {
    const e = entryOf(ric), b = buildWith(ric, e), s = S.byRic.get(ric), info = saved.updated?.[ric];
    const changed = unsaved(ric);
    const bar = S.el(
      "div",
      { class: "wc-bar" + (changed ? " on" : "") },
      S.el("span", { class: "note", text: changed ? "You have unsaved changes. Only you can see them." : info ? `Last saved by ${who(info)}.` : "Nothing saved yet." }),
      changed ? S.el("button", { class: "btn primary", "data-f": "save", text: "Save", onclick: save }) : null,
      changed ? S.el("button", { class: "btn", "data-f": "discard", text: "Discard changes", onclick: () => {
        drop(ric);
        form = null;
        message = null;
        draw();
      } }) : null
    );
    const msg = message ? S.el(
      "div",
      { class: `msg ${message.kind}`, role: "status" },
      message.text,
      message.buttons ? S.el("div", { class: "cal-actions" }, ...message.buttons.map(([t, fn]) => S.el("button", { class: "btn", text: t, onclick: fn }))) : null
    ) : null;
    return S.el(
      "section",
      { class: "wc-detail", "aria-label": `${s.name}'s build-up` },
      // stays in view while you scroll through the cards, so a message is never off the screen
      changed || msg ? S.el("div", { class: "wc-top" }, changed ? bar : null, msg) : null,
      S.el(
        "div",
        { class: "card" },
        S.el("h3", { text: `${tickerOf(ric)} · ${s.name}` }),
        summary(b),
        changed ? null : bar,
        b.problems.length ? S.el(
          "div",
          { class: "wc-notes warn" },
          S.el("b", { text: b.status === "waiting" ? "Waiting for data" : "Still needed" }),
          S.el("ul", {}, ...b.problems.map((t) => S.el("li", { text: t })))
        ) : null,
        b.warnings.length ? S.el("div", { class: "wc-notes" }, S.el("b", { text: "Check" }), S.el("ul", {}, ...b.warnings.map((t) => S.el("li", { text: t })))) : null
      ),
      peersCard(e, b),
      S.el("div", { class: "grid-2 wc-two" }, stepsCard(b), ownCard(e, b))
    );
  }
  function summary(b) {
    const mine = analyst(ric), coeOnly = b.mode === "coe";
    if (b.status !== "ok") {
      const own = ownBeta(ric);
      return S.el(
        "div",
        { class: "tiles small" },
        S.tile(coeOnly ? "Cost of equity" : "WACC", "–", b.status === "none" ? "Add peers below to build it" : STATUS[b.status][0]),
        own ? S.tile("Cost of equity from its own beta", pct(own.coe), `${own.name} beta of ${beta(own.beta)}. Not a WACC.`) : null,
        S.tile(coeOnly ? "Analyst's cost of equity" : "Analyst's WACC", pct(mine), "From their DCF assumptions")
      );
    }
    const ours = coeOnly ? b.coe : b.wacc;
    return S.el(
      "div",
      { class: "tiles small" },
      S.tile(coeOnly ? "Cost of equity" : "WACC", pct(ours, 2), coeOnly ? "No WACC for banks and insurers" : `${pct(b.we, 0)} equity, ${pct(b.wd, 0)} debt`),
      coeOnly ? null : S.tile("Cost of equity", pct(b.coe, 2), `Beta of ${beta(b.beta)}`),
      coeOnly ? S.tile("Beta", beta(b.beta), "The peers' average, with their debt") : S.tile("Debt after tax", pct(b.kdAfter, 2), b.credit ? `${b.credit.actual || b.credit.rating} rating` : "No debt"),
      S.tile(
        coeOnly ? "Analyst's cost of equity" : "Analyst's WACC",
        pct(mine, 2),
        isNum(mine) ? `${S.fmt((mine - ours) * 100, 2)} pts against ours` : "None in their DCF assumptions yet"
      )
    );
  }
  const field = (label, node, hint) => S.el("label", { class: "cal-field" }, S.el("span", { text: label }), node, hint ? S.el("small", { text: hint }) : null);
  const input = (o, key, id, attrs = {}) => {
    const n = S.el("input", { type: "text", maxlength: 400, "data-f": id, ...attrs, oninput: (ev) => {
      o[key] = ev.target.value;
    } });
    n.value = o[key] ?? "";
    return n;
  };
  const formBox = (title, submit, ...fields) => S.el(
    "form",
    { class: "wc-form", onsubmit: (ev) => {
      ev.preventDefault();
      submit();
    } },
    S.el("b", { text: title }),
    ...fields,
    S.el(
      "div",
      { class: "cal-actions" },
      S.el("button", { class: "btn primary", type: "submit", text: "Use this" }),
      S.el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => {
        form = null;
        message = null;
        draw();
      } })
    )
  );
  function openForm(f) {
    form = f;
    message = null;
    draw();
    box.querySelector(".wc-form input, .wc-form select")?.focus({ preventScroll: true });
  }
  const small = (text, label, id, fn) => S.el("button", { class: "linkish", "data-f": id, text, "aria-label": label, onclick: fn });
  function peersCard(e, b) {
    const first = { id: "", name: "Whole company", weight: null, why: "", peers: [] };
    const list = e.businesses.length ? e.businesses : [first], many = list.length > 1;
    return S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Peers" }),
      S.el("p", { class: "sub", text: `Choose companies with similar businesses. Aim for ${data().rules.good_peers} or more. Grey chips are ASX 300 companies in the same industry group, closest in size first. They're only suggestions, and none are used until you add them.` }),
      ...list.map((x, i) => businessBox(x, b.businesses[i] || null, many)),
      form?.kind === "biz" && !form.id ? bizForm(many) : S.el("button", { class: "btn", "data-f": "add-biz", text: "Add another business", onclick: () => openForm({ kind: "biz", id: "", name: "", share: "", why: "" }) })
    );
  }
  function bizForm() {
    const f = form, others = entryOf(ric).businesses.filter((x) => x.id !== f.id).length;
    return formBox(
      f.id ? "Change this business" : "Add a business",
      () => {
        const share = typed("pct", f.share);
        if (share === void 0 || share > 1 || share <= 0 && share !== null) return say("err", "Its share of value must be more than 0% and at most 100%.");
        change((e) => {
          if (!e.businesses.length && !f.id) e.businesses.push({ id: newId(), name: "Main business", weight: null, why: "", peers: [] });
          const next = { name: f.name, weight: share, why: f.why };
          if (f.id) Object.assign(e.businesses.find((x) => x.id === f.id), next);
          else e.businesses.push({ id: newId(), peers: [], ...next });
        });
      },
      field("Name", input(f, "name", "biz-name", { maxlength: 80, placeholder: "For example, Supermarkets" })),
      field(
        "Share of the company's value (%)",
        input(f, "share", "biz-share", { inputmode: "decimal", placeholder: "For example, 60" }),
        others || !f.id ? "Use its share of value, not sales. All the shares must add up to 100%." : "Only needed if there's more than one business."
      ),
      field("How you estimated it", input(f, "why", "biz-why", { placeholder: "For example, each division's EBIT × its peers' EV/EBIT" }))
    );
  }
  function businessBox(x, r, many) {
    const head = S.el(
      "div",
      { class: "wc-bhead" },
      S.el("h4", { text: x.name }),
      many ? S.el("span", { class: "note", text: x.weight === null ? "No share of value yet" : `${pct(x.weight, 1)} of its value${x.why ? `: ${x.why}` : ""}` }) : null,
      x.id ? small("Edit", `Edit ${x.name}`, `biz-${x.id}`, () => openForm({ kind: "biz", id: x.id, name: x.name, share: asInput("pct", x.weight), why: x.why })) : null,
      x.id ? small("Remove", `Remove ${x.name} and its peers`, `bizx-${x.id}`, () => change((e) => {
        e.businesses = e.businesses.filter((y) => y.id !== x.id);
      })) : null
    );
    const coeOnly = buildWith(ric, entryOf(ric)).mode === "coe";
    const cols = ["Peer", "Beta", ...coeOnly ? [] : ["D/E", "Cash share"], "Value", "Accounts", "Why", ""];
    return S.el(
      "div",
      { class: "wc-biz" },
      head,
      form?.kind === "biz" && form.id && form.id === x.id ? bizForm() : null,
      x.peers.length ? S.el("div", { class: "wc-scroll2" }, S.el(
        "table",
        { class: "plain wc-peers" },
        S.el("thead", {}, S.el("tr", {}, ...cols.map((h) => S.el("th", { class: ["Peer", "Why", "Accounts", ""].includes(h) ? "l" : "", scope: "col", text: h })))),
        S.el(
          "tbody",
          {},
          ...(r ? r.rows : []).flatMap((p) => peerRows(x, p, coeOnly, cols.length)),
          r?.ready ? S.el(
            "tr",
            { class: "total-row" },
            S.el("td", { class: "l", text: coeOnly ? "Average" : "Average beta, median ratios" }),
            S.el("td", { text: beta(r.beta) + (isNum(r.se) ? ` ±${r.se.toFixed(2)}` : "") }),
            ...coeOnly ? [] : [S.el("td", { text: pct(r.de) }), S.el("td", { text: pct(r.cash) })],
            S.el("td"),
            S.el("td"),
            S.el("td"),
            S.el("td")
          ) : null
        )
      )) : S.el("p", { class: "note", text: "No peers yet." }),
      addBox(x)
    );
  }
  function peerRows(x, p, coeOnly, width) {
    const d = p.data, fix = entryOf(ric).fixes[p.symbol] || {}, id = `${x.id}-${p.symbol}`;
    const num = (k, show) => S.el(
      "td",
      {
        class: p.fixed.includes(k) ? "wc-fixed" : "",
        title: p.fixed.includes(k) ? `${credit("Corrected", fix[k])} (the data says ${isNum(d?.[k]) ? show(d[k]) : "nothing"})` : null
      },
      isNum(p[k]) ? show(p[k]) : "missing",
      p.fixed.includes(k) ? S.el("sup", { text: "edited" }) : null
    );
    const from = d ? `${d.market}${d.src === "dashboard" ? ", the dashboard's beta" : `, beta against ${data().rules.indices[d.market] || "its index"}`}` : W.marketOf(p.symbol);
    const rows = [S.el(
      "tr",
      { class: `wc-peer ${p.state}` },
      S.el("td", { class: "l", title: from }, S.el("b", { text: p.symbol }), " ", S.el("span", { class: "note", text: d?.name || "" })),
      S.el(
        "td",
        { class: p.fixed.includes("beta") ? "wc-fixed" : "", title: p.fixed.includes("beta") ? `${credit("Corrected", fix.beta)} (the data says ${isNum(d?.beta) ? beta(d.beta) : "nothing"})` : isNum(d?.n) ? `${d.n} weeks to ${day(d.to)}` : null },
        isNum(p.beta) ? beta(p.beta) : "missing",
        p.fixed.includes("beta") ? S.el("sup", { text: "edited" }) : isNum(d?.se) ? S.el("span", { class: "note", text: ` ±${d.se.toFixed(2)}` }) : null
      ),
      ...coeOnly ? [] : [num("de", (v) => pct(v)), num("cash", (v) => pct(v))],
      S.el("td", { text: bn(d?.mcap) }),
      S.el("td", {
        class: "l note" + (d?.kept ? " wc-kept" : ""),
        title: d?.kept ? `Yahoo's latest data couldn't be used, so this is from ${day(d.at)}. ${d.kept}` : d?.at ? `Fetched ${day(d.at)}` : null,
        text: d?.accounts ? day(d.accounts) + (d.kept ? " (kept)" : "") : "–"
      }),
      S.el("td", { class: "l wc-why", title: `${p.why} (${who(p)})` }, p.state === "off" ? S.el("b", { text: "Left out: " }) : null, p.why),
      S.el(
        "td",
        { class: "l wc-acts" },
        small("Correct", `Correct ${p.symbol}'s numbers`, `fix-${id}`, () => openForm({
          kind: "fix",
          id,
          symbol: p.symbol,
          data: d,
          ...Object.fromEntries(Object.keys(W.FIXES).map((k) => [k, fix[k] ? asInput(k === "beta" ? "n" : "pct", fix[k].value) : ""])),
          why: Object.values(fix)[0]?.why || ""
        })),
        small(p.on ? "Leave out" : "Use", `${p.on ? "Leave out" : "Use"} ${p.symbol}`, `off-${id}`, () => openForm({ kind: "off", id, symbol: p.symbol, on: !p.on, why: "" })),
        small("Remove", `Remove ${p.symbol}`, `rm-${id}`, () => change((e) => {
          const biz = e.businesses.find((y) => y.id === x.id);
          biz.peers = biz.peers.filter((y) => y.symbol !== p.symbol);
          if (!e.businesses.some((y) => y.peers.some((z) => z.symbol === p.symbol))) delete e.fixes[p.symbol];
          if (e.businesses.length === 1 && !biz.peers.length && biz.weight === null) e.businesses = [];
        }))
      )
    )];
    if (p.problem) rows.push(S.el("tr", { class: "wc-prob" }, S.el("td", { class: "l", colspan: String(width), text: p.problem })));
    if (form && form.id === id) rows.push(S.el("tr", { class: "wc-formrow" }, S.el("td", { class: "l", colspan: String(width) }, form.kind === "fix" ? fixForm(coeOnly) : offForm(x))));
    return rows;
  }
  function offForm(x) {
    const f = form;
    return formBox(f.on ? `Use ${f.symbol}` : `Leave out ${f.symbol}`, () => change((e) => {
      Object.assign(e.businesses.find((y) => y.id === x.id).peers.find((y) => y.symbol === f.symbol), { on: f.on, why: f.why, by: "", at: "" });
    }), field("Why", input(f, "why", "off-why", { placeholder: f.on ? "Why it's a good peer" : "For example, a takeover bid is holding its price steady" })));
  }
  function fixForm(coeOnly) {
    const f = form, keys = Object.keys(W.FIXES).filter((k) => !coeOnly || k === "beta"), kind = (k) => k === "beta" ? "n" : "pct";
    return formBox(
      `Correct ${f.symbol}'s numbers`,
      () => {
        const values = {};
        for (const k of keys) {
          values[k] = typed(kind(k), f[k]);
          const bad = wrong(kind(k), W.FIXES[k], values[k]);
          if (bad) return say("err", bad);
        }
        change((e) => {
          const old = e.fixes[f.symbol] || {}, next = { ...old };
          for (const k of keys) {
            if (values[k] === null) delete next[k];
            else if (!old[k] || old[k].value !== values[k] || old[k].why !== f.why.trim())
              next[k] = { value: values[k], why: f.why, was: isNum(f.data?.[k]) ? f.data[k] : null, by: "", at: "" };
          }
          e.fixes[f.symbol] = next;
        });
      },
      S.el("div", { class: "wc-cols" }, ...keys.map((k) => field(
        W.FIXES[k][0] + (k === "beta" ? " (raw)" : " (%)"),
        input(f, k, "fix-" + k, { inputmode: "decimal", placeholder: isNum(f.data?.[k]) ? `${asInput(kind(k), k === "beta" ? +f.data[k].toFixed(2) : +f.data[k].toFixed(3))} in the data` : "Missing" })
      ))),
      field(
        "Why, and where the number comes from",
        input(f, "why", "fix-why", { placeholder: "For example, its 2026 annual report, page 112" }),
        "Leave a box empty to use the data. The reason covers every number you enter here."
      )
    );
  }
  function addBox(x) {
    const a = adds[x.id] || (adds[x.id] = { market: "ASX", ticker: "", why: "" }), key = x.id || "first";
    const add = () => {
      const symbol = W.toSymbol(a.ticker, a.market);
      if (!symbol) return say("err", a.ticker.trim() ? `"${a.ticker.trim()}" isn't a valid ticker (market: ${a.market}).` : "Enter the peer's ticker.");
      const ok = change((e) => {
        let biz = e.businesses.find((y) => y.id === x.id);
        if (!biz) e.businesses.push(biz = { id: newId(), name: x.name, weight: null, why: "", peers: [] });
        biz.peers.push({ symbol, on: true, why: a.why, by: "", at: "" });
      });
      if (ok) {
        adds = {};
        draw();
        box.querySelector(`[data-f="add-t-${CSS.escape(x.id || entryOf(ric).businesses[0]?.id || "first")}"]`)?.focus({ preventScroll: true });
      }
    };
    const market = S.el("select", { "data-f": `add-m-${key}`, onchange: (ev) => {
      a.market = ev.target.value;
    } }, ...Object.keys(W.MARKETS).map((m) => S.el("option", { value: m, text: m })));
    market.value = a.market;
    const near = suggestions(ric, x);
    return S.el(
      "div",
      { class: "wc-add" },
      S.el(
        "form",
        { class: "wc-addrow", onsubmit: (ev) => {
          ev.preventDefault();
          add();
        } },
        field("Market", market),
        field("Ticker", input(a, "ticker", `add-t-${key}`, { maxlength: 16, placeholder: "WOW", autocomplete: "off", spellcheck: "false" })),
        field("Why it's a peer", input(a, "why", `add-w-${key}`, { placeholder: "Similar products, customers and risks" })),
        S.el("button", { class: "btn", type: "submit", text: "Add peer" })
      ),
      near.length ? S.el("div", { class: "wc-near" }, S.el("span", { class: "note", text: "Suggested:" }), ...near.map((s) => S.el("button", {
        class: "chip",
        type: "button",
        title: `${s.name}, ${bn(s.mcap)}: fills in its ticker. Then say why it's a peer.`,
        text: s.ticker,
        onclick: () => {
          a.market = "ASX";
          a.ticker = s.ticker;
          draw();
          box.querySelector(`[data-f="add-w-${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
        }
      }))) : null
    );
  }
  function stepsCard(b) {
    const card = S.el("div", { class: "card" }, S.el("h3", { text: "Step by step" }));
    if (!b.businesses.some((x) => x.ready)) {
      card.append(S.el("p", { class: "note", text: "The steps appear once a business has at least two peers with all their numbers." }));
      return card;
    }
    const b3 = (x) => beta(x, 3), p2 = (x) => pct(x, 2), tax = (x) => `(1 − ${pct(x, 0)})`, many = b.businesses.length > 1, rows = [];
    const row = (name, working, result, note) => rows.push(S.el(
      "tr",
      {},
      S.el("td", { class: "l" }, name, note ? S.el("div", { class: "note", text: note }) : null),
      S.el("td", { class: "l wc-work", text: working }),
      S.el("td", {}, S.el("b", { text: result }))
    ));
    for (const x of b.businesses) {
      if (many) rows.push(S.el("tr", { class: "wc-sub" }, S.el("td", { class: "l", colspan: "3", text: x.name })));
      if (!x.ready) {
        rows.push(S.el("tr", {}, S.el("td", { class: "l note", colspan: "3", text: "Not ready: see what's still needed." })));
        continue;
      }
      row("Average beta", `${x.n} peers`, b3(x.beta), isNum(x.se) ? `±${x.se.toFixed(2)} from chance alone, if their errors are unrelated` : "");
      if (b.mode === "coe") continue;
      row("Take out debt", `${b3(x.beta)} ÷ (1 + ${tax(b.peerTax)} × ${pct(x.de)})`, b3(x.unlevered), "The peers' median D/E");
      row(
        "Take out cash",
        `${b3(x.unlevered)} ÷ (1 − ${pct(x.cash)})`,
        b3(x.operating),
        "The peers' median cash share" + (isNum(x.totals) ? `. Using their total debt, cash and value instead: ${b3(x.totals)}` : "")
      );
    }
    if (b.status === "ok") {
      const each = (k) => b.businesses.map((x) => `${pct(x.share, 0)} × ${b3(x[k])}`).join(" + ");
      if (many) rows.push(S.el("tr", { class: "wc-sub" }, S.el("td", { class: "l", colspan: "3", text: "Whole company" })));
      if (b.mode === "coe") {
        if (many) row("Combine", each("beta"), b3(b.beta));
        row("Cost of equity", `${p2(b.rf)} + ${b3(b.beta)} × ${p2(b.erp)}`, p2(b.coe));
      } else {
        if (many) row("Combine", each("operating"), b3(b.operating), "By share of value");
        row("Put its debt back", `${b3(b.operating)} × (1 + ${tax(b.tax)} × ${pct(b.de)})`, b3(b.beta), b.isTarget ? "Its target D/E" : "Its current D/E");
        row("Cost of equity", `${p2(b.rf)} + ${b3(b.beta)} × ${p2(b.erp)}`, p2(b.coe));
        if (b.kd !== null) {
          const c = b.credit;
          row("Cost of debt", `${p2(b.rf)} + ${p2(c.spread)}`, p2(b.kd), c.from === "rating" ? `The spread for its ${c.actual} rating${c.actual === c.rating ? "" : ` (Damodaran's closest is ${c.rating})`}` : `The spread for an estimated ${c.rating} rating: ${times(b.cover)} interest cover, on the table for ${c.from === "small" ? "smaller" : "large"} companies`);
          row("After tax", `${p2(b.kd)} × ${tax(b.tax)}`, p2(b.kdAfter));
        }
        row("WACC", `${pct(b.we)} equity × ${p2(b.coe)}${b.kd === null ? "" : ` + ${pct(b.wd)} debt × ${p2(b.kdAfter)}`}`, p2(b.wacc));
      }
    }
    card.append(
      S.el("div", { class: "wc-scroll2" }, S.el("table", { class: "plain wc-steps" }, S.el("tbody", {}, ...rows))),
      S.el("p", { class: "note", text: "The steps are rounded here, but not in the calculation." })
    );
    const raw = S.byRic.get(ric)?.risk?.["Beta (3y)"], se = data().peers[ric]?.se;
    if (b.status === "ok" && isNum(raw)) {
      const own = `${beta(raw)}${isNum(se) ? ` (±${se.toFixed(2)})` : ""}`;
      card.append(S.el("p", { class: "note", text: b.mode === "coe" ? `For comparison, its own regression beta is ${own}.` : isNum(b.withCash) ? `For comparison, its own regression beta is ${own}. That includes its cash, so compare it with ${beta(b.withCash)}: this beta with its cash put back, at its current D/E.` : `For comparison, its own regression beta is ${own}. It includes its cash, so it isn't directly comparable.` }));
    }
    return card;
  }
  function ownCard(e, b) {
    const s = S.byRic.get(ric), p = data().peers[ric] || {}, rules = data().rules, coeOnly = b.mode === "coe";
    const def = W.defaultMode(stockData(ric)), rows = [];
    const line = (key, label, value, source, act) => rows.push(
      S.el(
        "div",
        { class: "wc-own-row" },
        S.el("div", {}, S.el("span", { text: label }), S.el("div", { class: "note", text: source })),
        S.el("b", { text: value }),
        small("Change", `Change ${label}`, `own-${key}`, act)
      ),
      ...form?.kind === "own" && form.key === key ? [ownForm(def)] : []
    );
    line(
      "mode",
      "What to calculate",
      W.MODES[b.mode],
      e.mode ? `Chosen by the team: ${e.mode_why}` : def === "coe" ? "The default for banks and insurers" : "The default",
      () => openForm({ kind: "own", key: "mode", value: b.mode === "coe" ? "wacc" : "coe", why: "", set: !!e.mode })
    );
    const own = (key, label, kind, value, source, hint) => {
      const o = e.own[key], show = (v) => kind === "pct" ? pct(v) : kind === "x" ? times(v) : v || "–";
      line(
        key,
        label,
        show(o ? o.value : value),
        o ? `${credit("Entered", o)}${kind !== "rating" && isNum(value) ? ` (the data says ${show(value)})` : ""}` : source,
        () => openForm({
          kind: "own",
          key,
          label,
          type: kind,
          hint,
          was: isNum(value) ? value : null,
          set: !!o,
          value: o ? kind === "rating" ? o.value : asInput(kind, o.value) : kind === "rating" ? W.RATINGS[0] : "",
          why: o?.why || ""
        })
      );
    };
    if (!coeOnly) {
      own("de", "Current D/E", "pct", p.de, isNum(p.de) ? `Total debt of ${bn(p.debt)} (accounts to ${day(p.accounts)}) ÷ market value of ${bn(p.mcap)}` : p.pending ? "Waiting for data from the next update" : p.problem || "Yahoo doesn't have it", "Total debt, with leases ÷ market value of equity.");
      own("target_de", "Target D/E", "pct", null, "None, so the current D/E is used", "Use this if today's D/E isn't expected to last. It's then used for both the beta and the weights.");
      own("tax", "Its tax rate", "pct", rules.tax, "The fund's rule", "The rate on its next dollar of profit. For example, a property trust that pays no company tax may use 0.");
      own("peer_tax", "Its peers' tax rate", "pct", rules.tax, "The fund's rule", "One rate for all the peers, used when their debt is taken out.");
      own("cover", "Interest cover", "x", s.m?.["Interest cover"], isNum(s.m?.["Interest cover"]) ? "EBIT ÷ interest, from Refinitiv. Not needed if there's a credit rating." : "Refinitiv doesn't have it. Enter it, or the credit rating.", "EBIT ÷ interest. Use a normal year.");
      own(
        "rating",
        "Credit rating",
        "rating",
        null,
        b.credit && b.credit.from !== "rating" ? `Not entered. Estimated as ${b.credit.rating} from its interest cover.` : "Not entered",
        "Its S&P rating, or the matching one from Moody's or Fitch. This replaces the estimate."
      );
    }
    const note = S.el("textarea", {
      rows: 2,
      maxlength: W.LIMITS.note,
      "data-f": "note",
      "aria-label": "Notes",
      placeholder: "Anything the team should know about this build-up",
      onchange: (ev) => {
        const v = ev.target.value;
        change((x) => {
          x.note = v;
        });
      }
    });
    note.value = e.note;
    return S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Its own numbers" }),
      ...rows,
      coeOnly ? S.el("p", { class: "note", text: "Its debt, tax and credit rating aren't used." }) : null,
      S.el("h4", { class: "wc-h4", text: "Notes" }),
      note
    );
  }
  function ownForm(def) {
    const f = form;
    const back = f.set ? S.el("button", { class: "btn", type: "button", text: "Go back to the default", onclick: () => change((e) => {
      if (f.key === "mode") {
        e.mode = "";
        e.mode_why = "";
      } else delete e.own[f.key];
    }) }) : null;
    let node;
    if (f.key === "mode") {
      const o = formBox(`Calculate ${f.value === "coe" ? "the cost of equity only" : "a WACC"}`, () => change((e) => {
        if (f.value === def) {
          e.mode = "";
          e.mode_why = "";
        } else {
          e.mode = f.value;
          e.mode_why = f.why;
        }
      }), f.value === def ? S.el("p", { class: "note", text: "This is the default for this stock, so it doesn't need a reason." }) : field("Why", input(f, "why", "own-why", { placeholder: "Why this suits the company better" })));
      node = o;
    } else {
      let box2;
      if (f.type === "rating") {
        box2 = S.el("select", { "data-f": "own-value", onchange: (ev) => {
          f.value = ev.target.value;
        } }, ...W.RATINGS.map((r) => S.el("option", { value: r, text: r })));
        box2.value = f.value;
      } else box2 = input(f, "value", "own-value", { inputmode: "decimal", placeholder: isNum(f.was) ? `${asInput(f.type, f.type === "pct" ? +f.was.toFixed(3) : +f.was.toFixed(1))} now` : "" });
      node = formBox(
        f.label,
        () => {
          const v = f.type === "rating" ? f.value : typed(f.type, f.value);
          const bad = f.type === "rating" ? "" : wrong(f.type, W.OWN[f.key], v === null ? void 0 : v);
          if (bad) return say("err", bad);
          change((e) => {
            const old = e.own[f.key];
            if (!old || old.value !== v || old.why !== f.why.trim()) e.own[f.key] = { value: v, why: f.why, was: f.was, by: "", at: "" };
          });
        },
        field(f.type === "pct" ? "New value (%)" : f.type === "x" ? "New value (x)" : "Rating", box2, f.hint),
        field("Why, and where it comes from", input(f, "why", "own-why", { placeholder: "For example, its 2026 annual report, page 112" }))
      );
    }
    if (back) node.querySelector(".cal-actions").append(back);
    return node;
  }
  S.wacc = {
    /** The SAVED build-up (see waccmath.build), or null before there's any peer data. */
    of: (r) => data() && S.byRic.has(r) ? buildWith(r, saved.stocks?.[r] || null) : null,
    savedAt: (r) => saved.updated?.[r] || null,
    /** "wacc", or "coe" for a stock that only gets a cost of equity (most banks and insurers). */
    mode: (r) => {
      const s = S.byRic.get(r);
      return saved.stocks?.[r]?.mode || W.defaultMode({ bank: !!s?.bank, group: s?.group });
    },
    rates,
    open: (r) => {
      ric = r;
      form = null;
      message = null;
      adds = {};
      S.show("macro", "wacc");
      box?.querySelector(".wc-detail")?.scrollIntoView({ block: "start" });
    }
  };
  S.backend().then((b) => {
    if (b.mode !== "file" && !fetched) fetchLatest();
  });
})();
