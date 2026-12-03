(function() {
  const S = window.SMIF;
  if (!S.data) return;
  const panel = document.getElementById("tab-inputs");
  let draft = null;
  let message = null;
  const tickerToRic = (t) => {
    t = String(t || "").trim().toUpperCase();
    if (!t) return null;
    if (t === "CASH" || t === ".ONEAUD") return "CASH";
    return t.includes(".") ? t : t + ".AX";
  };
  function render() {
    if (!draft) draft = S.holdings.map((h) => ({ ...h }));
    const page = S.el("div", { class: "page" });
    page.append(
      S.el("h2", { text: "Inputs" }),
      S.el("p", { class: "lead", text: "Two jobs live here: updating the market data behind every tab, and trying different holdings." })
    );
    const sub = S.subOf("inputs");
    if (sub === "update") {
      page.append(updateCard());
      panel.replaceChildren(page);
      return;
    }
    if (sub === "status") {
      page.append(statusCard(), pricesCard(), macroDataCard());
      panel.replaceChildren(page);
      return;
    }
    if (sub === "developer") {
      page.append(developerCard());
      panel.replaceChildren(page);
      return;
    }
    page.append(
      S.el("h3", { text: "Try different holdings" }),
      S.el("p", { class: "sub", text: "On the fund's site, analysts drop an Excel or CSV file of holdings here, or edit the table, and every tab recalculates at once from the scores already calculated for the whole ASX 300. In this demo the 20 holdings are fixed." }),
      S.howTo(
        "Changes are kept in this browser only and change nothing for anyone else. To change the fund's real weights, put them in the Final Weight (%) column of the input workbook's first sheet, 'Holdings & Price Targets', and update the data.",
        "A file needs a ticker column (Ticker, Code or RIC) and a weight column (Weight or Weight (%)). Weights can be percentages (5) or fractions (0.05). Cash goes on a row with ticker CASH."
      )
    );
    const fileInput = S.el("input", { type: "file", accept: ".xlsx,.xls,.csv", hidden: true });
    const drop = S.el(
      "div",
      { class: "dropzone", tabindex: 0, role: "button", "aria-label": "Choose or drop a holdings file" },
      S.el("div", { style: "font-size:15px;color:var(--ink)", text: "Drop a holdings file here" }),
      S.el("div", { class: "note", text: "or click to choose one (Excel or CSV with Ticker and Weight columns)" })
    );
    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") fileInput.click();
    });
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("over");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", () => fileInput.files[0] && readFile(fileInput.files[0]));
    page.append(S.el("div", { class: "card" }, drop, fileInput, message ? S.el("div", { class: "msg " + message[0], text: message[1] }) : ""));
    const datalist = S.el("datalist", { id: "hold-tickers" }, ...S.data.universe.map((s) => S.el("option", { value: s.ticker, label: s.name })));
    const tbody = S.el("tbody");
    draft.forEach((h, i) => {
      const s = S.byRic.get(h.ric);
      const tk = S.el("input", { type: "text", list: "hold-tickers", value: h.ric === "CASH" ? "CASH" : s?.ticker || h.ric, "aria-label": "Ticker" });
      const wt = S.el("input", { type: "number", step: "0.01", value: +h.weight.toFixed(2), "aria-label": "Weight %" });
      tk.addEventListener("change", () => {
        h.ric = tickerToRic(tk.value);
        render();
      });
      wt.addEventListener("input", () => {
        h.weight = +wt.value || 0;
        totalCell.textContent = total();
      });
      const known = h.ric === "CASH" || S.byRic.has(h.ric);
      tbody.append(S.el(
        "tr",
        { style: "cursor:default" },
        S.el("td", { class: "l" }, tk),
        S.el("td", { class: "l", text: h.ric === "CASH" ? "Cash" : s ? s.name : "Not in the ASX 300 data", style: known ? "" : "color:var(--negative)" }),
        S.el("td", { class: "l", text: s?.sector || "" }),
        S.el("td", {}, wt),
        S.el("td", { text: s ? S.pct(s.bw, 2) : "" }),
        S.el("td", {}, S.el("button", { class: "remove", "aria-label": "Remove row", text: "×", onclick: () => {
          draft.splice(i, 1);
          render();
        } }))
      ));
    });
    const totalCell = S.el("b", { text: total() });
    const table = S.el(
      "table",
      { class: "plain hold-table" },
      S.el("thead", {}, S.el("tr", {}, ...["Ticker", "Company", "Sector", "Weight (%)", "ASX 300 weight", ""].map((h, i) => S.el("th", { class: i < 3 ? "l" : "", text: h })))),
      tbody
    );
    const buttons = S.el(
      "div",
      { class: "controls", style: "margin-top:14px" },
      S.el("button", { class: "btn", text: "+ Add holding", onclick: () => {
        draft.push({ ric: "", weight: 0 });
        render();
      } }),
      S.el("button", { class: "btn primary", text: "Apply to dashboard", onclick: apply }),
      S.el("button", { class: "btn", text: "Reset to workbook holdings", onclick: () => {
        draft = S.workbookHoldings.map((h) => ({ ...h }));
        S.setHoldings(draft.map((h) => ({ ...h })), false);
        message = ["ok", "Back to the holdings in the input workbook."];
        render();
      } }),
      S.el("button", { class: "btn", text: "Download as CSV", onclick: downloadCsv }),
      S.el("span", { class: "note" }, "Total: ", totalCell)
    );
    page.append(S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: S.edited ? "Holdings (edited in this browser)" : "Holdings (from the input workbook)" }),
      datalist,
      S.el("div", { style: "overflow-x:auto" }, table),
      buttons
    ));
    panel.replaceChildren(page);
  }
  function macroDataCard() {
    const mt = S.data.meta.macro_team;
    const card = S.el("div", { class: "card" }, S.el("h3", { text: "Macro team data" }));
    if (!mt?.status?.length) {
      card.append(S.el("p", { class: "note", text: "No macro series yet: run the update once with an internet connection." }));
      return card;
    }
    const ICON = {
      fresh: ["✓", "var(--good)", "fresh"],
      stale: ["!", "var(--warning)", "stale"],
      "no key": ["–", "var(--muted)", "needs FRED key"],
      missing: ["?", "var(--muted)", "no data yet"],
      error: ["✕", "var(--critical)", "error"]
    };
    const counts = d3.rollup(mt.status, (v) => v.length, (d) => d.status);
    const SRC = { rba: "RBA", abs: "ABS", fred: "FRED", yahoo: "Yahoo", damodaran: "Damodaran" };
    const FREQ = { D: "daily", W: "weekly", M: "monthly", Q: "quarterly", A: "yearly" };
    const fmtVal = (r) => !S.isNum(r.value) ? "–" : (Math.abs(r.value) >= 1e3 ? d3.format(",.0f")(r.value) : r.value.toFixed(r.units === "%" ? 2 : 1)) + (r.units === "%" ? "%" : r.units ? " " + r.units : "");
    card.append(S.el("p", { class: "sub", text: [...counts].map(([k, n]) => `${n} ${ICON[k]?.[2] || k}`).join(" · ") + ". Python downloads every series on each update. To add one, add a row to inputs/macro_series.csv (source, dataset, series code)." }));
    const groups = d3.groups(mt.status, (d) => d.group);
    const tbody = S.el("tbody");
    groups.forEach(([g, rows]) => {
      tbody.append(S.el("tr", { class: "grp-row", style: "cursor:default" }, S.el("td", { colspan: 6, class: "l", text: g })));
      rows.forEach((r) => {
        const [ic, col, word] = ICON[r.status] || ["?", "var(--muted)", r.status];
        tbody.append(S.el(
          "tr",
          { style: "cursor:default", title: r.error || r.notes || "" },
          S.el("td", { class: "l", text: r.name.startsWith(r.country) ? r.name : `${r.country} · ${r.name}` }),
          S.el("td", { class: "l", text: SRC[r.source] || r.source }),
          S.el("td", { class: "l", text: FREQ[r.frequency] || r.frequency }),
          S.el("td", { text: fmtVal(r) }),
          S.el("td", { text: r.last || "–" }),
          S.el("td", { class: "l" }, S.el("span", { style: `color:${col};font-weight:700;margin-right:6px`, text: ic }), word)
        ));
      });
    });
    card.append(S.el("div", { style: "overflow-x:auto" }, S.el(
      "table",
      { class: "plain macro-status" },
      S.el("thead", {}, S.el("tr", {}, ...["Series", "Source", "Updates", "Latest", "As at", "Status"].map((h, i) => S.el("th", { class: i < 3 || i === 5 ? "l" : "", text: h })))),
      tbody
    )));
    if (mt.notes?.length) card.append(S.el("p", { class: "note", text: `${mt.notes.length} note(s) from the Macro_Notes sheet; the Macro tab's Rates section will show them.` }));
    return card;
  }
  function statusCard() {
    const meta = S.data.meta;
    return S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Data status" }),
      S.el("p", { class: "sub", text: `Built ${meta.built} · prices to ${meta.prices_to} (${meta.price_source || ""}) · style window ${meta.style_window.join(" to ")} · macro window ${meta.macro_window.join(" to ")}` + (meta.checks?.short_to ? ` · short interest to ${meta.checks.short_to} (ASIC)` : "") }),
      ...meta.notes.length ? [
        S.el("p", { class: "note", text: "Things to check from the last update:" }),
        S.el("ul", { class: "note" }, ...meta.notes.map((n) => S.el("li", { text: n })))
      ] : [S.el("p", { class: "note", text: "No warnings from the last update." })],
      ...meta.changes?.length ? [
        S.el("p", { class: "note", text: "What changed since the build before (a sense check: a refresh should move numbers a little, not a lot):" }),
        S.el("ul", { class: "note" }, ...meta.changes.map((n) => S.el("li", { text: n })))
      ] : [],
      S.el("p", { class: "note", text: "To refresh the market data: open inputs/Dashboard Inputs.xlsx in Excel with Workspace Lite, press Refresh, wait, save, then upload it on Inputs › Update data (on the live site), or run python update_dashboard.py on your own computer. Prices (Yahoo) and short interest (ASIC) download by themselves during the update." })
    );
  }
  function pricesCard() {
    const meta = S.data.meta, M = meta.market || [], L = meta.latest_prices?.stocks || {};
    const card = S.el("div", { class: "card" }, S.el("h3", { text: "Prices" }));
    if (!M.length && !Object.keys(L).length) {
      card.append(S.el("p", { class: "note", text: "No prices in this build yet: run the update once (Inputs › Update data)." }));
      return card;
    }
    const day = (d) => (/* @__PURE__ */ new Date(d + "T00:00")).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
    const age = (d) => Math.floor((Date.now() - /* @__PURE__ */ new Date(d + "T00:00")) / 864e5);
    const pp = (v) => S.isNum(v) ? (v > 0 ? "+" : "") + v.toFixed(2).replace("-", "−") + " pp" : "–";
    const num = (v) => !S.isNum(v) ? "–" : Math.abs(v) >= 1e3 ? d3.format(",.1f")(v) : v.toFixed(Math.abs(v) < 10 ? 3 : 2);
    const status = (d) => {
      const n = age(d);
      return n <= 4 ? ["✓", "var(--good)", "current"] : ["⚠", "var(--warning)", `${n} days old`];
    };
    const table = (heads, rows) => S.el("div", { style: "overflow-x:auto" }, S.el(
      "table",
      { class: "plain macro-status" },
      S.el("thead", {}, S.el("tr", {}, ...heads.map(([h, l]) => S.el("th", { class: l ? "l" : "", text: h })))),
      S.el("tbody", {}, ...rows)
    ));
    const statusCell = (d) => {
      const [ic, col, word] = status(d);
      return S.el("td", { class: "l" }, S.el("span", { style: `color:${col};font-weight:700;margin-right:6px`, text: ic }), word);
    };
    if (M.length) {
      const stale = M.filter((m) => age(m.date) > 4);
      card.append(
        S.el("h4", { text: "Market prices: commodities, currency and yields from the input workbook's Macro sheet (Refinitiv)" }),
        S.el("p", { class: "note", text: stale.length ? `${stale.map((m) => m.name).join(", ")} ${stale.length > 1 ? "are" : "is"} behind the others: refresh the Macro sheet in Excel (Workspace › Refresh › Refresh Sheet), check the dates come up to this week, save and upload the workbook again.` : "Every series is up to date. Yields change in percentage points; the rest in %." }),
        table([["Series", 1], ["Latest"], ["As at"], ["1 week"], ["1 month"], ["Status", 1]], M.map((m) => S.el(
          "tr",
          { style: "cursor:default" },
          S.el("td", { class: "l", text: m.name }),
          S.el("td", { text: num(m.value) }),
          S.el("td", { text: day(m.date) }),
          S.el("td", { text: m.pp ? pp(m.w) : S.pct(m.w, 1, true) }),
          S.el("td", { text: m.pp ? pp(m.m) : S.pct(m.m, 1, true) }),
          statusCell(m.date)
        )))
      );
    }
    if (Object.keys(L).length) {
      const dates = Object.values(L).map((v) => v[0]).sort(), latest = dates[dates.length - 1];
      const missing = S.data.universe.filter((s) => !L[s.ric]).map((s) => s.ticker);
      const views = S.data.views?.stocks || {};
      const rows = [
        ...S.held().sort((a, b) => S.fundWeight(b.ric) - S.fundWeight(a.ric)).map((s) => [s, false]),
        ...Object.keys(views).filter((r) => views[r].conditional && S.byRic.has(r)).map((r) => [S.byRic.get(r), true])
      ];
      card.append(
        S.el("h4", { text: "Stock prices: latest daily close (Yahoo Finance)" }),
        S.el("p", { class: "note", text: `Closes to ${day(latest)} for ${S.data.universe.length - missing.length} of ${S.data.universe.length} ASX 300 stocks` + (missing.length ? ` (none for ${missing.join(", ")})` : "") + `. The models use weekly closes to ${day(meta.prices_to)}: the week in progress is left out until it ends. The upside to each target price on the Theses tab is measured from last week's VWAP: volume-weighted over the last ${meta.latest_prices?.vwap_days || 5} trading days, with each day's price taken as (high + low + close) ÷ 3, so one day's move doesn't swing it.` }),
        table([["Stock", 1], ["Name", 1], ["Weight"], ["Close (A$)"], ["As at"], ["1 week"], ["1 month"], ["Last week's VWAP"], ["Status", 1]], rows.map(([s, cond]) => {
          const p = L[s.ric];
          return S.el(
            "tr",
            { class: "stock-link", title: S.STOCK_HINT, onclick: () => S.openStock(s.ric) },
            S.el("td", { class: "l" }, S.el("b", { text: s.ticker })),
            S.el("td", { class: "l", text: s.name + (cond ? " (conditional buy)" : "") }),
            S.el("td", { text: S.isHeld(s.ric) ? S.pct(S.fundWeight(s.ric), 1) : "–" }),
            S.el("td", { text: p ? p[1].toFixed(2) : "–" }),
            S.el("td", { text: p ? day(p[0]) : "–" }),
            S.el("td", { text: p ? S.pct(p[2], 1, true) : "–" }),
            S.el("td", { text: p ? S.pct(p[3], 1, true) : "–" }),
            S.el("td", { text: p && S.isNum(p[4]) ? p[4].toFixed(2) : "–" }),
            p ? statusCell(p[0]) : S.el("td", { class: "l", text: "no price" })
          );
        }))
      );
    }
    return card;
  }
  let serverStatus;
  let updateLog = [];
  async function checkServer() {
    const b = await S.backend();
    return b.mode === "file" ? null : b.status;
  }
  function updateCard() {
    const card = S.el("div", { class: "card" }, S.el("h3", { text: "Update the data" }));
    if (serverStatus === void 0) {
      checkServer().then((st2) => {
        serverStatus = st2;
        render();
      });
      card.append(S.el("p", { class: "note", text: "Checking…" }));
      return card;
    }
    if (!serverStatus) {
      card.append(
        S.el("p", { class: "sub", text: "This is a read-only demo, so updates are switched off. On the fund's site the update works like this:" }),
        S.el(
          "ol",
          { class: "note" },
          S.el("li", { text: "an analyst downloads the input workbook from this panel, refreshes it in Excel with Refinitiv Workspace and drops it back here;" }),
          S.el("li", { text: "the file is checked, Python rebuilds every model on GitHub and the site updates for everyone, about 3 to 6 minutes later. Prices, short interest and macro data also rebuild every Saturday." })
        )
      );
      return card;
    }
    const st = serverStatus;
    if (st.mode === "cloud") return cloudUpdateCard(card, st);
    const facts = S.el(
      "div",
      { class: "tiles small", style: "margin:4px 0 14px" },
      S.tile("Input workbook", st.workbook ? `saved ${st.workbook.saved}` : "missing", st.prices_to ? `prices to ${st.prices_to}` : ""),
      S.tile("AQR daily factors", st.aqr ? `saved ${st.aqr.saved}` : "no file yet", st.aqr ? st.aqr.name : "using the copy inside the workbook"),
      S.tile("AQR Betting Against Beta", st.bab ? `saved ${st.bab.saved}` : "no file yet", st.bab ? st.bab.name : "no low-beta (BAB) factor until it is added"),
      S.tile("Dashboard built", st.built || "–", st.style_window ? `style model to ${st.style_window[1]}` : "")
    );
    const pick = S.el("input", { type: "file", accept: ".xlsx,.xlsm", multiple: true, hidden: true });
    const zone = S.el(
      "div",
      { class: "dropzone", tabindex: 0, role: "button", "aria-label": "Choose or drop the input files" },
      S.el("div", { style: "font-size:15px;color:var(--ink)", text: "Drop the refreshed input workbook and/or AQR’s daily factor files (QMJ, BAB) here" }),
      S.el("div", { class: "note", text: "Each file is checked before it replaces anything; the old copy is kept in inputs/backup. Then the dashboard rebuilds." })
    );
    const log = S.el("pre", { class: "log", text: updateLog.join("\n") });
    const rebuild = S.el("button", { class: "btn", text: "Rebuild from the inputs folder", onclick: () => go([]) });
    zone.addEventListener("click", () => pick.click());
    zone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") pick.click();
    });
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      go([...e.dataTransfer.files]);
    });
    pick.addEventListener("change", () => go([...pick.files]));
    function say(line) {
      updateLog.push(line);
      log.textContent = updateLog.join("\n");
      log.hidden = false;
      log.scrollTop = log.scrollHeight;
    }
    async function go(files) {
      updateLog = [];
      files = await divertHoldings(files, say);
      if (!files) return;
      zone.style.pointerEvents = "none";
      rebuild.disabled = true;
      let installed = 0;
      for (const f of files) {
        say(`Checking ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`);
        try {
          const r = await fetch(`/api/upload?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
          const j = await r.json();
          say(j.ok ? "✓ " + j.message : "✕ " + j.error);
          if (j.ok) installed++;
        } catch (e) {
          say("✕ Upload failed: " + e.message);
        }
      }
      if (files.length && !installed) {
        say("Nothing was changed.");
        zone.style.pointerEvents = "";
        rebuild.disabled = false;
        return;
      }
      say("Rebuilding the dashboard (this takes about 10–60 seconds)…");
      try {
        const r = await fetch("/api/update", { method: "POST" });
        const j = await r.json();
        if (j.log) say(j.log);
        if (j.ok) {
          say("✓ Done. Reloading with the new data…");
          setTimeout(() => location.reload(), 1500);
          return;
        }
        say("✕ The update stopped; the dashboard still shows the previous data. Fix the problem above and try again.");
      } catch (e) {
        say("✕ Update failed: " + e.message);
      }
      zone.style.pointerEvents = "";
      rebuild.disabled = false;
    }
    log.hidden = !updateLog.length;
    card.append(
      S.el("p", { class: "sub", text: "Refresh the workbook in Excel with Workspace Lite (press Refresh, wait, then save) and, once a month, download AQR’s “Quality Minus Junk: Factors, Daily” and “Betting Against Beta: Equity Factors, Daily”. Then drop the file(s) here, or click Rebuild if you saved them straight into the inputs folder (python tools/update_aqr_factors.py puts the AQR downloads there)." }),
      facts,
      workbookSteps(),
      coverNote(),
      zone,
      pick,
      S.el("div", { class: "controls", style: "margin-top:12px" }, rebuild),
      log
    );
    return card;
  }
  const FUND_SHEET = "Holdings & Price Targets";
  const WORKBOOK_SHEETS = ["Fundamentals", "Macro"], AQR_SHEETS = ["MKT", "SMB", "UMD", "QMJ Factors", "RF"], BAB_SHEET = "BAB Factors";
  const STATE = {
    ok: ["✓", "Updated"],
    ok_with_warnings: ["✓", "Updated, with warnings"],
    failed: ["✕", "Update failed: nothing changed"],
    rejected: ["✕", "File rejected: nothing changed"]
  };
  let polling = false;
  async function sheetNames(f) {
    try {
      const u16 = (d, o) => d.getUint16(o, true), u32 = (d, o) => d.getUint32(o, true);
      const bytes = async (a, b) => new DataView(await f.slice(a, b).arrayBuffer());
      const tailStart = Math.max(0, f.size - 66e3);
      const tail = await bytes(tailStart, f.size);
      let eocd = -1;
      for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 101010256) {
        eocd = i;
        break;
      }
      if (eocd < 0) return null;
      const cdSize = u32(tail, eocd + 12), cdStart = u32(tail, eocd + 16);
      if (cdStart === 4294967295 || cdStart + cdSize > f.size) return null;
      const cd = await bytes(cdStart, cdStart + cdSize);
      const dec = new TextDecoder();
      const MAX = 4294967295, u64 = (d, o) => Number(d.getBigUint64(o, true));
      for (let p = 0; p + 46 <= cd.byteLength && u32(cd, p) === 33639248; ) {
        const method = u16(cd, p + 10), nlen = u16(cd, p + 28), xlen = u16(cd, p + 30), clen = u16(cd, p + 32);
        let csize = u32(cd, p + 20), usize = u32(cd, p + 24), local = u32(cd, p + 42);
        const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen));
        for (let x = p + 46 + nlen, xEnd = x + xlen; x + 4 <= xEnd; ) {
          const id = u16(cd, x), len = u16(cd, x + 2);
          if (id === 1) {
            let q = x + 4;
            if (usize === MAX) {
              usize = u64(cd, q);
              q += 8;
            }
            if (csize === MAX) {
              csize = u64(cd, q);
              q += 8;
            }
            if (local === MAX) {
              local = u64(cd, q);
            }
          }
          x += 4 + len;
        }
        p += 46 + nlen + xlen + clen;
        if (name !== "xl/workbook.xml") continue;
        if (csize === MAX || local === MAX || csize > 5e6) return null;
        const lh = await bytes(local, local + 30);
        const start = local + 30 + u16(lh, 26) + u16(lh, 28);
        const blob = f.slice(start, start + csize);
        const xml = method === 0 ? await blob.text() : method === 8 ? await new Response(blob.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : null;
        if (xml == null) return null;
        const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
        return new Set([...xml.matchAll(/<(?:\w+:)?sheet\b[^>]*?\bname="([^"]*)"/g)].map((m) => unescape(m[1])));
      }
      return null;
    } catch (e) {
      return null;
    }
  }
  async function identifyFile(f) {
    try {
      let names = await sheetNames(f);
      const small = f.size < 15e6;
      if (!names && small) names = new Set(XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", bookSheets: true }).SheetNames);
      if (!names) return null;
      if (WORKBOOK_SHEETS.every((n) => names.has(n)) && (names.has("Holdings") || names.has(FUND_SHEET))) return "workbook";
      if (AQR_SHEETS.every((n) => names.has(n))) return "aqr";
      if (names.has(BAB_SHEET)) return "bab";
      if (!small) return null;
      const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", sheetRows: 30 });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames.find((n) => /holding/i.test(n)) || wb.SheetNames[0]], { header: 1, blankrows: false });
      if (rows.some((r) => r.some((c) => /^(ticker|code|ric|symbol)$/i.test(String(c).trim())) && r.some((c) => /^weight/i.test(String(c).trim()))))
        return "holdings";
    } catch (e) {
    }
    return null;
  }
  async function divertHoldings(files, say) {
    const kinds = await Promise.all(files.map(identifyFile));
    const holdings = files.filter((f, i) => kinds[i] === "holdings"), rest = files.filter((f, i) => kinds[i] !== "holdings");
    if (!holdings.length) return files;
    if (!rest.length) {
      S.show("inputs", "holdings");
      readFile(holdings[0]);
      return null;
    }
    holdings.forEach((f) => say(`↪ ${f.name} is a list of holdings, not an input file: drop it on Inputs › Holdings to try that portfolio.`));
    return rest;
  }
  function lastUpdate(last) {
    if (!last) return S.el("p", { class: "note", text: "No update has run on this site yet." });
    const [ic, word] = STATE[last.state] || ["·", last.state];
    return S.el(
      "div",
      { class: "note", style: "margin-bottom:10px" },
      S.el("b", { style: "color:var(--ink)", text: `${ic} Last update: ${word}` }),
      ` · ${last.finished || last.started || ""}${last.by ? " · started by " + last.by : ""}${last.event === "schedule" ? " · weekly automatic run" : ""}`,
      ...(last.files || []).map((f) => S.el("div", { text: `${f.ok ? "✓" : "✕"} ${f.name}: ${f.message}` })),
      ...(last.warnings || []).map((w) => S.el("div", { text: "⚠ " + w }))
    );
  }
  function cloudUpdateCard(card, st) {
    const meta = S.data.meta, running = st.run && st.run.status !== "completed";
    const pick = S.el("input", { type: "file", accept: ".xlsx,.xlsm", multiple: true, hidden: true });
    const zone = S.el(
      "div",
      { class: "dropzone", tabindex: 0, role: "button", "aria-label": "Choose or drop the input files" },
      S.el("div", { style: "font-size:15px;color:var(--ink)", text: "Drop the refreshed input workbook and/or AQR’s daily factor files (QMJ, BAB) here" }),
      S.el("div", { class: "note", text: "Each file is checked in the cloud before it replaces anything. The dashboard then rebuilds and republishes for everyone: about 3 to 6 minutes." })
    );
    const log = S.el("pre", { class: "log", text: updateLog.join("\n") });
    const rebuild = S.el("button", { class: "btn", text: "Re-download prices and rebuild", title: "Rebuild with the current workbook and the latest prices, short interest and macro data", onclick: () => go([]) });
    zone.addEventListener("click", () => pick.click());
    zone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") pick.click();
    });
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      go([...e.dataTransfer.files]);
    });
    pick.addEventListener("change", () => go([...pick.files]));
    const busy = (on) => {
      zone.style.pointerEvents = on ? "none" : "";
      zone.style.opacity = on ? 0.5 : "";
      rebuild.disabled = on;
    };
    function say(line, replaceLast) {
      if (replaceLast && updateLog.length) updateLog[updateLog.length - 1] = line;
      else updateLog.push(line);
      log.textContent = updateLog.join("\n");
      log.hidden = false;
      log.scrollTop = log.scrollHeight;
    }
    async function go(files) {
      updateLog = [];
      files = await divertHoldings(files, say);
      if (!files) return;
      busy(true);
      const by = S.userName();
      if (!by) {
        say("✕ Add your name first (asked when you upload), so the team can see who updated the data.");
        return busy(false);
      }
      let uploaded = 0;
      try {
        for (const f of files) {
          const kind = await identifyFile(f);
          if (!kind) {
            say(`✕ ${f.name} isn't one of the input files: the input workbook (it has Fundamentals and Macro sheets, and the weights on '${FUND_SHEET}' or a Holdings sheet), AQR's 'Quality Minus Junk: Factors, Daily' or AQR's 'Betting Against Beta: Equity Factors, Daily'.`);
            continue;
          }
          say(`Uploading ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`);
          const j2 = await S.api(`/api/upload?name=${encodeURIComponent(f.name)}&by=${encodeURIComponent(by)}`, { method: "POST", body: f });
          say(j2.ok ? "✓ " + j2.message : "✕ " + j2.error, true);
          if (j2.ok) uploaded++;
        }
        if (files.length && !uploaded) {
          say("Nothing was changed.");
          return busy(false);
        }
        const before = (await S.api("/api/status")).run?.id;
        const j = await S.api("/api/update", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ by }) });
        if (!j.ok) {
          say("✕ " + (j.error || "The update didn't start."));
          return busy(false);
        }
        say("✓ Update started. It checks the files, rebuilds the data and republishes: usually 3 to 6 minutes. You can leave this page open.");
        watch(before);
      } catch (e) {
        say("✕ " + e.message);
        busy(false);
      }
    }
    async function watch(beforeId) {
      if (polling) return;
      polling = true;
      busy(true);
      const t0 = Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      let line = false, url = "";
      const show = (text) => {
        say(text, line);
        line = true;
      };
      try {
        while (Date.now() - t0 < 15 * 6e4) {
          await wait(1e4);
          const s = await S.api("/api/status");
          const run = s.run;
          if (!run || run.id === beforeId) {
            show("Waiting for the update to start…");
            continue;
          }
          url = run.url;
          if (run.status !== "completed") {
            show(`Running (${Math.round((Date.now() - t0) / 6e4)} min so far)…`);
            continue;
          }
          const last = s.last;
          if (!last || String(last.run_id) !== String(run.id)) {
            show(run.conclusion === "success" ? "Finishing…" : `✕ The update stopped before it could report. Whoever maintains the dashboard can see why here: ${url}`);
            if (run.conclusion === "success") continue;
            break;
          }
          const [ic, word] = STATE[last.state] || ["·", last.state];
          show(`${ic} ${word}.`);
          line = false;
          (last.files || []).forEach((f) => say(`${f.ok ? "✓" : "✕"} ${f.name}: ${f.message}`));
          (last.warnings || []).forEach((w) => say("⚠ " + w));
          if (last.state === "failed" || last.state === "rejected") {
            if (last.error) say(last.error);
            break;
          }
          if (st.test) {
            say("This is a test site, so nothing is published: the live dashboard is unchanged.");
            break;
          }
          say("Publishing the new data…");
          while (Date.now() - t0 < 20 * 6e4) {
            await wait(1e4);
            try {
              const live = await (await fetch(`data/update_status.json?ts=${Date.now()}`, { cache: "no-store" })).json();
              if (String(live.run_id) === String(run.id)) {
                say("✓ Published. Reloading with the new data…");
                setTimeout(() => location.reload(), 1500);
                return;
              }
            } catch (e) {
            }
          }
          say("The new data is taking a while to appear. Reload the page in a few minutes.");
          break;
        }
        if (Date.now() - t0 >= 15 * 6e4) say(`Still not finished after 15 minutes.${url ? " The log is here: " + url : ""}`);
      } catch (e) {
        say("✕ " + e.message);
      }
      polling = false;
      busy(false);
    }
    log.hidden = !updateLog.length;
    card.append(
      S.el("p", { class: "sub", text: "Refresh the workbook in Excel with Workspace Lite (press Refresh, wait, then save) and, once a month, download AQR’s “Quality Minus Junk: Factors, Daily” and “Betting Against Beta: Equity Factors, Daily”. Drop the file(s) here: the dashboard checks them, rebuilds and republishes for everyone. Prices, short interest and the macro series download by themselves, and a rebuild also runs automatically every Saturday morning." }),
      S.el(
        "div",
        { class: "tiles small", style: "margin:4px 0 14px" },
        S.tile("Dashboard built", meta.built || "–", meta.prices_to ? `prices to ${meta.prices_to}` : ""),
        S.tile("Last update", st.last ? (STATE[st.last.state] || ["", st.last.state])[1] : "none yet", st.last?.finished || ""),
        S.tile("Now", running ? "Update running" : "Idle", st.github_ok ? "connected to GitHub" : "not connected: saving and updating won't work")
      ),
      ...st.test ? [S.el("p", { class: "msg warn", text: `Test site (branch ${st.branch}): uploads are checked and the data is fully rebuilt, but nothing is published. Use it to test files and changes safely.` })] : [],
      lastUpdate(st.last),
      workbookSteps(),
      coverNote(),
      zone,
      pick,
      S.el("div", { class: "controls", style: "margin-top:12px" }, rebuild),
      log
    );
    if (!st.github_ok) card.append(S.el("p", { class: "msg err", text: `The site can't reach GitHub (${st.error || "check the GH_TOKEN secret"}). Saves and updates won't work until it's fixed.` }));
    if (running && !polling) {
      say("An update is already running…");
      watch(null);
    }
    return card;
  }
  function coverNote() {
    const V = S.data.views, list = Object.values(V?.stocks || {});
    if (!V) return S.el("p", { class: "note", text: "The input workbook has no 'Holdings & Price Targets' sheet yet, so the weights come from its Holdings sheet and the Theses tab lists holdings by team. Add the cover sheet (README: The cover sheet) to give every holding its final weight, target price, conviction and notes in one place." });
    return S.el(
      "p",
      { class: "note" },
      S.el("b", { style: "color:var(--ink)", text: "Cover sheet ('Holdings & Price Targets'): " }),
      `${list.filter((v) => !v.conditional).length} holdings and ${list.filter((v) => v.conditional).length} conditional buys; ${list.filter((v) => v.target_from === "team").length} use the team's target price and ${list.filter((v) => v.target_from === "consensus").length} use consensus. ` + (V.weights_used ? "The fund's weights come from its Final Weight (%) column." : "Its Final Weight (%) column is empty, so the weights come from the Holdings sheet.")
    );
  }
  async function downloadWorkbook(say) {
    say("", "Preparing the workbook...");
    try {
      const r = await fetch("/api/inputs-workbook", { cache: "no-store" }).catch(() => {
        throw new Error("Couldn't reach the dashboard's server. Check the connection and try again.");
      });
      if (r.status === 401) throw new Error("You've been signed out. Reload the page and enter the password.");
      if (!r.ok) throw new Error(`The server couldn't send the workbook (${r.status}). Try again in a few minutes.`);
      const made = await window.SMIF_XLSX.convert(new Uint8Array(await r.arrayBuffer()));
      const url = URL.createObjectURL(new Blob([made.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = S.el("a", { href: url, download: "Dashboard Inputs.xlsx" });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
      say("ok", "Downloaded the workbook.");
    } catch (e) {
      say("err", `Not downloaded. ${e.message}`);
    }
  }
  function workbookSteps() {
    const msg = S.el("p", { class: "msg", role: "status", hidden: true });
    const say = (kind, text) => {
      msg.className = `msg ${kind}`;
      msg.textContent = text;
      msg.hidden = !text;
    };
    const button = S.el("button", { class: "btn primary", text: "Download the input workbook", onclick: async () => {
      button.disabled = true;
      await downloadWorkbook(say);
      button.disabled = false;
    } });
    return S.el(
      "div",
      { class: "card-inset" },
      S.el(
        "ol",
        { class: "steps" },
        S.el("li", {}, button, " Use it with the Workspace Lite add-in in Excel, on a Mac or on Windows. Always start from a new download.", msg),
        S.el("li", { text: "Open it in Excel, and check you're signed in on the Workspace Lite tab (Sign Out can be clicked). If anything changed (a rebalance, a new target price or conviction score), update the first sheet, 'Holdings & Price Targets'. Press Refresh on the Workspace Lite tab, and wait until every sheet has finished loading. If you see #SPILL!, #NAME?, #N/A everywhere or 'Please sign in', don't save: quit Excel and start again from a new download. Otherwise, save." }),
        S.el("li", { text: "Drop the saved file below. It is checked before it replaces anything, then the dashboard rebuilds." })
      )
    );
  }
  function developerCard() {
    const wrap = S.el("div", {});
    S.backend().then(async (b) => {
      const st = b.mode === "cloud" ? await S.api("/api/status").catch(() => b.status || {}) : b.status || {};
      const meta = S.data.meta, repo = st.repo, gh = repo ? `https://github.com/${repo}` : null;
      const link = (href, text) => S.el("a", { href, target: "_blank", rel: "noopener", text });
      const dl = (name, json) => {
        const a = S.el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" })), download: name });
        document.body.append(a);
        a.click();
        a.remove();
      };
      const msg = S.el("div", {});
      const say = (kind, text) => msg.replaceChildren(S.el("p", { class: "msg " + kind, text }));
      const where = b.mode === "cloud" ? st.test ? `Test site · branch ${st.branch}` : "Live site" : b.mode === "local" ? "Start Dashboard (this computer)" : "Opened as a file";
      const keys = () => {
        try {
          return Object.keys(localStorage).filter((k) => k.startsWith("smifdemo.") && k !== "smifdemo.dev");
        } catch (e) {
          return [];
        }
      };
      wrap.replaceChildren(
        S.el(
          "div",
          { class: "tiles small" },
          S.tile("This copy", where, st.commit ? `version ${String(st.commit).slice(0, 7)}` : st.version ? `deployed ${String(st.version.at || "").replace("T", " ").slice(0, 16)} UTC · version ${String(st.version.id).slice(0, 8)}` : ""),
          S.tile("Data built", meta.built || "–", `prices to ${meta.prices_to || "–"}`),
          S.tile("GitHub", b.mode !== "cloud" ? "not used here" : st.github_ok ? "connected" : "NOT connected", repo || "")
        ),
        msg,
        S.el(
          "div",
          { class: "dev-grid", style: "margin-top:12px" },
          S.el(
            "div",
            { class: "card" },
            S.el("h3", { text: "Files" }),
            S.el("p", { class: "sub", text: "What the site holds right now, as files." }),
            S.el(
              "div",
              { class: "dev-actions" },
              S.el("a", { class: "btn", href: "/api/inputs-workbook", download: "Dashboard Inputs.xlsx", text: "Input workbook as saved (.xlsx)", title: "Exactly as it was last uploaded. To refresh it in Excel, use the download on Update data." }),
              S.el("a", { class: "btn", href: "data/dashboard.json", download: "dashboard.json", text: "Site data (dashboard.json)" }),
              S.el("button", { class: "btn", text: "Theses (.json)", onclick: async () => dl("theses.json", b.mode === "file" ? S.data.theses : await S.api("/api/theses")) }),
              S.el("button", { class: "btn", text: "Calendar dates (.json)", onclick: async () => dl("calendar_dates.json", b.mode === "file" ? S.data.calendar?.team || {} : await S.api("/api/calendar")) }),
              S.el("button", { class: "btn", text: "Adopted rates (.json)", onclick: async () => dl("fund_assumptions.json", b.mode === "file" ? S.data.assumptions : await S.api("/api/assumptions")) })
            )
          ),
          S.el(
            "div",
            { class: "card" },
            S.el("h3", { text: "This browser" }),
            S.el("p", { class: "sub", text: `Saved here only: what-if holdings, unsaved thesis drafts, your name, views (${keys().length} item${keys().length === 1 ? "" : "s"}). Clearing them is a clean start for testing.` }),
            S.el(
              "div",
              { class: "dev-actions" },
              S.el("button", { class: "btn", text: "Clear this browser's saved state", onclick: () => {
                if (!confirm("Clear this browser's what-if holdings, unsaved thesis drafts, name and views? Nothing shared is affected.")) return;
                keys().forEach((k) => localStorage.removeItem(k));
                location.reload();
              } }),
              st.test ? null : S.el("button", { class: "btn", text: "Turn off developer mode", onclick: () => {
                S.setDev(false);
                location.href = location.pathname + "#inputs/update";
                location.reload();
              } })
            )
          ),
          st.test ? S.el(
            "div",
            { class: "card" },
            S.el("h3", { text: "Test site" }),
            S.el("p", { class: "sub", text: `Branch ${st.branch}. Saves go to inputs/test/ on this branch and uploads are checked and built but not published, so the live dashboard never changes from here, and merging this branch into main only brings code.` }),
            S.el(
              "div",
              { class: "dev-actions" },
              S.el("button", { class: "btn", text: "Bring in the latest live data", title: `Merge ${st.live_branch} into ${st.branch}`, onclick: async (e) => {
                e.target.disabled = true;
                try {
                  const j = await S.api("/api/dev/sync", { method: "POST" });
                  say(j.ok ? "ok" : "err", j.message || j.error);
                } catch (err) {
                  say("err", err.message);
                }
                e.target.disabled = false;
              } })
            )
          ) : null,
          S.el(
            "div",
            { class: "card" },
            S.el("h3", { text: "Last update" }),
            st.last ? S.el("pre", { class: "dev-json", text: JSON.stringify(st.last, null, 1) }) : S.el("p", { class: "note", text: "No update has run on this copy yet." }),
            st.last?.run_url ? S.el("p", { class: "note" }, "Full log: ", link(st.last.run_url, "GitHub Actions run")) : null
          ),
          S.el(
            "div",
            { class: "card" },
            S.el("h3", { text: "Changing the dashboard safely" }),
            S.el(
              "ol",
              { class: "dev-list" },
              S.el("li", { text: "Make the change on the dev branch (never straight on main): edit on your computer and push to dev, or edit on GitHub and pick dev." }),
              S.el("li", { text: "Cloudflare builds the test site from dev in about a minute, and GitHub runs every test. Check both." }),
              S.el("li", { text: "Try it on the test site: saves and uploads there can't touch the live dashboard." }),
              S.el("li", { text: "When it works, open a pull request from dev into main on GitHub and merge it. The live site updates by itself." })
            ),
            gh ? S.el(
              "p",
              { class: "note", style: "margin-top:8px" },
              link(gh, "Repository"),
              " · ",
              link(`${gh}/actions`, "Actions (updates and tests)"),
              " · ",
              link(`${gh}/compare/main...dev`, "dev vs main"),
              " · ",
              link("https://dash.cloudflare.com", "Cloudflare")
            ) : null,
            S.el("p", { class: "note", text: "Full instructions: README, sections “The live site” and “Developing”." })
          )
        )
      );
    });
    return S.el(
      "div",
      { class: "card" },
      S.el("h3", { text: "Developer" }),
      S.el("p", { class: "sub", text: "Build information, the site's files and tools for testing. Shown on test sites, or after opening the site with ?dev in the address." }),
      wrap
    );
  }
  function total() {
    return d3.sum(draft, (h) => h.weight).toFixed(2) + "%";
  }
  function apply() {
    const rows = draft.filter((h) => h.ric && h.weight > 0);
    const unknown = rows.filter((h) => h.ric !== "CASH" && !S.byRic.has(h.ric));
    if (!rows.length) {
      message = ["err", "Add at least one holding with a weight."];
      return render();
    }
    S.setHoldings(rows.map((h) => ({ ...h })), true);
    message = ["ok", `Applied ${rows.length} rows (total ${total()}).` + (unknown.length ? ` Ignored, not in the ASX 300 data: ${unknown.map((h) => h.ric).join(", ")}.` : "")];
    render();
  }
  function readFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames.find((n) => /holding/i.test(n)) || wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false });
        const hi = rows.findIndex((r) => r.some((c) => /^(ticker|code|ric|symbol)$/i.test(String(c).trim())));
        if (hi < 0) throw new Error("Couldn't find a Ticker column in the first rows of the file.");
        const head = rows[hi].map((c) => String(c || "").trim().toLowerCase());
        const ti = head.findIndex((c) => /^(ticker|code|ric|symbol)$/.test(c));
        const wi = head.findIndex((c) => /^weight/.test(c) || c === "%");
        if (wi < 0) throw new Error("Couldn't find a Weight column.");
        let list = rows.slice(hi + 1).map((r) => ({ ric: tickerToRic(r[ti]), weight: +r[wi] })).filter((h) => h.ric && Number.isFinite(h.weight) && h.weight > 0);
        if (d3.sum(list, (h) => h.weight) <= 1.5) list = list.map((h) => ({ ...h, weight: h.weight * 100 }));
        if (!list.length) throw new Error("No rows with a ticker and a positive weight.");
        draft = list;
        apply();
      } catch (err) {
        message = ["err", `Couldn't read ${file.name}: ${err.message}`];
        render();
      }
    };
    reader.readAsArrayBuffer(file);
  }
  function downloadCsv() {
    const csv = "Ticker,Weight (%)\n" + draft.filter((h) => h.ric).map((h) => `${h.ric},${h.weight}`).join("\n");
    const a = S.el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "holdings.csv" });
    document.body.append(a);
    a.click();
    a.remove();
  }
  S.onHoldingsChange(() => {
    draft = S.holdings.map((h) => ({ ...h }));
  });
  S.register("inputs", render, {
    subs: () => [
      { id: "update", label: "Update data", title: "Drop the refreshed workbook or AQR file, then rebuild" },
      { id: "holdings", label: "Holdings", title: "Try different holdings: drop a file or edit the table" },
      { id: "status", label: "Data status", title: "Data dates, warnings and what changed since the last build" },
      ...S.isDev() ? [{ id: "developer", label: "Developer", title: "Build info, files and test tools (developer mode)" }] : []
    ],
    initial: "update"
  });
})();
