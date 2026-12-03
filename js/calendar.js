(function() {
  const S = window.SMIF, E = window.SMIF_EVENTS;
  if (!S || !S.data) return;
  const panel = document.getElementById("tab-calendar");
  const cal = () => S.data.calendar || null;
  const today = () => E.sydneyToday();
  let view = "month", month = null, stock = "", selected = null, form = null, message = null, removing = false, saving = false;
  const groups = new Set(Object.keys(E.GROUPS));
  let fetched = false;
  const tickerOf = (ric) => ric ? ric.split(".")[0] : "";
  const conditional = () => Object.entries(S.data.views?.stocks || {}).filter(([, v]) => v.conditional).map(([r]) => r);
  const stocks = () => [.../* @__PURE__ */ new Set([...S.held().map((s) => s.ric), ...conditional()])].sort();
  function allEvents() {
    const mine = new Set(stocks());
    return E.upcoming(E.merge(cal()), today()).filter((e) => !e.ric || mine.has(e.ric));
  }
  const shown = (events) => events.filter((e) => groups.has(E.groupOf(e.kind)) && (!stock || e.ric === stock));
  const nextResult = (events, ric) => events.find((e) => e.ric === ric && e.kind === "result");
  const checksFor = (e, events) => E.checkpoints(e, S.data.theses?.stocks?.[e.ric], nextResult(events, e.ric)?.id);
  const fmt = (day, opts) => (/* @__PURE__ */ new Date(day + "T00:00:00Z")).toLocaleDateString("en-AU", { timeZone: "UTC", ...opts }).replace(",", "");
  const dayText = (day, year) => fmt(day, { weekday: "short", day: "numeric", month: "short", ...year ? { year: "numeric" } : {} });
  function dateText(e, year) {
    if (!e.alt) return dayText(e.date, year);
    const sameMonth = e.alt.slice(0, 7) === e.date.slice(0, 7);
    return `${sameMonth ? fmt(e.date, { weekday: "short", day: "numeric" }) : dayText(e.date)} or ${dayText(e.alt, year)}`;
  }
  const monthText = (m) => fmt(m + "-01", { month: "long", year: "numeric" });
  const shortTitle = (t) => t.replace(/ 20\d\d\b/, "");
  function inDays(e) {
    const n = E.daysBetween(today(), e.date);
    return n < 0 ? "today, if it wasn't yesterday" : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
  }
  const statusOf = (e) => e.moved ? ["!", "Check this date", "warn"] : {
    confirmed: ["✓", "Confirmed", "ok"],
    expected: ["≈", "Our estimate", ""],
    refinitiv: ["", "Not confirmed", ""],
    unclear: ["?", "May be a day later", "warn"]
  }[e.status];
  const statusTag = (e) => {
    const [mark, words, cls] = statusOf(e);
    return S.el("span", { class: "cal-status " + cls, text: (mark ? mark + " " : "") + words });
  };
  const sourceNode = (src) => /^https?:\/\//i.test(src) ? S.el("a", { href: src, target: "_blank", rel: "noopener noreferrer", text: (() => {
    try {
      return new URL(src).hostname.replace(/^www\./, "");
    } catch (e) {
      return src;
    }
  })() }) : S.el("span", { text: src });
  const describe = (e) => `${e.ric ? tickerOf(e.ric) + ": " : ""}${e.title}, ${dateText(e, true)}. ${statusOf(e)[1]}.`;
  async function fetchLatest() {
    fetched = true;
    const b = await S.backend();
    if (b.mode === "file" || !cal()) return;
    try {
      const j = await S.api("/api/calendar");
      if (j && j.stocks) {
        cal().team = j;
        refresh();
      }
    } catch (e) {
    }
  }
  const say = (kind, text) => {
    message = { kind, text };
    draw();
  };
  async function save(ric, change, done) {
    if (S.DEMO) {
      S.demoNote();
      return;
    }
    if (saving) return;
    const by = S.userName();
    if (!by) return say("err", "Not saved: add your name, so the team can see who set the date.");
    saving = true;
    try {
      if (!fetched) await fetchLatest();
      const team = cal().team || (cal().team = E.empty());
      const stamp = `${today()} ${(/* @__PURE__ */ new Date()).toLocaleTimeString("en-GB", { timeZone: "Australia/Sydney", hour: "2-digit", minute: "2-digit" })}`;
      const entries = change((team.stocks[ric] || []).map((e) => ({ ...e })), by, stamp);
      try {
        E.entries(ric, entries);
      } catch (e) {
        return say("err", `Not saved. ${e.message}`);
      }
      if ((await S.backend()).mode === "file") {
        const doc = { ...team, stocks: { ...team.stocks, [ric]: entries } };
        if (!entries.length) delete doc.stocks[ric];
        const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), download: "calendar_dates.json" });
        document.body.append(a);
        a.click();
        a.remove();
        return say("ok", "Downloaded calendar_dates.json. Put it in the dashboard's inputs folder so everyone gets it with the next update.");
      }
      const j = await S.api("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ric, entries, base: team.updated?.[ric]?.v || 0, by })
      });
      if (j.conflict) {
        await fetchLatest();
        return say("warn", `Not saved: ${j.by || "someone"} changed ${tickerOf(ric)}'s dates at ${j.at || "?"}. Their changes are now loaded. Check the dates, then try again if your change is still needed.`);
      }
      if (!j.ok) return say("err", j.error || "Not saved.");
      cal().team = j.doc;
      form = null;
      removing = false;
      message = { kind: "ok", text: done };
      refresh();
    } catch (e) {
      say("err", e.message);
    } finally {
      saving = false;
    }
  }
  const newId = () => "t-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const keyFor = (ric, kind, date) => kind === "agm" ? `${ric}|agm|${date.slice(0, 4)}` : kind === "exdiv" || kind === "divpay" ? `${ric}|${kind}|${date.slice(0, 7)}` : "";
  function saveForm() {
    const f = form, e = f.event;
    const ric = e ? e.ric : f.ric;
    if (!ric) return say("err", "Not saved: choose a stock.");
    if (!E.isDate(f.date)) return say("err", "Not saved: choose a date.");
    const title = e ? e.title : f.title.trim() || { result: "Result", agm: "AGM", update: "Trading update", exdiv: "Ex-dividend", divpay: "Dividend paid" }[f.kind] || "";
    const key = e ? e.feed?.key || e.entry?.key || "" : keyFor(ric, f.kind, f.date);
    if (!e && key && E.merge(cal()).some((x) => x.id === key))
      return say("err", `${tickerOf(ric)} already has this event. Choose it on the calendar and change its date there.`);
    save(ric, (list, by, at) => {
      const id = e?.entry?.id || newId();
      const entry = {
        id,
        key,
        kind: e ? e.kind : f.kind,
        title,
        date: f.date,
        status: f.status,
        source: f.source.trim(),
        note: f.note.trim(),
        feed: e?.feed?.raw || "",
        by,
        at
      };
      selected = key || `${ric}|${id}`;
      if (e?.feed) selected = e.feed.key;
      month = f.date.slice(0, 7);
      return [...list.filter((x) => x.id !== id && !(key && x.key === key)), entry];
    }, `Saved ${tickerOf(ric)}'s ${title} as ${dayText(f.date, true)}.`);
  }
  function removeEntry(e) {
    if (!removing) {
      removing = true;
      return draw();
    }
    save(
      e.ric,
      (list) => list.filter((x) => x.id !== e.entry.id && !(e.entry.key && x.key === e.entry.key)),
      e.feed ? `Removed our date. ${tickerOf(e.ric)}'s ${e.title} now uses Refinitiv's.` : `Removed ${tickerOf(e.ric)}'s ${e.title}.`
    );
  }
  function pick(e) {
    selected = e.id;
    month = e.date < today() ? today().slice(0, 7) : e.date.slice(0, 7);
    form = null;
    message = null;
    removing = false;
    draw();
    if (matchMedia("(max-width: 1000px)").matches) panel.querySelector(".cal-side")?.scrollIntoView({ block: "start" });
  }
  S.openCalendar = (e) => {
    view = "month";
    stock = "";
    groups.add(E.groupOf(e.kind));
    selected = e.id;
    month = e.date < today() ? today().slice(0, 7) : e.date.slice(0, 7);
    form = null;
    message = null;
    removing = false;
    S.show("calendar");
  };
  function openForm(event) {
    const t = event?.entry;
    message = null;
    removing = false;
    form = event ? { event, date: event.alt ? "" : event.date, status: t?.status || "confirmed", source: t?.source || "", note: t?.note || "" } : { event: null, ric: stock, kind: "result", title: "", date: "", status: "confirmed", source: "", note: "" };
    draw();
    panel.querySelector(".cal-form select, .cal-form input")?.focus();
  }
  let mainBox, sideBox, controlsBox;
  function render() {
    if (!cal()) {
      panel.replaceChildren(S.el(
        "div",
        { class: "page" },
        S.el("h2", { text: "Calendar" }),
        S.el("p", { class: "empty", text: "No dates yet. They appear after the next data update (Inputs › Update the data)." })
      ));
      return;
    }
    if (!fetched) fetchLatest();
    const c = cal(), age = c.as_of ? E.daysBetween(c.as_of, today()) : null;
    controlsBox = S.el("div", { class: "controls cal-controls" });
    mainBox = S.el("div", { class: "cal-main" });
    sideBox = S.el("aside", { class: "cal-side", "aria-label": "Event details and what's next" });
    panel.replaceChildren(S.el(
      "div",
      { class: "page cal-page" },
      S.el("h2", { text: "Calendar" }),
      S.el("p", { class: "lead", text: "What's coming up for our holdings. Choose an event to see where its date comes from, confirm it, or see what the thesis says to check." }),
      S.el("p", { class: "note cal-asof" + (age > c.stale_days ? " old" : ""), text: c.as_of ? `Refinitiv dates from ${fmt(c.as_of, { day: "numeric", month: "short", year: "numeric" })}` + (age > c.stale_days ? ` (${age} days ago): refresh the input workbook.` : ".") : "No Refinitiv dates yet." }),
      controlsBox,
      S.el("div", { class: "cal-layout" }, mainBox, sideBox)
    ));
    draw();
  }
  function draw() {
    if (!mainBox || !cal()) return;
    const events = allEvents(), vis = shown(events);
    const soonest = vis[0] && vis[0].date > today() ? vis[0].date : today();
    if (!month || month < today().slice(0, 7)) month = soonest.slice(0, 7);
    const ms = E.months(today().slice(0, 7), events.length ? events[events.length - 1].date.slice(0, 7) : month);
    if (!ms.includes(month)) month = ms[ms.length - 1];
    drawControls();
    mainBox.replaceChildren(...view === "month" ? monthView(ms, vis) : listView(vis, events), gaps(events));
    drawSide(events, vis);
  }
  function drawControls() {
    const seg = S.el("div", { class: "seg", role: "group", "aria-label": "View" }, ...[["month", "Month"], ["list", "List"]].map(([id, label]) => S.el("button", { text: label, "aria-pressed": String(view === id), onclick: () => {
      view = id;
      draw();
    } })));
    const chips = S.el("div", { class: "cal-chips", role: "group", "aria-label": "Show" }, ...Object.entries(E.GROUPS).map(([id, label]) => S.el(
      "button",
      {
        class: `chip cal-chip g-${id}`,
        "aria-pressed": String(groups.has(id)),
        onclick: () => {
          if (groups.has(id)) groups.delete(id);
          else groups.add(id);
          draw();
        }
      },
      S.el("span", { class: "cal-key", "aria-hidden": "true" }),
      label
    )));
    const sel = S.el(
      "select",
      { "aria-label": "Stock", onchange: (ev) => {
        stock = ev.target.value;
        draw();
      } },
      S.el("option", { value: "", text: "All stocks" }),
      ...stocks().map((r) => S.el("option", { value: r, text: tickerOf(r), selected: r === stock }))
    );
    const hadFocus = controlsBox.contains(document.activeElement) ? [...controlsBox.querySelectorAll("button,select")].indexOf(document.activeElement) : -1;
    controlsBox.replaceChildren(seg, chips, sel, S.el("button", { class: "btn cal-add", text: "+ Add a date", onclick: () => openForm(null) }));
    if (hadFocus >= 0) controlsBox.querySelectorAll("button,select")[hadFocus]?.focus();
  }
  function eventButton(e) {
    const [mark] = statusOf(e);
    return S.el(
      "button",
      {
        class: `cal-ev g-${E.groupOf(e.kind)}${e.id === selected ? " on" : ""}`,
        title: describe(e),
        "aria-label": describe(e),
        "aria-pressed": String(e.id === selected),
        onclick: () => pick(e)
      },
      e.ric ? S.el("b", { text: tickerOf(e.ric) }) : null,
      S.el("span", { text: shortTitle(e.title) }),
      mark ? S.el("i", { class: statusOf(e)[2], text: mark, "aria-hidden": "true" }) : null
    );
  }
  function monthView(ms, vis) {
    const inMonth = vis.filter((e) => e.date.slice(0, 7) === month);
    const weekends = inMonth.some((e) => [0, 6].includes((/* @__PURE__ */ new Date(e.date + "T00:00:00Z")).getUTCDay()));
    const byDay = d3.group(inMonth, (e) => e.date), i = ms.indexOf(month), now = today();
    const go = (m) => {
      month = m;
      draw();
    };
    const step = (by, label, words) => S.el("button", { class: "btn", text: label, "aria-label": words, disabled: !ms[i + by], onclick: () => go(ms[i + by]) });
    const counts = d3.rollup(vis, (v) => v.length, (e) => e.date.slice(0, 7)), most = d3.max(counts.values()) || 1;
    return [
      // every month with how many events it has, so the busy ones stand out
      S.el("div", { class: "cal-months", role: "group", "aria-label": "Choose a month" }, ...ms.map((m) => {
        const n = counts.get(m) || 0;
        return S.el(
          "button",
          { "aria-pressed": String(m === month), "aria-label": `${monthText(m)}: ${n} event${n === 1 ? "" : "s"}`, onclick: () => go(m) },
          S.el("span", { text: fmt(m + "-01", { month: "short" }) + (m.endsWith("-01") || m === ms[0] ? " " + m.slice(2, 4) : "") }),
          S.el("span", { class: "cal-bar", "aria-hidden": "true" }, S.el("span", { style: `width:${n / most * 100}%` })),
          S.el("b", { text: String(n) })
        );
      })),
      S.el("div", { class: "cal-head" }, step(-1, "‹", "Previous month"), S.el("h3", { text: monthText(month), "aria-live": "polite" }), step(1, "›", "Next month")),
      S.el(
        "div",
        { class: "cal-grid" + (weekends ? " seven" : "") },
        ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].slice(0, weekends ? 7 : 5).map((d) => S.el("div", { class: "cal-dow", text: d })),
        ...E.monthWeeks(month, weekends).flat().map((day) => day === null ? S.el("div", { class: "cal-day out" }) : S.el(
          "div",
          { class: "cal-day" + (day === now ? " today" : day < now ? " past" : "") + (byDay.has(day) ? "" : " none") },
          S.el("span", { class: "cal-num", text: (day === now ? "Today " : "") + Number(day.slice(8)) }),
          S.el("span", { class: "cal-num long", text: dayText(day) + (day === now ? " (today)" : "") }),
          ...(byDay.get(day) || []).map(eventButton)
        ))
      ),
      inMonth.length ? null : S.el("p", { class: "note", text: `Nothing to show in ${monthText(month)}.` }),
      legend()
    ].filter(Boolean);
  }
  const legend = () => S.el(
    "div",
    { class: "legend cal-legend" },
    S.el("span", { class: "key" }, S.el("i", { class: "ok", text: "✓" }), "Confirmed by the company, the RBA or the ABS"),
    S.el("span", { class: "key" }, S.el("i", { text: "≈" }), "Our estimate"),
    S.el("span", { class: "key" }, S.el("i", { class: "warn", text: "?" }), "May be a day later"),
    S.el("span", { class: "key" }, S.el("i", { class: "warn", text: "!" }), "Check this date"),
    S.el("span", { class: "key", text: "No mark: from Refinitiv, not confirmed" })
  );
  function row(e, events, opts = {}) {
    const n = checksFor(e, events).length;
    return S.el(
      "button",
      {
        class: `cal-row g-${E.groupOf(e.kind)}${e.id === selected ? " on" : ""}`,
        "aria-pressed": opts.plain ? null : String(e.id === selected),
        title: describe(e),
        onclick: opts.onclick || (() => pick(e))
      },
      S.el("span", { class: "cal-when", text: dateText(e) }),
      S.el("span", { class: "cal-key", "aria-hidden": "true" }),
      S.el(
        "span",
        { class: "cal-what" },
        e.ric ? S.el("b", { text: tickerOf(e.ric) + " " }) : null,
        shortTitle(e.title),
        n ? S.el("em", { text: ` · ${n} thesis check${n > 1 ? "s" : ""}` }) : null
      ),
      statusTag(e)
    );
  }
  function listView(vis, events) {
    if (!vis.length) return [S.el("p", { class: "empty", text: "Nothing to show." })];
    return [...d3.group(vis, (e) => e.date.slice(0, 7))].map(([m, list]) => S.el("section", { class: "cal-list" }, S.el("h3", { text: monthText(m) }), ...list.map((e) => row(e, events))));
  }
  function gaps(events) {
    const none = S.held().map((s) => s.ric).filter((r) => !nextResult(events, r)).sort();
    const cond = conditional().filter((r) => !(cal().covered || []).includes(r) && !events.some((e) => e.ric === r)).sort();
    return S.el(
      "div",
      { class: "cal-gaps" },
      none.length ? S.el("p", { class: "note", text: `No result date for: ${none.map(tickerOf).join(", ")}.` }) : null,
      cond.length ? S.el("p", { class: "note", text: `No dates yet for the conditional buy${cond.length > 1 ? "s" : ""} ${cond.map(tickerOf).join(", ")}.` }) : null,
      S.el("p", { class: "note", text: "No dividend date doesn't mean no dividend: Refinitiv misses some that companies have already published." })
    );
  }
  function drawSide(events, vis) {
    const keep = sideBox.contains(document.activeElement) ? document.activeElement.getAttribute("data-f") : null;
    const e = events.find((x) => x.id === selected);
    const msg = message ? S.el("p", { class: `msg ${message.kind}`, role: "status", text: message.text }) : null;
    const top = form ? formCard(msg) : e ? detailCard(e, events, msg) : msg ? S.el("div", { class: "card" }, msg) : null;
    const next = vis.slice(0, 8);
    sideBox.replaceChildren(...[top, S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Next up" }),
      ...next.length ? next.map((x) => row(x, events)) : [S.el("p", { class: "note", text: "Nothing to show." })]
    )].filter(Boolean));
    if (keep) sideBox.querySelector(`[data-f="${keep}"]`)?.focus();
  }
  function detailCard(e, events, msg) {
    const s = e.ric ? S.byRic.get(e.ric) : null, t = e.entry, f = e.feed, w = e.ric ? S.fundWeight(e.ric) : 0;
    const lines = [];
    if (t) lines.push(
      S.el("p", {}, t.status === "confirmed" ? "Confirmed. Source: " : "Our estimate" + (t.source ? ". Based on: " : "."), t.source ? sourceNode(t.source) : null),
      S.el("p", { class: "note", text: `Entered by ${t.by || "someone"}, ${t.at || "date unknown"}.` + (t.note ? ` ${t.note}` : "") })
    );
    else if (e.kind === "econ") lines.push(S.el(
      "p",
      {},
      "Official date. Source: ",
      e.source ? sourceNode(e.source) : "not given",
      e.time ? `. Released at ${e.time}.` : "."
    ), S.el("p", { class: "note", text: "Release dates can change." }));
    else if (e.status === "unclear") lines.push(S.el("p", { text: "From Refinitiv, not confirmed. It could be either day: Refinitiv gives some dates in GMT, and doesn't show which of this stock's events its times belong to. Check with the company." }));
    else lines.push(S.el("p", { text: "From Refinitiv, not confirmed. Check with the company before relying on it." }));
    if (f && !t && !e.alt && f.raw !== f.date) lines.push(S.el("p", { class: "note", text: `Refinitiv gives ${dayText(f.raw)} in GMT, which is ${dayText(f.date)} in Sydney.` }));
    if (e.moved) lines.push(S.el("p", { class: "msg warn", text: `Check this date. Refinitiv's date has changed since ours was saved: from ${dayText(t.feed, true)} to ${dayText(f.raw, true)}, as Refinitiv gives it.` }));
    if (e.differs) lines.push(S.el("p", { class: "note", text: `Refinitiv says ${dateText(f, true)}. We use our date.` }));
    const checks = checksFor(e, events);
    return S.el(
      "div",
      { class: "card cal-detail" },
      S.el("h3", { text: e.ric ? tickerOf(e.ric) + (s ? ` · ${s.name}` : "") : "Australian economy" }),
      S.el("div", { class: `cal-title g-${E.groupOf(e.kind)}` }, S.el("span", { class: "cal-key", "aria-hidden": "true" }), S.el("b", { text: e.title })),
      S.el("div", { class: "cal-date", text: dateText(e, true) }),
      S.el("div", { class: "cal-meta" }, statusTag(e), S.el("span", { text: inDays(e) }), w ? S.el("span", { text: `${S.pct(w, 1)} of the fund` }) : null),
      ...lines,
      checks.length ? S.el("div", { class: "cal-checks" }, S.el("h4", { text: "What the thesis says to check" }), ...checks.map((c) => S.el(
        "div",
        { class: "cal-check" },
        c.thesis ? S.el("span", { class: "note", text: c.thesis }) : null,
        c.must ? S.el("p", {}, S.el("b", { text: "Must hold: " }), c.must) : null,
        c.breaks ? S.el("p", {}, S.el("b", { text: "Would break it: " }), c.breaks) : null
      ))) : null,
      msg,
      e.ric ? S.el(
        "div",
        { class: "cal-actions" },
        S.el("button", { class: "btn primary", text: t ? "Change the date" : "Confirm or change the date", onclick: () => openForm(e) }),
        t ? S.el("button", { class: "btn", text: removing ? "Click again to remove" : "Remove our date", onclick: () => removeEntry(e) }) : null,
        S.el("button", { class: "btn", text: "Open the stock", onclick: () => S.openStock(e.ric) }),
        checks.length && S.openTheses ? S.el("button", { class: "btn", text: "Open the thesis", onclick: () => S.openTheses(e.ric) }) : null
      ) : null
    );
  }
  function formCard(msg) {
    const f = form, e = f.event;
    const field = (label, node, hint) => S.el("label", { class: "cal-field" }, S.el("span", { text: label }), node, hint ? S.el("small", { text: hint }) : null);
    const input = (key, attrs = {}) => {
      const n = S.el("input", { "data-f": key, ...attrs, oninput: (ev) => {
        f[key] = ev.target.value;
      } });
      n.value = f[key];
      return n;
    };
    const select = (key, options) => {
      const n = S.el(
        "select",
        { "data-f": key, onchange: (ev) => {
          f[key] = ev.target.value;
        } },
        ...options.map(([v, t]) => S.el("option", { value: v, text: t }))
      );
      n.value = f[key];
      return n;
    };
    const note = S.el("textarea", { rows: 2, maxlength: 400, "data-f": "note", oninput: (ev) => {
      f.note = ev.target.value;
    } });
    note.value = f.note;
    return S.el(
      "form",
      { class: "card cal-form", onsubmit: (ev) => {
        ev.preventDefault();
        saveForm();
      } },
      S.el("h3", { text: e ? `${tickerOf(e.ric)} · ${e.title}` : "Add a date" }),
      e?.alt ? S.el("p", { class: "note", text: `Refinitiv allows ${dateText(e, true)}. Choose the day the company gives.` }) : null,
      e ? null : field("Stock", select("ric", [["", "Choose a stock"], ...stocks().map((r) => [r, tickerOf(r)])])),
      e ? null : field("Type", select("kind", Object.entries(E.KINDS))),
      e ? null : field("Name", input("title", { type: "text", maxlength: 120, placeholder: "For example, Half-year 2027 result" })),
      field("Date (Sydney)", input("date", { type: "date" })),
      field("Status", select("status", [["confirmed", "Confirmed by the company"], ["expected", "Our estimate"]])),
      field("Source", input("source", { type: "text", maxlength: 300, placeholder: "Link to the company's calendar or notice" }), "Needed for a confirmed date."),
      field("Note (optional)", note),
      msg,
      S.el(
        "div",
        { class: "cal-actions" },
        S.el("button", { class: "btn primary", type: "submit", text: "Save" }),
        S.el("button", { class: "btn", type: "button", text: "Cancel", onclick: () => {
          form = null;
          message = null;
          draw();
        } })
      )
    );
  }
  S.calendarCard = function() {
    if (!cal()) return null;
    const events = allEvents(), results = events.filter((e) => e.kind === "result");
    const list = (title, rows) => S.el("div", {}, S.el("h4", { text: title }), ...rows.length ? rows.slice(0, 5).map((e) => row(e, events, { plain: true, onclick: () => S.openCalendar(e) })) : [S.el("p", { class: "note", text: "None yet." })]);
    return S.el(
      "div",
      { class: "card cal-card" },
      S.el("h3", { text: "Coming up" }),
      S.el("div", { class: "cal-cols" }, list("Next events", events), list("Next results", results)),
      S.el("button", { class: "ov-go", text: "Open the calendar →", onclick: () => S.show("calendar") })
    );
  };
  function refresh() {
    const card = document.querySelector(".cal-card");
    if (card) card.replaceWith(S.calendarCard());
    if (S.current === "calendar") draw();
  }
  S.register("calendar", render, { hide: () => {
    removing = false;
  } });
  S.backend().then((b) => {
    if (b.mode === "cloud" && !fetched) fetchLatest();
  });
})();
