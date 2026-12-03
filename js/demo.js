(function() {
  const S = window.SMIF;
  if (!S || !S.data) return;
  document.documentElement.classList.add("demo");
  document.head.append(S.el("style", {}, `
    .demo-strip { position: fixed; left: 12px; bottom: 10px; z-index: 60; max-width: calc(100vw - 24px); font-size: 12px;
      line-height: 1.35; padding: 5px 10px; border-radius: 999px; background: rgba(32, 33, 36, .86); color: #fff; pointer-events: none; }
    .demo-toast { position: fixed; left: 50%; top: 72px; transform: translateX(-50%); z-index: 70; font-size: 13px; padding: 8px 14px;
      border-radius: 8px; background: #202124; color: #fff; box-shadow: 0 4px 16px rgba(0,0,0,.2); }
    .demo-toast[hidden] { display: none; }
    .demo-laptop { display: none; }
    @media (max-width: 700px) { .demo-strip { border-radius: 8px; font-size: 11px; } .demo-laptop { display: inline; } }`));
  document.body.append(S.el(
    "div",
    { class: "demo-strip", role: "note" },
    "Read-only demo · Data frozen at 30 Nov 2026 · The portfolio is for illustrative purposes only · Not financial advice · Data: LSEG, Yahoo Finance, AQR Capital Management, LLC",
    S.el("span", { class: "demo-laptop", text: " · Best on a laptop" })
  ));
  const toast = S.el("div", { class: "demo-toast", role: "status", hidden: true });
  document.body.append(toast);
  let timer;
  S.demoNote = (msg) => {
    toast.textContent = msg || "This is a read-only demo, so changes are switched off.";
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  };
  const HIDE = /^(\+ |Delete|Save|Discard|Load a |Adopt|Add another business|Add peer|Apply to dashboard|Reset to workbook|Edit catalysts|Choose (a )?file|Upload|Rebuild|Confirm or change|Change the date|Remove our date|Click again to remove)/;
  const READONLY = 'input.dcf-in, #tab-inputs .hold-table input, input[aria-label="Analyst"]';
  const DISABLE = 'select.dcf-basis, textarea[placeholder^="Why these numbers"], #tab-macro [data-f]:is(input, select, textarea), #tab-calendar .cal-form :is(input, select, textarea), input[type=file]';
  const HIDE_SEL = 'button.remove[aria-label^="Remove"], #tab-macro button[data-f]:not([data-f^="pick-"]), #tab-macro button.chip';
  function lock() {
    pending = false;
    document.querySelectorAll("button:not([data-demo])").forEach((b) => {
      b.dataset.demo = "1";
      if (HIDE.test((b.textContent || "").trim())) b.style.display = "none";
    });
    document.querySelectorAll(HIDE_SEL).forEach((b) => {
      b.style.display = "none";
    });
    document.querySelectorAll(READONLY).forEach((i) => {
      i.readOnly = true;
    });
    document.querySelectorAll(DISABLE).forEach((i) => {
      i.disabled = true;
    });
  }
  let pending = false;
  new MutationObserver(() => {
    if (!pending) {
      pending = true;
      requestAnimationFrame(lock);
    }
  }).observe(document.body, { childList: true, subtree: true });
  lock();
  ["dragover", "drop"].forEach((type) => document.addEventListener(type, (e) => {
    if (![...e.dataTransfer?.types || []].includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    if (type === "drop") S.demoNote();
  }, true));
})();
