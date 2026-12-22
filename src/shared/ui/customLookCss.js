import { contourCss } from "./lookContours.js";

// Per-look overrides are opt-in. The original presets keep their own layout,
// materials and navigation until the user actually makes a custom version.
export function customLookCss() {
  const root = 'html[data-tm-look][data-tm-head]';
  const page = `${root} .tm-page[data-room]`;
  const title = `${page} .tm-page-title[data-art-room]`;
  const intro = '.tm-page:is([data-room="memento"],[data-room="mandala"]) > .tm-view > .tm-tap-c + div';
  const header = `${page} :is(.tm-page-title[data-art-room], ${intro})`;
  const dock = `${root} body .tm-tabbar`;
  return `
@media screen {
  ${contourCss()}
  ${root} {
    --look-inset-top: 44px;
    --look-line-height: var(--look-ridge-height);
    --look-line-content: "";
    --look-fill-content: none;
    --look-head-content: "";
    --look-head-key: var(--look-head-ink);
    --look-edge-shadow: color-mix(in srgb, var(--look-text) 18%, transparent);
    --look-line-mask: var(--look-contour-ink) center / 100% 100% no-repeat;
    --look-cap-mask:
      linear-gradient(#000,#000) top / 100% calc(100% - var(--look-line-height) + 1px) no-repeat,
      var(--look-contour-cap) bottom / 100% var(--look-line-height) no-repeat;
  }
  ${root}[data-tm-head="paper"] {
    --look-head-content: none;
    --look-head-key: var(--look-accent);
  }
  ${root}[data-tm-line="none"] {
    --look-line-content: none;
    --look-cap-mask: none;
  }
  ${root}[data-tm-line="terrain"]:is([data-tm-fill="tone"],[data-tm-fill="glass"]) {
    --look-fill-content: "";
  }

  /* One slot carries the contour, its optional fill and the top field.
     The title's ::before remains reserved for each room's engraving. */
  ${header} {
    position: relative;
    isolation: isolate;
    --land-line-height: var(--look-line-height);
    margin-bottom: calc(var(--look-line-height) + 8px) !important;
    --tm-nav-text: var(--look-head-ink);
    --tm-earth-nav-ink: var(--look-head-key);
    --land-art-ink: var(--look-head-ink);
    --tm-mobile-header-chip: color-mix(in srgb, var(--look-head-ink) 7%, transparent);
    --tm-mobile-header-chip-line: color-mix(in srgb, var(--look-head-ink) 25%, transparent);
    --tm-mobile-header-chip-active: color-mix(in srgb, var(--look-head-ink) 19%, transparent);
  }
  ${header} > div:first-child::before,
  ${header} > div:first-child::after,
  ${header}::after {
    position: absolute;
    inset-inline: calc(-1 * var(--land-bleed));
    pointer-events: none;
    z-index: -2;
  }
  ${header} > div:first-child::before {
    content: var(--look-head-content);
    top: calc(-1 * var(--look-inset-top) - var(--room-back-height, 0px));
    bottom: calc(-4px - var(--look-line-height));
    background: var(--look-head);
    -webkit-mask: var(--look-cap-mask, none);
    mask: var(--look-cap-mask, none);
  }
  ${header} > div:first-child::after, ${header}::after {
    top: calc(100% + 4px);
    height: var(--look-line-height);
  }
  ${header} > div:first-child::after {
    content: var(--look-fill-content);
    background: var(--look-glass, none) center / 100% 100% no-repeat;
    opacity: var(--look-glass-opacity, 1);
    filter: none;
  }
  ${header}::after {
    content: var(--look-line-content);
    z-index: -1;
    background: var(--look-line);
    -webkit-mask: var(--look-line-mask, none);
    mask: var(--look-line-mask, none);
  }
  ${title} + .tm-prose::after, ${page} .tm-compass-divider { display: none; }

  ${title} :is(h1, h1 input, h1 button, .tm-page-icon > span, .tm-room-caption) {
    color: var(--look-head-ink) !important;
  }
  ${title} > div:first-child > :is(div,button):first-child,
  ${title} > div:first-child > :is(div,button):first-child :is(div,input) {
    color: var(--look-head-key) !important;
  }
  ${title} :is(button,input):focus-visible {
    outline-color: var(--look-head-ink) !important;
  }
  ${title}:is([data-art-room="cile"],[data-art-room="oblasti"]) {
    --land-art: url("/media/icons/compass-illustration-v1.png");
    min-height: 104px;
  }
  ${title}:is([data-art-room="cile"],[data-art-room="oblasti"])::before {
    inset: 0 8px auto auto;
    width: 128px;
    height: 100px;
  }
  ${title}[data-art-room="hospodareni"] {
    --land-art: url("/media/icons/finance-illustration-v1.png");
    min-height: 104px;
  }
  ${title}[data-art-room="hospodareni"]::before { content: ""; }
  ${page} .tg-header > button.tg-moon {
    --tm-room-art-ink: var(--look-head-ink);
    --tm-card: var(--look-head);
    --tg-accent: var(--look-head-key);
  }

  /* On wide screens and in the client, the older caption sat below the
     divider. Use the existing caption in the header without copying text. */
  ${title}:has(+ .tm-room-caption-below) > .tm-room-caption {
    display: block !important;
    max-width: calc(100% - 220px);
    font: italic 400 calc(17px * var(--tm-read, 1))/1.45 var(--tm-font-display);
    margin: 4px 0 2px;
  }
  ${title}:has(> .tm-room-caption) + .tm-room-caption-below { display: none; }

  /* These short introductions and the two Compass subpages include a back
     button above the title. Keep it on the same surface as its heading. */
  ${page} > button.tm-nav-item:has(+ .tm-page-title),
  ${page}:is([data-room="memento"],[data-room="mandala"]) > .tm-view > button.tm-tap-c:first-child {
    position: relative;
    z-index: 1;
    display: flex !important;
    align-items: center;
    height: 40px;
    padding: 0 0 6px !important;
    color: var(--look-head-ink) !important;
  }
  ${page} .tm-nav-item + .tm-page-title, ${root} ${intro} { --room-back-height: 40px; }
  ${root} ${intro} {
    margin-top: 0 !important;
    padding: 6px 0 12px;
  }
  ${root} ${intro} > div, ${root} ${intro} [data-guide="memento.view"] > div,
  ${root} ${intro} .tm-spell-controls :is(button,span) { color: var(--look-head-ink) !important; }
  ${root} ${intro} > div:first-child { color: var(--look-head-key) !important; }
  ${root} ${intro} > [data-guide="memento.view"] + .tm-spell-controls + div { display: none; }

  /* The top toolbar always reads against the page, including dark paper.
     The bottom navigation has its own independent surface and ink. */
  ${root} body .tm-topbar {
    background-color: color-mix(in srgb, var(--look-paper) 86%, transparent) !important;
    border-bottom-color: color-mix(in srgb, var(--look-text) 9%, transparent) !important;
  }
  ${root} body .tm-topbar :is(button,span,div,[role="button"]) { color: var(--look-text) !important; }
  ${root} body .tm-topbar button { border-color: color-mix(in srgb, var(--look-text) 18%, transparent) !important; }
  ${dock} {
    --land-nav-bg: var(--look-dock);
    --tm-nav-text: var(--look-dock-ink);
    --tm-earth-nav-ink: var(--look-dock-accent);
    filter: drop-shadow(0 -1px 2px var(--look-edge-shadow));
  }
  ${root}[data-tm-dock="paper"] body .tm-tabbar { --land-nav-material: var(--land-field); }
  ${root}[data-tm-dock="custom"] body .tm-tabbar { --land-nav-material: none; }
  /* Only the silhouette projects above the bar. Never mask the buttons,
     their focus rings, touch targets or bottom safe area. */
  ${root}[data-tm-dock-edge] body .tm-tabbar::before {
    inset: auto 0 calc(100% - 1px);
    height: var(--look-dock-rise);
    background-color: var(--look-dock);
    background-image: var(--land-nav-material);
    -webkit-mask: var(--look-dock-cap) center / 100% 100% no-repeat;
    mask: var(--look-dock-cap) center / 100% 100% no-repeat;
    transform: scaleY(-1);
  }
  ${root}[data-tm-dock-edge="straight"] body .tm-tabbar::before,
  ${root}[data-tm-dock-edge="match"][data-tm-line="none"] body .tm-tabbar::before { content: none; }
  ${dock} button { color: var(--look-dock-ink) !important; }
  ${dock} > button { border-left-color: color-mix(in srgb, var(--look-dock-ink) 18%, transparent) !important; }
  ${dock} button[aria-current="page"],
  ${dock} button[aria-current="page"] > span:first-child { color: var(--look-dock-accent) !important; }
  ${dock} button:focus-visible { outline-color: var(--look-dock-ink) !important; }
}

@media screen and (max-width: 820px) {
  ${root} {
    --look-inset-top: calc(16px + env(safe-area-inset-top, 0px));
    --tm-status-follows-header: 1;
  }
  ${root}[data-tm-top="header"] .tm-status-tint {
    display: block;
    position: fixed;
    inset: 0 0 auto;
    height: 12px;
    z-index: 2;
    pointer-events: none;
    -webkit-background-clip: text;
    background-clip: text;
  }
  ${root}[data-tm-top="header"] body:has(.tm-ground),
  ${root}[data-tm-top="header"] .tm-status-tint { background-color: var(--look-head) !important; }
  ${root} ${intro} { --land-bleed: calc((100vw - 100%) / 2); }
  ${title}:has(+ .tm-room-caption-below) > .tm-room-caption { max-width: 100%; }
  /* The client does not run the caption fitter. Reserve the line below
     its artwork and keep the drawing away from a narrow title. */
  ${title}[data-room-caption="intro"]::before {
    top: 0;
    max-height: var(--room-art-height, 76px);
  }
  ${title}::before { max-width: var(--room-figure-width, 28vw); }
}
@media screen and (min-width: 821px) {
  ${title}::before { max-height: 100%; }
  /* The reading columns in these two rooms are narrower than the canvas.
     Use its real width so collapsing the sidebar never leaves a paper strip. */
  @supports (width: 1cqw) {
    ${page}:is([data-room="mandala"],[data-room="memento"]) { container-type: inline-size; }
    ${root} ${intro} { --land-bleed: calc(50cqw - 50% + 24px); }
  }
}
`;
}
