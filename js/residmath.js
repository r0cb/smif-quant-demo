(function(root) {
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
  function solve(A, b) {
    const n = b.length, M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) {
        const m = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= m * M[c][k];
      }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
      let t = M[r][n];
      for (let k = r + 1; k < n; k++) t -= M[r][k] * x[k];
      x[r] = t / M[r][r];
    }
    return x;
  }
  function ols(y, X) {
    const rows = y.map((_, i) => i).filter((i) => isNum(y[i]) && X.every((x) => isNum(x[i])));
    const n = rows.length, k = X.length, dof = n - k - 1;
    if (dof < 1) return null;
    const my = mean(rows.map((i) => y[i])), mx = X.map((x) => mean(rows.map((i) => x[i])));
    const sx = X.map((x, j) => Math.sqrt(rows.reduce((t, i) => t + (x[i] - mx[j]) ** 2, 0)));
    if (sx.some((v) => !(v > 0))) return null;
    const z = X.map((x, j) => rows.map((i) => (x[i] - mx[j]) / sx[j]));
    const dot = (a, b2) => a.reduce((t, v, i) => t + v * b2[i], 0);
    const yc = rows.map((i) => y[i] - my);
    const b = solve(z.map((a) => z.map((c) => dot(a, c))), z.map((a) => dot(a, yc)));
    if (!b) return null;
    const beta = b.map((v, j) => v / sx[j]);
    const alpha = my - beta.reduce((t, v, j) => t + v * mx[j], 0);
    const resid = y.map(() => null), fitted = y.map(() => null);
    let ssr = 0;
    for (const i of rows) {
      fitted[i] = fit(alpha, beta, X, i);
      resid[i] = y[i] - fitted[i];
      ssr += resid[i] ** 2;
    }
    return { alpha, beta, resid, fitted, sd: Math.sqrt(ssr / dof), r2: 1 - ssr / dot(yc, yc), n };
  }
  const fit = (alpha, beta, X, i) => beta.reduce((t, b, j) => t + b * X[j][i], alpha);
  function stock(m, M, names) {
    if (!m || !M || !Array.isArray(m.resid) || m.resid.length !== M.weeks.length || !isNum(m.alpha) || !isNum(m.sd)) return null;
    const X = names.map((f) => M.factors[f]), beta = names.map((f) => m.beta[f]);
    const resid = m.resid.map((v) => isNum(v) ? v / 1e4 : null);
    const fitted = resid.map((v, i) => v === null ? null : fit(m.alpha, beta, X, i));
    return {
      alpha: m.alpha,
      beta,
      resid,
      fitted,
      y: resid.map((v, i) => v === null ? null : v + fitted[i]),
      sd: m.sd,
      r2: m.r2,
      n: resid.filter((v) => v !== null).length
    };
  }
  function portfolioReturns(rows, weeks) {
    return Array.from({ length: weeks }, (_, i) => {
      const on = rows.filter((r) => isNum(r.y[i])), w = on.reduce((t, r) => t + r.w, 0);
      return w > 0 ? on.reduce((t, r) => t + r.w * r.y[i], 0) / w : null;
    });
  }
  const beyond = (resid, sd, k = 3) => resid.map((_, i) => i).filter((i) => isNum(resid[i]) && Math.abs(resid[i]) > k * sd);
  function weekOf(day, weeks) {
    const i = weeks.findIndex((w) => w >= day);
    if (i < 0) return -1;
    const gap = Math.round((Date.parse(weeks[i] + "T00:00:00Z") - Date.parse(day + "T00:00:00Z")) / 864e5);
    return gap <= 6 ? i : -1;
  }
  function pastEvents(past, merged, today) {
    const kinds = /* @__PURE__ */ new Set(["result", "update", "agm", "other"]);
    const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    const out = (past || []).filter((e) => e.date <= today);
    const known = [...out];
    for (const e of merged || []) {
      if (!e.ric || !kinds.has(e.kind) || (e.alt || e.date) > today) continue;
      if (known.some((p) => p.ric === e.ric && p.kind === e.kind && days(p.date, e.date) <= (e.kind === "other" ? 0 : 10))) continue;
      out.push({
        ric: e.ric,
        kind: e.kind,
        title: e.title,
        date: e.date,
        alt: e.alt || null,
        source: "The site's calendar",
        expected: e.status === "expected"
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.ric.localeCompare(b.ric));
  }
  root.SMIF_RESID = { ols, stock, portfolioReturns, beyond, weekOf, pastEvents };
})(typeof globalThis !== "undefined" ? globalThis : window);
