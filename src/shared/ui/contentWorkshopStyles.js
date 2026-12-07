// The room remains paper and ink. Motion marks a deliberate change of work.
export const CONTENT_WORKSHOP_CSS = `
.tm-content-workshop { min-width:0; }
.tm-content-workshop .tm-page-title[data-art-room="socsite"] { min-height:146px !important; padding-bottom:0 !important; }
.tm-content-workshop .tm-page-title[data-art-room="socsite"] h1 { max-width:calc(100% - 128px); line-height:.96 !important; gap:8px !important; align-items:flex-start !important; }
.tm-content-workshop .tm-page-title[data-art-room="socsite"] .tm-page-title-text { max-width:4em; text-wrap:balance; }
.tm-content-workshop .tm-page-title[data-art-room="socsite"]::before { inset:18px 0 auto auto !important; width:158px !important; height:138px !important; opacity:.5 !important; }
.tm-content-edit-text { box-sizing:border-box; width:100%; min-width:0; min-height:44px; border:0; border-bottom:1px solid var(--content-line); border-radius:0; padding:8px 2px; color:var(--content-ink); background:transparent; font-family:var(--tm-font-body); font-size:16px; line-height:1.5; resize:vertical; }
.tm-content-edit-action { display:inline-flex; align-items:center; justify-content:center; gap:8px; flex-shrink:0; min-width:44px; min-height:44px; padding:8px 4px; border:0; background:transparent; color:var(--content-accent); font-family:var(--tm-font-body); font-size:13px; cursor:pointer; }
.tm-content-edit-action:disabled { opacity:.45; cursor:default; }
.tm-content-workshop textarea:focus-visible { outline:2px solid var(--content-accent); outline-offset:3px; }
.tm-content-tabs { display:flex; flex-wrap:wrap; gap:4px 14px; margin:12px 0 22px; }
.tm-content-tabs button { min-height:44px; padding:8px 0; background:transparent; border:0; border-bottom:1px solid transparent; color:var(--content-muted); font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.12em; font-size:13px; cursor:pointer; }
.tm-content-tabs button[aria-pressed=true] { border-color:var(--content-accent); color:var(--content-accent); }
.tm-content-path { display:grid; grid-template-columns:repeat(6,minmax(max-content,1fr)); gap:0; margin:4px 0 22px; padding:4px 0; overflow-x:auto; overscroll-behavior-x:contain; scrollbar-width:thin; scrollbar-color:var(--content-line) transparent; }
.tm-content-path button { background:transparent; border:0; padding:10px 2px; min-width:44px; min-height:76px; position:relative; color:var(--content-muted); cursor:pointer; display:flex; align-items:center; flex-direction:column; gap:8px; }
.tm-content-path button::after { content:''; position:absolute; width:calc(100% - 30px); height:1px; top:22px; left:calc(50% + 15px); background:var(--content-line); }
.tm-content-path button:last-child::after { display:none; }
.tm-content-path button[aria-pressed=true] { color:var(--content-accent); }
.tm-content-path button[aria-pressed=true] svg { transform:scale(1.12); }
.tm-content-path svg { transition:transform .3s cubic-bezier(.16,1,.3,1); }
.tm-content-path .phase-name { font-family:var(--tm-font-tag); font-size:12px; line-height:1.25; white-space:nowrap; overflow-wrap:normal; }
.tm-content-path .phase-count { font-family:var(--tm-font-body); font-size:11px; font-variant-numeric:tabular-nums; }
.tm-content-intro { position:relative; min-height:126px; padding-right:128px; display:flex; flex-direction:column; justify-content:center; margin:8px 0 18px; }
.tm-content-intro h2 { font-family:var(--tm-font-display); font-weight:400; font-size:29px; line-height:1.15; margin:0 0 7px; }
.tm-content-intro p,.tm-content-intro > div { margin:0; font-size:13px; line-height:1.65; }
.tm-content-art { position:absolute; width:120px; height:126px; right:0; top:0; background:var(--content-ink); opacity:.56; mask:var(--content-art) center/contain no-repeat; -webkit-mask:var(--content-art) center/contain no-repeat; pointer-events:none; }
.tm-content-panel { animation:tmcontentreveal .32s cubic-bezier(.16,1,.3,1); min-width:0; }
.tm-content-note-heading { margin:26px 0 8px; font-family:var(--tm-font-display); font-size:25px; font-weight:400; }
.tm-content-workshop button:focus-visible,.tm-content-workshop input:focus-visible { outline:2px solid var(--content-accent); outline-offset:3px; }
.tm-content-workshop input::placeholder { color:var(--content-muted); opacity:1; }
.tm-content-workshop .tm-content-card { display:block; width:100%; text-align:left; font:inherit; box-sizing:border-box; }
.tm-content-workshop .tm-content-card:focus-visible { outline:2px solid var(--content-accent); outline-offset:3px; }
@keyframes tmcontentreveal { from { opacity:.8; clip-path:inset(0 0 8% 0); } to { opacity:1; clip-path:inset(0); } }
@media(max-width:380px) { .tm-content-intro{padding-right:104px}.tm-content-art{width:96px}.tm-content-intro h2{font-size:26px}.tm-content-path button{gap:7px} }
@media(max-width:360px) { .tm-content-workshop .tm-page-title[data-art-room="socsite"] h1{max-width:calc(100% - 96px)}.tm-content-workshop .tm-page-title[data-art-room="socsite"]::before{width:120px !important;height:122px !important;right:-4px !important} }
@media(prefers-reduced-motion:reduce) { .tm-content-panel{animation:none}.tm-content-path svg{transition:none} }
.tm-soc-tabs { display:flex; gap:6px; overflow-x:auto; scrollbar-width:none; margin:10px -4px 20px; padding:4px; }
.tm-soc-tabs::-webkit-scrollbar { display:none; }
.tm-soc-tabs button { flex:none; min-height:44px; padding:8px 15px; border:1px solid var(--content-line); border-radius:999px; background:var(--content-card); color:var(--content-ink); font-family:var(--tm-font-body); font-size:14px; white-space:nowrap; cursor:pointer; }
.tm-soc-tabs button[aria-pressed=true] { background:var(--content-accent); border-color:var(--content-accent); color:var(--content-bg); }
.tm-soc-tabs b { margin-left:6px; font-variant-numeric:tabular-nums; font-weight:700; color:var(--content-accent); }
.tm-soc-tabs button[aria-pressed=true] b { color:inherit; }
.tm-soc-view { display:flex; flex-direction:column; gap:16px; font-family:var(--tm-font-body); color:var(--content-ink); font-size:15px; line-height:1.55; }
.tm-soc-view p { margin:0; max-width:65ch; }
.tm-soc-view ul,.tm-soc-view ol { margin:0; padding-left:1.25em; }
.tm-soc-view li { margin:0 0 6px; max-width:65ch; }
.tm-soc-h2 { font-family:var(--tm-font-display); font-weight:400; font-size:27px; line-height:1.15; margin:0; text-wrap:balance; }
.tm-soc-h { font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.12em; font-size:12px; font-weight:600; margin:0 0 7px; color:var(--content-muted); }
.tm-soc-muted { color:var(--content-muted); font-size:13px; }
.tm-soc-next { border-left:3px solid var(--content-accent); padding:11px 14px; background:var(--content-card); border-radius:0 8px 8px 0; }
.tm-soc-next button,.tm-soc-link { background:transparent; border:0; padding:0; color:var(--content-accent); font:inherit; text-align:left; text-decoration:underline; text-underline-offset:3px; cursor:pointer; min-height:28px; }
.tm-soc-tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(138px,1fr)); gap:10px; }
.tm-soc-tile { display:block; text-align:left; background:var(--content-card); border:1px solid var(--content-line); border-radius:8px; padding:12px 14px; color:var(--content-ink); font-family:var(--tm-font-body); cursor:pointer; min-height:44px; }
.tm-soc-tile b { display:block; font-family:var(--tm-font-display); font-weight:400; font-size:30px; line-height:1.1; font-variant-numeric:tabular-nums; }
.tm-soc-tile span { font-size:13px; color:var(--content-muted); }
.tm-soc-box { background:var(--content-card); border:1px solid var(--content-line); border-radius:8px; padding:14px; }
.tm-soc-path { display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-size:14px; }
.tm-soc-path button { background:transparent; border:1px solid var(--content-line); border-radius:999px; padding:5px 11px; min-height:32px; color:var(--content-ink); font:inherit; cursor:pointer; }
.tm-soc-path i { color:var(--content-accent); font-style:normal; }
.tm-soc-list { display:flex; flex-direction:column; gap:10px; }
.tm-soc-empty { color:var(--content-muted); border:1px dashed var(--content-line); border-radius:8px; padding:14px; }
.tm-soc-card { background:var(--content-card); border:1px solid var(--content-line); border-left:4px solid var(--content-line); border-radius:8px; }
.tm-soc-card[data-tone=yes] { border-left-color:var(--content-yes); }
.tm-soc-card[data-tone=edit] { border-left-color:var(--content-accent); }
.tm-soc-card[data-tone=no] { border-left-color:var(--content-no); }
.tm-soc-card > summary { list-style:none; cursor:pointer; padding:13px 14px; display:flex; gap:12px; align-items:flex-start; min-height:44px; }
.tm-soc-card > summary::-webkit-details-marker { display:none; }
.tm-soc-card > summary:focus-visible { outline:2px solid var(--content-accent); outline-offset:3px; }
.tm-soc-sum { flex:1; min-width:0; display:flex; flex-direction:column; gap:3px; }
.tm-soc-title { font-family:var(--tm-font-display); font-size:21px; line-height:1.2; overflow-wrap:anywhere; }
.tm-soc-hook { color:var(--content-muted); font-size:14px; }
.tm-soc-tags { display:flex; flex-wrap:wrap; align-items:center; gap:5px; margin-top:5px; }
.tm-soc-pill { font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.06em; font-size:11px; border:1px solid var(--content-line); border-radius:999px; padding:1px 9px; white-space:nowrap; color:var(--content-muted); }
.tm-soc-pill[data-kind=yes] { border-color:var(--content-yes); color:var(--content-yes); }
.tm-soc-pill[data-kind=edit] { border-color:var(--content-accent); color:var(--content-accent); }
.tm-soc-pill[data-kind=no] { border-color:var(--content-no); color:var(--content-no); }
.tm-soc-chev { color:var(--content-muted); font-size:18px; line-height:1.4; transition:transform .2s ease; }
.tm-soc-card[open] .tm-soc-chev { transform:rotate(90deg); }
.tm-soc-body { padding:13px 14px 14px; border-top:1px solid var(--content-line); display:flex; flex-direction:column; gap:15px; }
.tm-soc-tele { white-space:pre-wrap; font-family:var(--tm-font-display); font-size:19px; line-height:1.5; border:1px solid var(--content-line); border-radius:8px; padding:12px 14px; margin:0 0 10px !important; background:var(--content-bg); -webkit-user-select:text; user-select:text; }
.tm-soc-pre { white-space:pre-wrap; margin:0 0 10px !important; -webkit-user-select:text; user-select:text; }
.tm-soc-shots { list-style:none; padding:0 !important; display:flex; flex-direction:column; }
.tm-soc-shots li { display:flex; gap:12px; padding:10px 0; border-top:1px solid var(--content-line); max-width:none; margin:0; }
.tm-soc-shots li:first-child { border-top:0; padding-top:2px; }
.tm-soc-shots li > div { display:flex; flex-direction:column; gap:3px; min-width:0; }
.tm-soc-shot-n { font-family:var(--tm-font-display); font-size:22px; line-height:1.1; color:var(--content-accent); min-width:1.5ch; font-variant-numeric:tabular-nums; }
.tm-soc-say { font-family:var(--tm-font-display); font-size:17px; line-height:1.4; }
.tm-soc-check { border-left:3px solid var(--content-accent); padding-left:12px; }
.tm-soc-actions { border-top:1px solid var(--content-line); padding-top:13px; display:flex; flex-direction:column; gap:11px; }
.tm-soc-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.tm-soc-form { display:flex; flex-direction:column; gap:10px; }
.tm-soc-btn { min-height:44px; padding:8px 15px; border:1px solid var(--content-line); border-radius:8px; background:var(--content-card); color:var(--content-ink); font-family:var(--tm-font-body); font-size:14px; font-weight:500; cursor:pointer; }
.tm-soc-btn[data-kind=yes] { border-color:var(--content-yes); color:var(--content-yes); }
.tm-soc-btn[data-kind=no] { color:var(--content-no); }
.tm-soc-btn[data-kind=quiet] { color:var(--content-muted); font-weight:400; }
.tm-soc-btn[aria-pressed=true] { background:var(--content-accent); border-color:var(--content-accent); color:var(--content-bg); }
.tm-soc-btn[data-kind=no][aria-pressed=true] { background:var(--content-no); border-color:var(--content-no); color:var(--content-bg); }
.tm-soc-note { display:flex; flex-direction:column; gap:2px; }
.tm-soc-manage { border-top:1px dashed var(--content-line); padding-top:10px; }
.tm-soc-num { width:6.5em; min-height:44px; margin-left:8px; border:1px solid var(--content-line); border-radius:8px; padding:8px 10px; background:var(--content-bg); color:var(--content-ink); font:inherit; font-size:16px; }
@media(prefers-reduced-motion:reduce) { .tm-soc-chev{transition:none} }
`;
