(function() {
  const S = window.SMIF;
  if (/[?&]still\b/.test(location.search)) document.documentElement.classList.add("still");
  const tabs = [...document.querySelectorAll(".tabs button")];
  const underline = document.querySelector(".tab-underline");
  if (!S.data) {
    document.querySelector("main").replaceChildren(S.el ? S.el("div", {
      class: "empty",
      text: "No data yet. Run  python update_dashboard.py  in the project folder, then reload this page."
    }) : "");
    return;
  }
  function moveUnderline(btn) {
    const nav = btn.parentElement.getBoundingClientRect(), r = btn.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(btn).paddingLeft) || 0;
    underline.style.left = r.left - nav.left + btn.parentElement.scrollLeft + pad + "px";
    underline.style.width = r.width - 2 * pad + "px";
  }
  const subbar = document.querySelector(".subbar");
  const NS = "http://www.w3.org/2000/svg";
  const still = () => document.documentElement.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  function renderSubs(name, animate) {
    const t = S.tabs[name], btn = tabs.find((b) => b.dataset.tab === name);
    const list = t?.subs ? t.subs() : [];
    if (list.length && !list.some((x) => x.id === t.sub)) t.sub = list[0].id;
    const row = S.el(
      "div",
      { class: "subtabs", role: "tablist", "aria-label": `${btn?.textContent || ""} sections` },
      ...list.map((x, i) => {
        const b = S.el("button", {
          class: "subtab" + (x.kind ? " " + x.kind : ""),
          role: "tab",
          "aria-selected": String(x.id === t.sub),
          title: x.title || x.label,
          style: `--i:${i}`,
          onclick: () => pickSub(name, x.id)
        }, S.el("span", { text: x.label }));
        if (x.closable) b.append(S.el("span", {
          class: "x",
          role: "button",
          "aria-label": "Close " + x.label,
          title: "Close",
          text: "×",
          onclick: (e) => {
            e.stopPropagation();
            closeSub(name, x.id);
          }
        }));
        return b;
      })
    );
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "links");
    subbar.classList.remove("pop");
    subbar.replaceChildren(svg, row);
    const h = list.length ? "112px" : "56px";
    if (document.documentElement.style.getPropertyValue("--topbar-h") !== h) document.documentElement.style.setProperty("--topbar-h", h);
    subbar.hidden = !list.length;
    if (!list.length || !btn) return;
    const bar = subbar.getBoundingClientRect(), r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2 - bar.left, w = row.offsetWidth;
    const left = Math.max(12, Math.min(bar.width - w - 12, cx - w / 2));
    row.style.left = left + "px";
    const top = row.offsetTop, ym = 7, y0 = -5;
    [...row.children].forEach((b) => {
      const bx = left + b.offsetLeft + b.offsetWidth / 2, dx = bx - cx, rr = Math.min(8, Math.abs(dx) / 2), s = Math.sign(dx);
      const d = Math.abs(dx) < 2 ? `M${cx},${y0}V${top}` : `M${cx},${y0}V${ym - rr}Q${cx},${ym} ${cx + s * rr},${ym}H${bx - s * rr}Q${bx},${ym} ${bx},${ym + rr}V${top}`;
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      if (b.getAttribute("aria-selected") === "true") path.setAttribute("class", "on");
      svg.append(path);
    });
    if (animate && !still()) {
      svg.querySelectorAll("path").forEach((pth) => pth.style.setProperty("--len", Math.ceil(pth.getTotalLength())));
      void subbar.offsetWidth;
      subbar.classList.add("pop");
    }
  }
  function pickSub(name, id) {
    const t = S.tabs[name];
    if (t.sub === id) return;
    t.sub = id;
    S.closeStock();
    if (t.onSub) t.onSub(id);
    else t.render();
    renderSubs(name, false);
    setHash(name);
    window.scrollTo(0, 0);
  }
  function closeSub(name, id) {
    const t = S.tabs[name], wasOn = t.sub === id;
    if (t.onClose) t.onClose(id);
    if (wasOn) {
      t.sub = null;
      t.render();
    }
    renderSubs(name, false);
    setHash(name);
  }
  function setHash(name) {
    const sub = S.tabs[name]?.sub, h = "#" + name + (sub ? "/" + encodeURIComponent(sub) : "");
    if (location.hash !== h) history.replaceState(null, "", location.search + h);
  }
  S.closeSub = closeSub;
  S.refreshSubs = () => {
    if (S.current) {
      renderSubs(S.current, false);
      setHash(S.current);
    }
  };
  function show(name, sub) {
    if (name === "qarp") name = "screener";
    if (!S.tabs[name]) name = S.tabs.overview ? "overview" : "portfolio";
    const fresh = name !== S.current;
    if (sub != null) S.tabs[name].sub = sub;
    tabs.forEach((b) => {
      const on = b.dataset.tab === name;
      b.setAttribute("aria-selected", on);
      b.tabIndex = on ? 0 : -1;
      if (on) moveUnderline(b);
    });
    Object.entries(S.tabs).forEach(([n, t2]) => {
      const panel = document.getElementById("tab-" + n);
      const on = n === name;
      panel.classList.toggle("active", on);
      if (!on && t2.hide) t2.hide();
    });
    S.closeStock();
    const t = S.tabs[name];
    S.current = name;
    if (t.subs && t.sub == null) t.sub = t.subs()[0]?.id ?? null;
    t.render();
    t.dirty = false;
    renderSubs(name, fresh);
    setHash(name);
  }
  S.show = show;
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => show(b.dataset.tab));
    b.addEventListener("keydown", (e) => {
      const k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (k) {
        const nb = tabs[(i + k + tabs.length) % tabs.length];
        nb.focus();
        show(nb.dataset.tab);
      }
    });
  });
  document.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => show(...b.dataset.goto.split("/"))));
  window.addEventListener("resize", () => {
    moveUnderline(tabs.find((b) => b.getAttribute("aria-selected") === "true"));
    renderSubs(S.current, false);
  });
  const banner = document.getElementById("edited-banner");
  const syncBanner = () => {
    banner.hidden = !S.edited;
  };
  S.onHoldingsChange(() => {
    syncBanner();
    const t = S.tabs[S.current];
    if (t && S.current !== "inputs") {
      t.render();
      t.dirty = false;
    }
  });
  syncBanner();
  const [startTab, ...startRest] = location.hash.slice(1).split("/"), startSub = startRest.join("/");
  if (startSub && decodeURIComponent(startSub).startsWith("stock:") && S.openStockPage) S.openStockPage(decodeURIComponent(startSub).slice(6));
  else show(startTab || "theses", startSub ? decodeURIComponent(startSub) : startTab ? void 0 : "NCK");
})();
