(() => {
  const { d3, MR, SMIF_REGIME_RETURNS: data } = window;
  const card = document.getElementById("analogues");
  const rba = document.getElementById("rba-forecasts");
  if (!card || !rba || !MR) return;
  const title = card.querySelector("h3"), episodesWrap = card.querySelector(".mr-table-wrap");
  const note = card.querySelector(":scope > .mr-note");
  const episodesTitle = title.textContent;
  const styles = (data?.styles || []).filter((s) => data.styleMonthly);
  const controls = document.createElement("label");
  controls.className = "mr-pb-controls";
  controls.innerHTML = `Show <select class="dash-select" aria-label="Analogue view">
      <option value="episodes">Closest past periods</option><option value="months">Every month since 1993</option></select>`;
  const select = controls.querySelector("select");
  const monthsWrap = document.createElement("div");
  monthsWrap.className = "mr-table-wrap";
  monthsWrap.hidden = true;
  episodesWrap.after(monthsWrap);
  monthsWrap.after(controls);
  const addMonths = (month, n) => {
    const d = /* @__PURE__ */ new Date(`${month}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 7);
  };
  const next12 = (month, name) => {
    let total = 1;
    for (let k = 1; k <= 12; k++) {
      const v = data.styleMonthly[addMonths(month, k)]?.[name];
      if (!Number.isFinite(v)) return null;
      total *= 1 + v / 100;
    }
    return (total - 1) * 100;
  };
  function drawMonths() {
    const months = MR.ok("regime_monthly") || [];
    const episodes = MR.ok("analogues") || [];
    const inEpisode = (m) => episodes.find((e) => e.start && e.end && m >= e.start && m <= e.end);
    const current = MR.current()?.regime;
    const head = `<thead><tr><th>Month</th><th>Regime</th>${styles.map((s) => `<th class="mr-num">${s}</th>`).join("")}</tr></thead>`;
    const rows = [...months].reverse().map((r) => {
      const ep = inEpisode(r.month);
      const cells = styles.map((s) => {
        const v = next12(r.month, s);
        return `<td class="mr-num${v !== null && v < 0 ? " mr-bad" : ""}">${v === null ? "—" : MR.signed(v, 1)}</td>`;
      }).join("");
      return `<tr${ep ? ` class="mr-episode" title="In the ${ep.episode} episode, one of the closest past periods"` : ""}><td>${MR.month(r.month)}</td><td${r.regime === current ? ' class="mr-current"' : ""}>${r.regime}</td>${cells}</tr>`;
    }).join("");
    monthsWrap.innerHTML = `<table class="mr-table">${head}<tbody>${rows}</tbody></table>`;
  }
  function level() {
    const rbaWrap = rba.querySelector(".mr-table-wrap");
    rbaWrap.style.height = "";
    const h = rbaWrap.querySelector("table")?.offsetHeight;
    if (!h) return;
    [rbaWrap, episodesWrap, monthsWrap].forEach((w) => {
      w.style.height = `${h + 2}px`;
    });
  }
  function show() {
    const months = select.value === "months";
    episodesWrap.hidden = months;
    monthsWrap.hidden = !months;
    title.textContent = months ? "Every month since 1993: returns over the following 12 months, %" : episodesTitle;
    note.hidden = !months;
    if (months && !monthsWrap.firstChild) drawMonths();
    level();
  }
  select.addEventListener("change", show);
  window.addEventListener("resize", level);
  const start = () => MR.ok("regime_monthly") ? show() : setTimeout(start, 200);
  start();
})();
