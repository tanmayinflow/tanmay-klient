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
.tm-soc-view { display:flex; flex-direction:column; gap:10px; margin:8px 0 20px; font-family:var(--tm-font-body); color:var(--content-ink); font-size:15px; line-height:1.6; }
.tm-soc-view p { margin:0; }
.tm-soc-view ul,.tm-soc-view ol { margin:0; padding-left:1.2em; }
.tm-soc-view li { margin:0 0 4px; }
.tm-soc-h { display:block; font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.16em; font-size:12px; font-weight:400; margin:0 0 7px; color:var(--content-label); }
.tm-soc-gap { margin-top:14px; }
.tm-soc-muted { color:var(--content-muted); font-size:12px; }
.tm-soc-empty { color:var(--content-faint); font-style:italic; font-size:12px; padding:2px 4px 8px; }
.tm-soc-card { background:var(--content-card); border:1px solid var(--content-line); border-radius:10px; box-shadow:var(--content-shadow); }
.tm-soc-card > summary { list-style:none; cursor:pointer; padding:11px 13px; display:flex; gap:10px; align-items:flex-start; min-height:44px; box-sizing:border-box; }
.tm-soc-card > summary::-webkit-details-marker { display:none; }
.tm-soc-numero { font-family:var(--tm-font-display); font-size:25px; line-height:1.1; min-width:1.5ch; color:var(--content-accent); font-variant-numeric:tabular-nums; }
.tm-soc-prio { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:4px; }
.tm-soc-prio-l { font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.16em; font-size:11px; color:var(--content-label); margin-right:2px; }
.tm-soc-pbtn { min-width:44px; height:40px; padding:0 10px; border:1px solid var(--content-line); border-radius:20px; background:transparent; color:var(--content-muted); font-family:var(--tm-font-body); font-size:14px; line-height:1; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
.tm-soc-pbtn[aria-pressed=true] { background:var(--content-tint); border-color:var(--content-accent); color:var(--content-accent); }
.tm-soc-script { display:flex; flex-direction:column; gap:4px; }
.tm-soc-telebox { display:flex; flex-direction:column; gap:6px; padding:10px 0; border-top:1px solid var(--content-line); }
.tm-soc-telebox:first-of-type { border-top:0; padding-top:0; }
.tm-soc-telebox .tm-soc-tele { margin:0 !important; }
.tm-soc-table { list-style:none; padding:0 !important; display:flex; flex-direction:column; }
.tm-soc-table > li { padding:10px 0; border-top:1px solid var(--content-line); margin:0; }
.tm-soc-table > li:first-child { border-top:0; padding-top:0; }
.tm-soc-table strong { font-weight:500; color:var(--content-heading); }
.tm-soc-table dl { margin:4px 0 0; display:flex; flex-direction:column; gap:3px; }
.tm-soc-table dl > div { display:grid; grid-template-columns:7.4em 1fr; gap:10px; }
.tm-soc-table dt { font-family:var(--tm-font-tag); text-transform:uppercase; letter-spacing:.08em; font-size:11px; line-height:1.9; color:var(--content-faint); }
.tm-soc-table dd { margin:0; min-width:0; overflow-wrap:anywhere; }
.tm-soc-body strong { font-weight:500; color:var(--content-heading); }
.tm-soc-card > summary:focus-visible { outline:2px solid var(--content-accent); outline-offset:3px; }
.tm-soc-sum { flex:1; min-width:0; display:flex; flex-direction:column; gap:4px; }
.tm-soc-title { font-size:15px; font-weight:500; line-height:1.4; color:var(--content-heading); overflow-wrap:anywhere; }
.tm-soc-hook { color:var(--content-muted); font-size:13px; line-height:1.5; }
.tm-soc-meta { color:var(--content-muted); font-size:12px; }
.tm-soc-tags { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
.tm-soc-tags:empty { display:none; }
.tm-soc-chev { color:var(--content-faint); font-size:16px; line-height:1.4; transition:transform .2s ease; }
.tm-soc-card[open] .tm-soc-chev { transform:rotate(90deg); }
.tm-soc-body { padding:14px 13px 13px; border-top:1px solid var(--content-line); display:flex; flex-direction:column; gap:18px; }
.tm-soc-tele { white-space:pre-wrap; margin:0 0 9px !important; -webkit-user-select:text; user-select:text; }
.tm-soc-shots { list-style:none; padding:0 !important; display:flex; flex-direction:column; }
.tm-soc-shots li { display:flex; gap:10px; padding:7px 0; border-top:1px solid var(--content-line); margin:0; }
.tm-soc-shots li:first-child { border-top:0; padding-top:0; }
.tm-soc-shots li > div { display:flex; flex-direction:column; gap:2px; min-width:0; }
.tm-soc-shot-n { font-family:var(--tm-font-tag); font-size:12px; line-height:24px; color:var(--content-faint); min-width:1.6ch; font-variant-numeric:tabular-nums; }
.tm-soc-say { color:var(--content-muted); font-style:italic; }
.tm-soc-actions { border-top:1px solid var(--content-line); padding-top:12px; display:flex; flex-direction:column; gap:10px; }
.tm-soc-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.tm-soc-form { display:flex; flex-direction:column; gap:10px; }
.tm-soc-btn { min-height:40px; padding:6px 12px; border:1px solid var(--content-line); border-radius:8px; background:transparent; color:var(--content-muted); font-family:var(--tm-font-body); font-size:13px; cursor:pointer; }
.tm-soc-btn[data-kind=yes] { background:var(--content-tint); border-color:var(--content-tint-line); color:var(--content-accent); }
.tm-soc-btn[data-kind=quiet] { border-color:transparent; color:var(--content-faint); padding-left:4px; padding-right:4px; }
.tm-soc-btn[aria-pressed=true] { background:var(--content-tint); border-color:var(--content-accent); color:var(--content-accent); }
.tm-soc-note { display:flex; flex-direction:column; }
.tm-soc-field { box-sizing:border-box; width:100%; min-height:36px; border:0; border-bottom:1px solid var(--content-line); border-radius:0; padding:4px 2px 7px; background:transparent; color:var(--content-ink); font-family:var(--tm-font-body); font-size:15px; line-height:1.6; outline:none; resize:none; }
.tm-soc-manage { padding-top:2px; }
.tm-soc-num { width:5.5em; min-height:36px; margin-left:8px; border:0; border-bottom:1px solid var(--content-line); padding:4px 2px 7px; background:transparent; color:var(--content-ink); font-family:var(--tm-font-body); font-size:15px; outline:none; }
@media(prefers-reduced-motion:reduce) { .tm-soc-chev{transition:none} }
`;
