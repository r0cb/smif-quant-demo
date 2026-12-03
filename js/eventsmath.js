(function(root) {
  const FORMAT = "SMIF calendar v1";
  const KINDS = {
    result: "Result",
    update: "Trading update",
    agm: "AGM or shareholder meeting",
    exdiv: "Ex-dividend",
    divpay: "Dividend paid",
    other: "Other"
  };
  const STATUSES = ["confirmed", "expected"];
  const MAX_ENTRIES = 60;
  const LIMITS = { id: 60, key: 120, title: 120, source: 300, note: 400, feed: 10, by: 120, at: 40 };
  const GROUPS = { result: "Results", meeting: "AGMs and updates", dividend: "Dividends", econ: "RBA, CPI and GDP" };
  const groupOf = (kind) => ({
    result: "result",
    agm: "meeting",
    update: "meeting",
    other: "meeting",
    exdiv: "dividend",
    divpay: "dividend",
    econ: "econ"
  })[kind] || "meeting";
  const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const text = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
  function isDate(v) {
    if (typeof v !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v) || v.startsWith("0000")) return false;
    const d = /* @__PURE__ */ new Date(v + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }
  function entries(ric, list) {
    if (!Array.isArray(list)) throw new Error(`The calendar dates for ${ric} must be a list.`);
    if (list.length > MAX_ENTRIES) throw new Error(`${ric} has more than ${MAX_ENTRIES} calendar dates.`);
    return list.map((e) => {
      if (!isObj(e)) throw new Error(`${ric}: each calendar date must be a set of fields.`);
      const t = Object.fromEntries(Object.entries(LIMITS).map(([k, n]) => [k, text(e[k], n)]));
      if (typeof e.kind !== "string" || !Object.hasOwn(KINDS, e.kind)) throw new Error(`${ric}: choose what kind of event it is.`);
      if (!t.title) throw new Error(`${ric}: give the event a name.`);
      if (!isDate(e.date)) throw new Error(`${ric}: '${t.title}' needs a date.`);
      if (!STATUSES.includes(e.status)) throw new Error(`${ric}: choose whether '${t.title}' is confirmed or expected.`);
      if (e.status === "confirmed" && !t.source) throw new Error(`${ric}: say where the confirmed date for '${t.title}' comes from.`);
      return {
        id: t.id,
        key: t.key,
        kind: e.kind,
        title: t.title,
        date: e.date,
        status: e.status,
        source: t.source,
        note: t.note,
        feed: isDate(t.feed) ? t.feed : "",
        by: t.by,
        at: t.at
      };
    });
  }
  const empty = () => ({ format: FORMAT, saved: null, stocks: {}, updated: {} });
  function normalise(doc) {
    if (!isObj(doc) || !isObj(doc.stocks)) throw new Error("The calendar dates file must have a 'stocks' section (one entry per ticker).");
    const out = { format: FORMAT, saved: text(doc.saved, 40) || null, stocks: {}, updated: {} };
    for (const [ric, u] of Object.entries(isObj(doc.updated) ? doc.updated : {}))
      if (isObj(u)) out.updated[ric.trim().toUpperCase()] = { by: text(u.by, 120), at: text(u.at, 40), v: Number.isInteger(u.v) ? Math.max(u.v, 0) : 0 };
    for (const [ric, list] of Object.entries(doc.stocks)) {
      const clean = entries(ric.trim().toUpperCase(), list);
      if (clean.length) out.stocks[ric.trim().toUpperCase()] = clean;
    }
    return out;
  }
  const utc = (iso2) => /* @__PURE__ */ new Date(iso2 + "T00:00:00Z");
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (day, n) => {
    const d = utc(day);
    d.setUTCDate(d.getUTCDate() + n);
    return iso(d);
  };
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  function sydneyToday(now = /* @__PURE__ */ new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(now).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }
  function monthWeeks(month, weekends) {
    const first = month + "-01", back = (utc(first).getUTCDay() + 6) % 7, n = weekends ? 7 : 5, weeks = [];
    for (let monday = addDays(first, -back); monday.slice(0, 7) <= month; monday = addDays(monday, 7)) {
      const week = Array.from({ length: n }, (_, i) => addDays(monday, i)).map((d) => d.slice(0, 7) === month ? d : null);
      if (week.some(Boolean)) weeks.push(week);
    }
    return weeks;
  }
  function months(from, to, max = 14) {
    const out = [];
    for (let m = from; m <= to && out.length < max; m = addDays(m + "-01", 32).slice(0, 7)) out.push(m);
    return out;
  }
  function merge(cal) {
    const out = [], byKey = /* @__PURE__ */ new Map(), own = [];
    for (const [ric, list] of Object.entries(cal?.team?.stocks || {}))
      for (const e of list) {
        if (!e.key) {
          own.push([ric, e]);
          continue;
        }
        const was = byKey.get(e.key);
        if (!was || String(e.at || "") >= String(was[1].at || "")) byKey.set(e.key, [ric, e]);
      }
    for (let i = own.length - 1; i >= 0; i--) {
      const [ric, e] = own[i];
      const f = e.kind === "result" && (cal?.feed || []).find((x) => x.ric === ric && x.kind === "result" && !byKey.has(x.key) && Math.abs(daysBetween(x.date, e.date)) <= 10);
      if (f) {
        byKey.set(f.key, own[i]);
        own.splice(i, 1);
      }
    }
    const teamEvent = (ric, e, f) => ({
      id: f ? f.key : e.key || `${ric}|${e.id}`,
      ric,
      kind: e.kind,
      title: e.title,
      date: e.date,
      alt: null,
      status: e.status,
      entry: e,
      feed: f || null,
      differs: !!f && e.date !== f.date && e.date !== f.alt,
      moved: !!f && !!e.feed && e.feed !== f.raw
    });
    for (const f of cal?.feed || []) {
      const t = byKey.get(f.key);
      if (t) {
        out.push(teamEvent(t[0], t[1], f));
        byKey.delete(f.key);
      } else out.push({
        id: f.key,
        ric: f.ric,
        kind: f.kind,
        title: f.title,
        date: f.date,
        alt: f.alt || null,
        status: f.alt ? "unclear" : "refinitiv",
        entry: null,
        feed: f,
        differs: false,
        moved: false
      });
    }
    for (const [ric, e] of [...byKey.values(), ...own]) out.push(teamEvent(ric, e, null));
    for (const m of cal?.market || [])
      out.push({
        id: m.key,
        ric: null,
        kind: "econ",
        title: m.title,
        date: m.date,
        alt: null,
        time: m.time || "",
        status: "confirmed",
        source: m.source || "",
        entry: null,
        feed: null,
        differs: false,
        moved: false
      });
    const order = { econ: 0, result: 1, update: 2, agm: 3, other: 4, exdiv: 5, divpay: 6 };
    return out.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || String(a.ric).localeCompare(String(b.ric)) || a.title.localeCompare(b.title));
  }
  const upcoming = (events, today) => events.filter((e) => (e.alt || e.date) >= today);
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function whenMonth(when) {
    const m = /^([a-z]{3,9})[\s-]+'?(\d{4}|\d{2})$/i.exec(String(when || "").trim());
    const k = m ? MONTHS.findIndex((x) => m[1].toLowerCase().startsWith(x)) : -1;
    return k < 0 ? null : `${m[2].length === 2 ? "20" + m[2] : m[2]}-${String(k + 1).padStart(2, "0")}`;
  }
  function checkpoints(event, theses, nextId) {
    if (event.kind !== "result") return [];
    const inMonths = /* @__PURE__ */ new Set([event.date.slice(0, 7), (event.alt || event.date).slice(0, 7)]);
    return (theses || []).flatMap((t) => (t.checkpoints || []).filter((c) => inMonths.has(whenMonth(c.when)) || event.id === nextId && /^next result$/i.test(String(c.when || "").trim())).map((c) => ({ ...c, thesis: t.title || "" })));
  }
  root.SMIF_EVENTS = {
    FORMAT,
    KINDS,
    STATUSES,
    GROUPS,
    groupOf,
    isDate,
    entries,
    empty,
    normalise,
    addDays,
    daysBetween,
    sydneyToday,
    monthWeeks,
    months,
    merge,
    upcoming,
    whenMonth,
    checkpoints
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
