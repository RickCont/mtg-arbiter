// Meno animazioni possibili nella UI di phase.rs, sempre: come su un telefono con "Rimuovi animazioni" nelle impostazioni
// di accessibilità. phase.rs lo rispetta ovunque, nel JavaScript (matchMedia) e nel CSS (@media): qui si fa credere a
// entrambi che il dispositivo lo chieda. Sul Galaxy S23 una partita ferma passa da circa un core di CPU e un quarto
// della GPU a quasi niente: si fermano lo sfondo 3D e le luci che pulsano (ARCHITECTURE_NOTES.md, sezione 6.7).

/** Due condizioni sempre vera e sempre falsa, valide in qualunque punto di una media query. */
const ALWAYS = "(min-width: 0px)";
const NEVER = "((max-width: 0px) and (min-width: 1px))";

/** La media query come la vedrebbe un dispositivo che chiede meno animazioni. */
export function reducedMotionQuery(query: string): string {
  return query
    .replace(/\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/gi, NEVER)
    .replace(/\(\s*prefers-reduced-motion\s*(?::\s*reduce\s*)?\)/gi, ALWAYS);
}

function rewriteRules(rules: CSSRuleList): void {
  for (const rule of rules) {
    if (rule instanceof CSSMediaRule) {
      const query = reducedMotionQuery(rule.media.mediaText);
      if (query !== rule.media.mediaText) rule.media.mediaText = query;
    }
    if (rule instanceof CSSGroupingRule) rewriteRules(rule.cssRules);
  }
}

function rewriteSheet(sheet: CSSStyleSheet | null): void {
  try {
    if (sheet) rewriteRules(sheet.cssRules);
  } catch {
    // un foglio di un altro sito non si legge: phase.rs non ne usa
  }
}

/** Da chiamare prima che la UI di phase.rs disegni qualcosa. Vale anche per i fogli di stile caricati dopo. */
export function reduceMotion(window: Window): void {
  const matchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query) => matchMedia(reducedMotionQuery(query));

  const { document } = window;
  const watch = (node: Node) => {
    if (node instanceof HTMLStyleElement) rewriteSheet(node.sheet);
    if (node instanceof HTMLLinkElement && node.rel === "stylesheet") {
      rewriteSheet(node.sheet);
      node.addEventListener("load", () => rewriteSheet(node.sheet));
    }
  };
  document.querySelectorAll("style, link").forEach(watch);
  new MutationObserver((changes) => {
    for (const { addedNodes } of changes) addedNodes.forEach(watch);
  }).observe(document.documentElement, { childList: true, subtree: true });
}
