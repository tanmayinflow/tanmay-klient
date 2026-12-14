// Both shells use this sheet at the end of their theme. A page has a single
// entrance. The final transform must be none so that fixed UI stays in place.
export const motionCss = `
:where(button, a[href], summary, [role="button"], [role="tab"]) { touch-action: manipulation; }
.tm-nosel, .tm-nosel * { user-select: none !important; -webkit-user-select: none !important; cursor: grabbing !important; }
.tm-nosel .tm-drop { outline: 2px solid var(--tm-accent, currentColor); outline-offset: -2px; }
.tm-drawer-grip { touch-action: none; }
.tm-drawer[data-tm-gripped]:not(.tm-out) { animation: none !important; }
@keyframes tmfade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@keyframes tmSlideL { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
@keyframes tmSlideR { from { opacity: 0; transform: translateX(-16px); } to { opacity: 1; transform: none; } }
@keyframes tmDrawerIn { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
@keyframes tmSheetIn { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes tmMotionFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes tmDimOut { to { opacity: 0; } }
@keyframes tmDrawerOut { to { opacity: 0; transform: translateX(22px); } }
@keyframes tmSheetOut { to { opacity: 0; transform: translateY(calc(var(--tm-drag-y, 0px) + 30px)); } }
@media (prefers-reduced-motion: no-preference) {
  .tm-page { --room-duration: .2s; animation: tmfade var(--room-duration) cubic-bezier(.23,.62,.22,.99) backwards; }
  .tm-page:is([data-room="kompas"],[data-room="trenink"]) { --room-duration: .22s; }
  .tm-page.tm-slide-left { animation-name: tmSlideL; }
  .tm-page.tm-slide-right { animation-name: tmSlideR; }
  .tm-view { animation: tmMotionFade .16s ease-out backwards; }
  .tm-drawer { animation: tmDrawerIn .24s cubic-bezier(.23,.62,.22,.99) backwards; }
  .tm-cs { animation: tmSheetIn .24s cubic-bezier(.23,.62,.22,.99) backwards; }
  .tm-dim.tm-out { animation: tmDimOut .18s ease forwards !important; }
  .tm-drawer.tm-out { animation: tmDrawerOut .18s ease-in forwards !important; }
  .tm-cs.tm-out { animation: tmSheetOut .18s ease-in forwards !important; }
  @media (max-width: 820px) {
    .tm-drawer:not(.tm-out) { animation-name: tmSheetIn; }
    .tm-drawer.tm-out { animation: tmSheetOut .18s ease-in forwards !important; }
  }
  html[data-tm-motion="calm"] :is(.tm-page,.tm-view,.tm-drawer,.tm-cs,.tm-dim,.tm-zen,.tm-pop,.tm-confirm):not(.tm-out):not([data-tm-gripped]) {
    animation: tmMotionFade .12s ease-out backwards !important;
  }
  html[data-tm-motion="calm"] :where(.tm-ink,.tmink.on,.tm-turn,.tm-check.on,.tm-veil-img,.tm-selbar,.tm-rich figure,.tm-confirm-veil,.tm-veil,.tm-menu-dim,[style*="tmSheetIn"]):not(.tm-out) { animation: tmMotionFade .12s ease-out backwards !important; }
  html[data-tm-motion="calm"] :is(.tm-drawer,.tm-cs,.tm-dim).tm-out {
    animation: tmDimOut .12s ease-out forwards !important;
  }
}
html[data-tm-motion="calm"], html[data-tm-motion="calm"] * {
  scroll-behavior: auto !important;
}
html[data-tm-motion="calm"] :is(.tm-recording-dot,.tm-pulz,.tm-warm,[style*="infinite"]) { animation: none !important; }
html[data-tm-motion="calm"] .tm-veil { transition: opacity .12s ease-out; }
html:is([data-tm-motion="calm"],[data-tm-motion="off"]) :is(.tm-lift,.tm-grow,.tm-day-pill,.tm-cta,.tm-tab,.tm-motionrow,.tm-nav-item,.tm-cellpop,.tm-wb-dot,.tm-chip,.tm-logo):is(:hover,:active),
html:is([data-tm-motion="calm"],[data-tm-motion="off"]) :is(.tm-wave,.tm-wavex) :is(.tm-grow,.tm-day-pill):not(:hover) {
  transform: none !important;
}
html[data-tm-motion="off"], html[data-tm-motion="off"] *, html[data-tm-motion="off"] *::before, html[data-tm-motion="off"] *::after,
html[data-tm-motion="off"] :is(.tm-page,.tm-drawer,.tm-cs,.tm-dim,.tm-zen,.tm-confirm,.tm-out) {
  animation: none !important; transition: none !important; scroll-behavior: auto !important;
}
@media (prefers-reduced-motion: reduce) {
  html:root :is(.tm-lift,.tm-grow,.tm-day-pill,.tm-cta,.tm-tab,.tm-motionrow,.tm-nav-item,.tm-cellpop,.tm-wb-dot,.tm-chip,.tm-logo):is(:hover,:active), html:root :is(.tm-wave,.tm-wavex) :is(.tm-grow,.tm-day-pill):not(:hover) { transform: none !important; }
  html:root, html:root *, html:root *::before, html:root *::after,
  html:root :is(.tm-page,.tm-drawer,.tm-cs,.tm-dim,.tm-zen,.tm-confirm,.tm-out) {
    animation: none !important; transition: none !important; scroll-behavior: auto !important;
  }
}
`;
