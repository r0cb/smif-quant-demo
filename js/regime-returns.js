(() => {
  const { d3, MR, SMIF_REGIME_RETURNS: data } = window;
  let sectorData = data;
  try {
    sectorData = window.parent.SMIF_DATA?.meta?.regime_sectors ?? data;
  } catch {
  }
  const originalStyles = document.getElementById("pb-factors-card");
  const grid = originalStyles.parentElement;
  const card = document.createElement("div");
  card.className = "mr-card";
  card.innerHTML = `<div class="mr-pb-controls">
      <label>Returns <select class="dash-select" data-return-view>
        <option value="sector">Sector</option><option value="style">Style</option>
      </select></label>
      <label>Return history <select class="dash-select" data-history-window>
        <option value="10">Last 10 years</option><option value="all">Full available history</option>
      </select></label>
    </div>
    <div class="mr-return-plot" data-return-plot>
      <h3 data-heading></h3>
      <div class="mr-legend"><span class="mr-key"><span class="mr-swatch mr-sw-accent"></span>Selected regime</span><span class="mr-key"><span class="mr-swatch mr-sw-baseline"></span>All months</span></div>
      <div class="mr-chart" data-bars></div>
      <p class="mr-note" data-note></p>
    </div>`;
  grid.replaceWith(card);
  originalStyles.className = "mr-return-plot";
  card.append(originalStyles);
  const nextMonth = (month) => {
    const date = /* @__PURE__ */ new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + 1);
    return date.toISOString().slice(0, 7);
  };
  const all = (MR.ok("regime_monthly") || []).map(({ month, regime }) => ({
    regime,
    month: nextMonth(month)
  }));
  const accent = () => window.dash?.colors?.[0] || "var(--cds-chart-categorical-1)";
  function chart(el, rows, averages, bounds2, label, unit) {
    el.replaceChildren();
    const W = Math.max(280, el.clientWidth || 600), rowH = 28;
    const longest = d3.max(rows, (r) => r.name.length) || 8;
    const m = { l: Math.max(78, Math.round(longest * 6.4) + 14), r: 40, t: 4, b: 18 };
    const H = m.t + rows.length * rowH + m.b;
    const x = d3.scaleLinear().domain(bounds2).range([m.l, W - m.r]);
    const svg = d3.select(el).append("svg").attr("class", "mr-svg").attr("role", "img").attr("aria-label", label).attr("viewBox", `0 0 ${W} ${H}`);
    const tip = document.createElement("div");
    tip.className = "mr-tip";
    tip.hidden = true;
    el.appendChild(tip);
    svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", H - m.b).style("stroke", "var(--cds-chart-axis)");
    rows.forEach((r, i) => {
      const yy = m.t + i * rowH + 6, v = r.annual, avg = averages.get(r.name);
      svg.append("text").attr("x", m.l - 8).attr("y", yy + 11).attr("text-anchor", "end").text(r.name);
      svg.append("rect").attr("x", Math.min(x(0), x(v))).attr("y", yy).attr("width", Math.abs(x(v) - x(0))).attr("height", 15).style("fill", accent());
      if (Number.isFinite(avg)) svg.append("line").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", yy - 3).attr("y2", yy + 18).attr("class", "mr-return-baseline");
      svg.append("text").attr("class", "mr-strong").attr("x", v >= 0 ? x(v) + 4 : x(v) - 4).attr("y", yy + 11).attr("text-anchor", v >= 0 ? "start" : "end").text(MR.signed(v, 1));
      svg.append("rect").attr("x", m.l).attr("y", yy - 6).attr("width", W - m.l - m.r).attr("height", rowH).attr("fill", "transparent").on("pointermove", (ev) => {
        const [px, py] = d3.pointer(ev, svg.node());
        const scale = el.clientWidth / W || 1;
        MR.tip(el, tip, [
          `${r.name} in ${MR.selected().toLowerCase()}`,
          `${MR.signed(v, 1)}${unit} a year over ${r.sample.length} months`,
          Number.isFinite(avg) ? `All months ${MR.signed(avg, 1)}${unit}` : ""
        ].filter(Boolean), px * scale, py * scale);
      }).on("pointerleave", () => {
        tip.hidden = true;
      });
    });
    x.ticks(5).forEach((t) => svg.append("text").attr("x", x(t)).attr("y", H - 4).attr("text-anchor", "middle").text(MR.num(t, 0)));
  }
  const bounds = (series) => {
    const low = Math.min(-1, d3.min(series)), high = Math.max(1, d3.max(series));
    const padding = (high - low) * 0.12;
    return d3.scaleLinear().domain([low - padding, high + padding]).nice().domain();
  };
  const covered = (monthly) => all.filter(({ month }) => monthly[month]);
  const span = (sample) => sample.length ? `${MR.month(sample[0].month)} to ${MR.month(sample.at(-1).month)}` : "";
  const view = card.querySelector("[data-return-view]");
  const historyWindow = card.querySelector("[data-history-window]");
  const plot = card.querySelector("[data-return-plot]");
  const lastMonth = covered(sectorData?.sectorMonthly || {}).at(-1)?.month;
  const cutoff = lastMonth && `${Number(lastMonth.slice(0, 4)) - 10}${lastMonth.slice(4)}`;
  function redraw() {
    const selected = MR.selected();
    const style = view.value === "style";
    const full = historyWindow.value === "all";
    originalStyles.hidden = !(style && full);
    plot.hidden = !originalStyles.hidden;
    if (plot.hidden) {
      dash.draw("pb-factors");
      return;
    }
    const monthly = (style ? data?.styleMonthly : sectorData?.sectorMonthly) || {};
    const names = (style ? data?.styles : sectorData?.sectors) || [];
    const history = covered(monthly).filter(({ month }) => full || !cutoff || month > cutoff);
    const sample = history.filter(({ regime }) => regime === selected);
    const heading = style ? "Factor returns in the month after a reading, % a year" : "Sector returns relative to the ASX 300 in the month after a reading, points a year";
    plot.querySelector("[data-heading]").textContent = heading;
    const source = style ? "Factors are AQR long-short portfolios in US dollars; the market is the S&P/ASX 200 Accumulation Index in Australian dollars." : "LSEG Workspace, Sector_Indices sheet. Both sectors and the ASX 300 benchmark use accumulation indices, including reinvested dividends.";
    plot.querySelector("[data-note]").textContent = `${span(history)}. ${selected}: ${sample.length} months. Each return follows the regime reading by one month; monthly mean × 12. ${source}`;
    const bars = plot.querySelector("[data-bars]");
    bars.replaceChildren();
    if (!sample.length) return;
    const rows = (readings) => names.flatMap((name) => {
      const available = readings.filter(({ month }) => Number.isFinite(monthly[month][name]));
      return available.length ? [{
        name,
        sample: available,
        annual: 12 * d3.mean(available, ({ month }) => monthly[month][name])
      }] : [];
    });
    const averages = new Map(rows(history).map((r) => [r.name, r.annual]));
    chart(
      bars,
      rows(sample),
      averages,
      bounds([...d3.group(history, ({ regime }) => regime).values()].flatMap(rows).map((row) => row.annual)),
      `${heading}, ${selected}`,
      style ? "%" : " points"
    );
  }
  document.querySelector('[data-draw="regime-select"]').addEventListener("change", redraw);
  view.addEventListener("change", redraw);
  historyWindow.addEventListener("change", redraw);
  let resizeTimer, lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(redraw, 150);
  });
  redraw();
})();
