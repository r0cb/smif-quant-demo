window.refreshRegimeMacro = (snapshot) => {
  const saved = window.SMIF_REGIME_MACRO || {};
  let dashboardData;
  try {
    dashboardData = window.parent.SMIF_DATA;
  } catch {
  }
  const macro = dashboardData?.meta?.macro_team;
  const dashboard = macro?.series;
  snapshot.smif_book = window.regimeSectorWeights(dashboardData);
  const forecasts = [macro?.rba_forecasts, window.SMIF_RBA_FORECASTS].filter((publication) => publication?.release >= "2026-11" && publication.rows?.length).sort((a, b) => b.release.localeCompare(a.release))[0];
  if (forecasts) snapshot.rba_forecasts = forecasts.rows;
  snapshot.rba_forecast_release = [{ label: forecasts?.label || "November 2026 (saved snapshot)" }];
  const mappings = {
    "Cash rate target": ["au_cash_target_daily", "RBA F1", "day"],
    "2-year government bond yield": ["au_2y_monthly", "RBA F2.1"],
    "10-year government bond yield": ["au_10y_monthly", "RBA F2.1"],
    "Real GDP growth, year-ended": ["au_gdp_growth", "ABS via RBA H1", "quarter"],
    "GDP per capita growth, year-ended": ["au_gdp_per_capita_yoy", "ABS via RBA H1", "quarter"],
    "Unemployment rate": ["au_unemployment", "ABS via RBA H5"],
    "NAB business conditions": ["au_nab_conditions", "NAB via RBA H3"],
    "Westpac-MI consumer sentiment": ["au_consumer_sentiment", "Westpac-MI via RBA H3"],
    "Trimmed mean CPI, year-ended": ["au_trimmed_mean_yoy", "ABS via RBA G1", "quarter"],
    "Headline CPI, year-ended": ["au_cpi_yoy", "ABS via RBA G1", "quarter"],
    "Wage price index, year-ended": ["au_wage_growth_yoy", "ABS via RBA H4", "quarter"],
    "Housing credit growth, year-ended": ["au_housing_credit_yoy", "RBA D1"],
    "RBA commodity price index (SDR)": ["au_commodity_prices_sdr", "RBA I2"],
    "AUD/USD": ["aud_usd_daily", "RBA F11.1", "day"],
    "Trade-weighted index": ["aud_twi", "RBA F11"]
  };
  function observations(id) {
    const byMonth = /* @__PURE__ */ new Map();
    for (const series of [saved[id], dashboard?.[id]]) {
      series?.d.forEach((date, i) => {
        const value = series.v[i], month = date.slice(0, 7);
        if (Number.isFinite(value) && date >= (byMonth.get(month)?.date || "")) {
          byMonth.set(month, { date, month, value });
        }
      });
    }
    return [...byMonth.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  function period(date, frequency) {
    const parsed = /* @__PURE__ */ new Date(date + "T00:00:00Z");
    const month = parsed.toLocaleString("en-AU", { month: "short", timeZone: "UTC" });
    const year = parsed.getUTCFullYear();
    if (frequency === "day") return `${parsed.getUTCDate()} ${month} ${year}`;
    return `${month}${frequency === "quarter" ? " quarter" : ""} ${year}`;
  }
  const historyByName = /* @__PURE__ */ new Map();
  for (const row of snapshot.indicator_history) {
    if (!historyByName.has(row.indicator)) historyByName.set(row.indicator, []);
    historyByName.get(row.indicator).push(row);
  }
  snapshot.indicators = snapshot.indicators.map((row) => {
    const mapping = mappings[row.indicator];
    if (!mapping) return row;
    const [id, source, frequency] = mapping;
    const points = observations(id);
    const latest = points.at(-1);
    const embedded = historyByName.get(row.indicator) || [];
    if (!latest || latest.month < (embedded.at(-1)?.period || "")) return row;
    const previous = points.at(-2)?.value ?? null;
    const monthsAgo = (years) => `${Number(latest.month.slice(0, 4)) - years}${latest.month.slice(4)}`;
    const yearAgo = points.find(({ month }) => month === monthsAgo(1))?.value ?? null;
    const history = new Map(embedded.map((point) => [point.period, point.value]));
    points.forEach(({ month, value }) => history.set(month, value));
    historyByName.set(row.indicator, [...history].sort(([a], [b]) => a.localeCompare(b)).filter(([month]) => month > monthsAgo(5)).map(([period2, value]) => ({ indicator: row.indicator, period: period2, value })));
    return {
      ...row,
      feedLinked: true,
      value: latest.value,
      previous,
      year_ago: yearAgo,
      change: previous === null ? null : latest.value - previous,
      period: period(latest.date, frequency),
      source
    };
  });
  snapshot.indicator_history = [...historyByName.values()].flat();
  const cash = new Map(observations("au_cash_target_daily").map((point) => [point.month, point.value]));
  snapshot.cash_timeline = snapshot.regime_monthly.map((row) => ({
    ...row,
    cash_rate: cash.get(row.month) ?? row.cash_rate
  }));
  const lastRegime = snapshot.regime_monthly.at(-1)?.month;
  for (const [month, cash_rate] of cash) {
    if (month > lastRegime) snapshot.cash_timeline.push({ month, cash_rate, regime: null, policy: null });
  }
};
window.regimeSectorWeights = (dashboard) => {
  if (!dashboard?.universe?.length || !dashboard.holdings?.length) return [];
  const stocks = new Map(dashboard.universe.map((stock) => [stock.ric, stock]));
  const holdings = dashboard.holdings.filter((row) => stocks.has(row.ric) && row.weight > 0);
  const equityWeight = holdings.reduce((sum, row) => sum + row.weight, 0);
  const benchmarkWeight = dashboard.universe.reduce((sum, stock) => sum + (stock.bw > 0 ? stock.bw : 0), 0);
  if (!equityWeight || !benchmarkWeight) return [];
  const sectors = /* @__PURE__ */ new Map();
  const sectorFor = (stock) => {
    const name = stock.sector === "IT" ? "Information Technology" : stock.sector || "Unclassified";
    if (!sectors.has(name)) sectors.set(name, { sector: name, fund_weight: 0, benchmark_weight: 0 });
    return sectors.get(name);
  };
  for (const row of holdings) sectorFor(stocks.get(row.ric)).fund_weight += 100 * row.weight / equityWeight;
  for (const stock of dashboard.universe) {
    if (stock.bw > 0) sectorFor(stock).benchmark_weight += 100 * stock.bw / benchmarkWeight;
  }
  return [...sectors.values()].map((row) => ({
    ...row,
    active_weight: row.fund_weight - row.benchmark_weight
  }));
};
