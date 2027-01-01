// Fixed offline report script. Model output is only read as text or numeric chart data.
export const reportRuntime = `
const infoPop = document.createElement("div");
infoPop.className = "info-pop";
infoPop.setAttribute("aria-hidden", "true");
infoPop.hidden = true;
document.body.append(infoPop);
function showInfoPop(event) {
  const tip = event.target.closest && event.target.closest(".info-tip");
  const body = tip && tip.querySelector(".tip-body");
  if (!body) return;
  infoPop.innerHTML = body.innerHTML;
  infoPop.hidden = false;
  const anchor = tip.getBoundingClientRect();
  const width = infoPop.offsetWidth;
  const height = infoPop.offsetHeight;
  const right = document.documentElement.clientWidth - 8;
  const below = anchor.bottom + 6;
  infoPop.style.left = Math.max(8, Math.min(anchor.left - 12, right - width)) + "px";
  infoPop.style.top = Math.max(8, below + height <= window.innerHeight - 8 ? below : anchor.top - height - 6) + "px";
}
function hideInfoPop(event) {
  if (event.relatedTarget && event.target.closest && event.target.closest(".info-tip") && event.target.closest(".info-tip").contains(event.relatedTarget)) return;
  infoPop.hidden = true;
}
document.addEventListener("pointerover", showInfoPop);
document.addEventListener("pointerout", hideInfoPop);
document.addEventListener("focusin", showInfoPop);
document.addEventListener("focusout", hideInfoPop);
window.addEventListener("scroll", () => { infoPop.hidden = true; }, true);
const tocTooltip = document.createElement("div");
tocTooltip.className = "toc-tooltip";
tocTooltip.setAttribute("aria-hidden", "true");
tocTooltip.hidden = true;
document.body.append(tocTooltip);

function showTocTooltip(event) {
  const link = event.target.closest(".sidebar .toc-link");
  if (!link || link.scrollWidth <= link.clientWidth) return;
  tocTooltip.textContent = link.textContent;
  tocTooltip.hidden = false;
  const anchor = link.getBoundingClientRect();
  const width = tocTooltip.offsetWidth;
  const height = tocTooltip.offsetHeight;
  const right = document.documentElement.clientWidth - 8;
  const below = anchor.bottom + 6;
  tocTooltip.style.left = Math.max(8, Math.min(anchor.left, right - width)) + "px";
  tocTooltip.style.top = Math.max(8, below + height <= window.innerHeight - 8
    ? below : anchor.top - height - 6) + "px";
}

function hideTocTooltip() {
  tocTooltip.hidden = true;
}

const toc = document.querySelector(".sidebar");
toc.addEventListener("pointerover", showTocTooltip);
toc.addEventListener("pointerout", hideTocTooltip);
toc.addEventListener("focusin", showTocTooltip);
toc.addEventListener("focusout", hideTocTooltip);
toc.addEventListener("click", hideTocTooltip);
document.addEventListener("scroll", hideTocTooltip, true);
window.addEventListener("resize", hideTocTooltip);
const tocButton = toc.querySelector(".report-toc-fab");
const tocSections = toc.querySelector(".toc-sections");
const tocLinks = Array.from(toc.querySelectorAll(".toc-link"));
const floatingToc = matchMedia("(max-width: 900px)");
let activeTocLink;
let clickedTocPosition;
let reportViewportTop = 0;
let reportViewportBottom;
let tocFrame = 0;
let tocPositions;
const reportMain = document.querySelector("main");

function revealTocLink(link) {
  if (!link?.getClientRects().length) return;
  const scroller = floatingToc.matches ? tocSections : toc;
  const linkBounds = link.getBoundingClientRect();
  const viewport = scroller.getBoundingClientRect();
  const top = viewport.top + scroller.clientTop;
  const bottom = top + scroller.clientHeight;
  if (linkBounds.top < top) scroller.scrollTop += linkBounds.top - top;
  else if (linkBounds.bottom > bottom) scroller.scrollTop += linkBounds.bottom - bottom;
}

function setActiveTocLink(link) {
  if (activeTocLink === link) return;
  activeTocLink?.removeAttribute("aria-current");
  activeTocLink = link;
  if (!link) return;
  link.setAttribute("aria-current", "location");
  const section = link.closest("details");
  if (section && !link.closest("summary")) section.open = true;
  revealTocLink(link);
}

function updateTocPosition() {
  tocFrame = 0;
  if (clickedTocPosition && Math.abs(window.scrollY - clickedTocPosition.scrollY) < 1) return;
  clickedTocPosition = undefined;
  const scrollY = window.scrollY;
  tocPositions ??= tocLinks.flatMap((link, index) => {
    const target = document.getElementById(link.getAttribute("href").slice(1));
    return target?.getClientRects().length
      ? [{link, index, top: target.getBoundingClientRect().top + scrollY}]
      : [];
  }).sort((a, b) => a.top - b.top || a.index - b.index);
  const marker = scrollY + reportViewportTop + 32;
  const atBottom = scrollY > 0 &&
    scrollY + document.documentElement.clientHeight >= document.documentElement.scrollHeight - 1;
  let start = 0;
  let end = tocPositions.length;
  while (start < end) {
    const middle = (start + end) >>> 1;
    if (tocPositions[middle].top <= marker) start = middle + 1;
    else end = middle;
  }
  setActiveTocLink((atBottom ? tocPositions.at(-1) : tocPositions[Math.max(0, start - 1)])?.link);
}

function scheduleTocPosition() {
  if (!tocFrame) tocFrame = requestAnimationFrame(updateTocPosition);
}

function openFloatingToc() {
  tocButton.setAttribute("aria-expanded", "true");
  revealTocLink(activeTocLink);
}
window.addEventListener("scroll", scheduleTocPosition, {passive:true});
function invalidateTocPosition() {
  tocPositions = undefined;
  scheduleTocPosition();
}
window.addEventListener("resize", invalidateTocPosition);
if (reportMain && typeof ResizeObserver !== "undefined") new ResizeObserver(invalidateTocPosition).observe(reportMain);
document.fonts?.ready.then(invalidateTocPosition);
document.addEventListener("toggle", event => {
  if (!toc.contains(event.target)) invalidateTocPosition();
}, true);
let tocPinned = false;
let tocCloseTimer;
function closeFloatingToc() {
  clearTimeout(tocCloseTimer);
  tocPinned = false;
  if (tocButton?.getAttribute("aria-expanded") !== "true") return false;
  tocButton.setAttribute("aria-expanded", "false");
  return true;
}
tocButton?.addEventListener("pointerenter", event => {
  if (event.pointerType === "mouse") openFloatingToc();
});
toc.addEventListener("pointerenter", () => clearTimeout(tocCloseTimer));
toc.addEventListener("pointerleave", event => {
  if (event.pointerType !== "mouse" || tocPinned) return;
  clearTimeout(tocCloseTimer);
  tocCloseTimer = setTimeout(() => {
    if (!tocPinned && !toc.querySelector(".toc-sections")?.contains(document.activeElement)) closeFloatingToc();
  }, 220);
});
toc.addEventListener("focusout", event => {
  if (!tocPinned && !toc.matches(":hover") && !toc.contains(event.relatedTarget)) closeFloatingToc();
});
tocButton?.addEventListener("click", event => {
  if (tocPinned || (event.detail === 0 && tocButton.getAttribute("aria-expanded") === "true")) {
    closeFloatingToc();
    return;
  }
  clearTimeout(tocCloseTimer);
  tocPinned = true;
  openFloatingToc();
});
document.addEventListener("pointerdown", event => {
  if (!toc.contains(event.target)) closeFloatingToc();
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  hideTocTooltip();
  if (closeFloatingToc() && toc.contains(document.activeElement)) tocButton.focus();
});

const embedded = window.parent !== window && document.body.classList.contains("embedded");
const charts = new Map();
// 条形图：条尾写分数或原因，画 60 分及格线。图表配置只能是 JSON，所以标注在这里画。
function barLabelPlugin(custom, background) {
  return { id: "evaluationBarLabels",
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea, scales: { x } } = chart;
      const lineX = x.getPixelForValue(custom.passLine);
      ctx.save();
      ctx.strokeStyle = "#d24b72";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(lineX, chartArea.top);
      ctx.lineTo(lineX, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "11px sans-serif";
      ctx.fillStyle = "#d24b72";
      ctx.textBaseline = "bottom";
      ctx.fillText(custom.passLabel || "", lineX + 4, chartArea.top - 2);
      ctx.restore();
    },
    afterDatasetsDraw(chart) {
      const { ctx, scales: { x, y } } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      ctx.font = "11px sans-serif";
      ctx.textBaseline = "middle";
      meta.data.forEach((bar, i) => {
        const value = chart.data.datasets[0].data[i];
        const left = (value === null || value === undefined ? x.getPixelForValue(0) : bar.x) + 6;
        const text = custom.barLabels[i] || "";
        const width = ctx.measureText(text).width;
        const top = y.getPixelForValue(i);
        ctx.fillStyle = background;
        ctx.fillRect(left - 2, top - 7, width + 4, 14);
        ctx.fillStyle = Chart.defaults.color;
        ctx.fillText(text, left, top);
      });
      ctx.restore();
    } };
}
// 1.2 的「表格 | 图示」：记住用户的选择，报告实时更新后保持不变。
let dimensionView = "table";
function applyDimensionView(root = document) {
  for (const tab of root.querySelectorAll("[data-view-tab]")) tab.setAttribute("aria-selected", String(tab.dataset.viewTab === dimensionView));
  for (const panel of root.querySelectorAll("[data-view-panel]")) panel.hidden = panel.dataset.viewPanel !== dimensionView;
}
document.addEventListener("click", event => {
  const tab = event.target.closest("[data-view-tab]");
  if (!tab) return;
  dimensionView = tab.dataset.viewTab;
  applyDimensionView();
  for (const chart of charts.values()) chart.instance.resize();
});
function renderCharts() {
  const theme = getComputedStyle(document.documentElement);
  Chart.defaults.color = theme.getPropertyValue("--text-secondary").trim();
  Chart.defaults.borderColor = theme.getPropertyValue("--border").trim();
  const cardBackground = theme.getPropertyValue("--card-bg").trim();
  for (const [id, chart] of charts) {
    if (chart.canvas.isConnected) continue;
    chart.instance.destroy();
    charts.delete(id);
  }
  for (const canvas of document.querySelectorAll("canvas[data-chart]")) {
    const signature = canvas.dataset.chart + Chart.defaults.color + Chart.defaults.borderColor + cardBackground;
    const previous = charts.get(canvas.id);
    if (previous && previous.canvas === canvas && previous.signature === signature) continue;
    previous?.instance.destroy();
    const config = JSON.parse(canvas.dataset.chart);
    // Keep tick labels readable when a data point sits on the radial axis.
    if (config.type === "radar") config.options.scales.r.ticks.textStrokeColor = cardBackground;
    const custom = config.custom || {};
    delete config.custom;
    if (custom.tooltips) config.options.plugins.tooltip = { filter: item => item.datasetIndex === 0, callbacks: { label: item => custom.tooltips[item.dataIndex] } };
    if (custom.barLabels) config.plugins = [barLabelPlugin(custom, cardBackground || "#fff")];
    if (embedded) config.options = { ...config.options, animation: false };
    charts.set(canvas.id, {canvas, signature, instance: new Chart(canvas, config)});
  }
}
document.addEventListener("click", event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  event.preventDefault();
  const target = document.getElementById(link.getAttribute("href").slice(1));
  if (!target) return;
  for (let node = target; node; node = node.parentElement) {
    if (node.tagName === "DETAILS") node.open = true;
  }
  closeFloatingToc();
  target.tabIndex = -1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"start"});
  const tocLink = tocLinks.find(entry => entry.hash === link.hash);
  clickedTocPosition = tocLink ? { scrollY: window.scrollY } : undefined;
  if (tocLink) setActiveTocLink(tocLink);
  else scheduleTocPosition();
});
document.addEventListener("click", event => {
  const caseEntry = event.target.closest("[data-eval-case]");
  if (caseEntry) {
    event.preventDefault();
    if (window.parent !== window) window.parent.postMessage({type:"evaluation-case-open", index: Number(caseEntry.dataset.evalCase)},"*");
    return;
  }
  const entry = event.target.closest("[data-eval-session]");
  if (!entry) return;
  // 入口位于用例卡 summary 内，必须阻止默认行为，否则回看会顺带折叠该用例。
  event.preventDefault();
  if (window.parent !== window) window.parent.postMessage({type:"evaluation-session-open", sessionId: entry.dataset.evalSession},"*");
});
let issueFilter = "all";
function applyIssueFilter(root) {
  const buttons = Array.from(root.querySelectorAll("[data-issue-filter]"));
  if (!buttons.some(button => button.dataset.issueFilter === issueFilter)) issueFilter = "all";
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset.issueFilter === issueFilter));
  }
  for (const card of root.querySelectorAll("[data-issue-group]")) {
    card.hidden = issueFilter !== "all" && card.dataset.issueGroup !== issueFilter;
  }
}
document.addEventListener("click", event => {
  const button = event.target.closest("[data-issue-filter]");
  if (!button) return;
  issueFilter = button.dataset.issueFilter;
  applyIssueFilter(document);
  invalidateTocPosition();
});
function reportReadingAnchor(main) {
  const viewBottom = reportViewportBottom ?? window.innerHeight;
  const line = Math.min(reportViewportTop + 32, viewBottom - 1);
  const bounds = main.getBoundingClientRect();
  const hit = document.elementFromPoint(bounds.left + bounds.width / 2, line)?.closest("[id]");
  if (hit && main.contains(hit)) return hit;
  const sections = main.querySelectorAll("section[id], h3[id], details.case-card[id], [id^='turn-']");
  return Array.from(sections).find(section => {
    const bounds = section.getBoundingClientRect();
    return bounds.top >= line && bounds.top < viewBottom && bounds.height > 0;
  });
}

function sessionButton(root, sessionId) {
  return Array.from(root.querySelectorAll("[data-eval-session]"))
    .find(button => button.dataset.evalSession === sessionId);
}
// Reuse stable report sections by ID and unkeyed siblings by their order.
function patchReportChildren(current, incoming) {
  const keyed = new Map();
  const unkeyed = [];
  for (const child of current.children) {
    if (child.id) keyed.set(child.id, child);
    else unkeyed.push(child);
  }
  let index = 0;
  const children = Array.from(incoming.children, next => {
    const previous = next.id ? keyed.get(next.id) : unkeyed[index++];
    if (previous?.tagName !== next.tagName) return next;
    if (previous.isEqualNode(next)) return previous;
    if (next.matches("canvas[data-chart]") && previous.dataset.chart === next.dataset.chart) return previous;
    if (!next.matches("#details, #overview, .grid-2, .grid-2 > .card, .chart-container, .chart-container-centered")) return next;
    for (const name of previous.getAttributeNames()) {
      if (!next.hasAttribute(name)) previous.removeAttribute(name);
    }
    for (const attribute of next.attributes) {
      if (previous.getAttribute(attribute.name) !== attribute.value) previous.setAttribute(attribute.name, attribute.value);
    }
    patchReportChildren(previous, next);
    return previous;
  });
  const retained = new Set(children);
  for (const child of Array.from(current.children)) {
    if (!retained.has(child)) child.remove();
  }
  let position = current.firstElementChild;
  for (const child of children) {
    if (child === position) position = position.nextElementSibling;
    else current.insertBefore(child, position);
  }
}

if (embedded) {
  const focusSession = document.body.dataset.reportFocusSession;
  if (focusSession) {
    const button = sessionButton(document, focusSession);
    if (button) {
      const card = button.closest("details.case-card");
      if (card) card.open = true;
      const bounds = button.getBoundingClientRect();
      // Scroll the report only. scrollIntoView can also move the containing workspace.
      window.scrollTo({top:window.scrollY + bounds.top + (bounds.height - window.innerHeight) / 2,behavior:"instant"});
    }
  }
  window.addEventListener("message", event => {
    if (event.source !== window.parent) return;
    const type = event.data?.type;
    if (type === "evaluation-focus-session") {
      if (focusSession) sessionButton(document, focusSession)?.focus({preventScroll:true});
      return;
    }
    if (type === "evaluation-viewport") {
      const { top, bottom } = event.data;
      if (!Number.isFinite(top) || !Number.isFinite(bottom) || top < 0 || bottom <= top) return;
      if (reportViewportTop !== top || reportViewportBottom !== bottom) {
        reportViewportTop = top;
        reportViewportBottom = bottom;
        clickedTocPosition = undefined;
        scheduleTocPosition();
      }
      const anchor = Math.max(top + 24, Math.min(top + (bottom - top) * 0.5, bottom - 32));
      document.documentElement.style.setProperty("--report-toc-top", anchor + "px");
      document.documentElement.style.setProperty("--report-toc-height", Math.max(0, anchor - top - 32) + "px");
      return;
    }
    if (type === "evaluation-elapsed") {
      const value = document.querySelector("[data-elapsed-since]");
      if (value && Number(value.dataset.elapsedSince) === event.data.startedAt && typeof event.data.text === "string")
        value.textContent = event.data.text;
      return;
    }
    if (type === "evaluation-focus-case" || type === "evaluation-focus-turn") {
      const { index, turn } = event.data;
      if (!Number.isSafeInteger(index) || index < 0) return;
      const card = document.getElementById("case-" + index);
      if (!card?.matches("details.case-card")) return;
      clickedTocPosition = undefined;
      scheduleTocPosition();
      if (type === "evaluation-focus-turn") {
        if (!Number.isSafeInteger(turn) || turn < 0) return;
        const target = document.getElementById("turn-" + index + "-" + turn);
        if (!target) return;
        card.open = true;
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"start"});
        return;
      }
      card.open = true;
      card.querySelector("summary")?.focus({preventScroll:true});
      card.scrollIntoView({block:"start"});
      return;
    }
    if (type !== "evaluation-preview") return;
    const next = new DOMParser().parseFromString(event.data.body,"text/html");
    const main = reportMain;
    const replacement = next.querySelector("main");
    if (!main || !replacement) return;
    const currentScroll = window.scrollY;
    const open = new Map(Array.from(main.querySelectorAll("details")).map(el => [el.id || el.querySelector("summary")?.textContent,el.open]));
    for (const el of replacement.querySelectorAll("details")) {
      const key = el.id || el.querySelector("summary")?.textContent;
      if (open.has(key)) el.open = open.get(key);
    }
    const active = document.activeElement;
    const focusedFilter = active?.dataset.issueFilter;
    const focusedSession = active?.dataset.evalSession;
    const focusedBounds = focusedSession ? active.getBoundingClientRect() : undefined;
    const visibleFocus = focusedBounds && focusedBounds.bottom > reportViewportTop &&
      focusedBounds.top < (reportViewportBottom ?? window.innerHeight);
    const anchor = visibleFocus ? active : reportReadingAnchor(main);
    const anchorTop = anchor?.getBoundingClientRect().top;
    const previousElapsed = main.querySelector("[data-elapsed-since]");
    const nextElapsed = replacement.querySelector("[data-elapsed-since]");
    if (previousElapsed?.dataset.elapsedSince === nextElapsed?.dataset.elapsedSince && nextElapsed)
      nextElapsed.textContent = previousElapsed.textContent;
    applyIssueFilter(replacement);
    applyDimensionView(replacement);
    patchReportChildren(main, replacement);
    if (focusedFilter) {
      main.querySelector('[data-issue-filter="' + issueFilter + '"]')?.focus({preventScroll:true});
    }
    renderCharts();
    const restoredSession = focusedSession ? sessionButton(main, focusedSession) : undefined;
    restoredSession?.focus({preventScroll:true});
    const restoredAnchor = visibleFocus ? restoredSession : anchor?.id ? document.getElementById(anchor.id) : undefined;
    const scrollTop = restoredAnchor && anchorTop !== undefined && restoredAnchor.getClientRects().length
      ? window.scrollY + restoredAnchor.getBoundingClientRect().top - anchorTop
      : currentScroll;
    window.scrollTo({top:scrollTop,behavior:"instant"});
    clickedTocPosition = undefined;
    invalidateTocPosition();
    window.parent.postMessage({type:"evaluation-preview-applied", updateId: event.data.updateId},"*");
  });
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", renderCharts);
applyDimensionView();
renderCharts();
scheduleTocPosition();`

export const runtimeIntegrity = "sha256-HHtqYHOG9vbGtBsJINB8JkM1UWhvmE+T/Ajop0VpQ+c="
