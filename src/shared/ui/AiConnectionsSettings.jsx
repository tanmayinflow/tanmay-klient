import React, { useEffect, useId, useRef, useState } from "react";
import "./aiConnectionsSettings.css";

const ROOM_EN = {
  denik: "Journal", zapisnik: "Notebook", prameny: "Sources", praxe: "Practice",
  cile: "Goals", krajiny: "Landscapes", cviky: "Exercises", socialni_site: "Content",
  hooky: "Hooks", pilire: "Content pillars", vydaje: "Expenses", ucty: "Bills", dluhy: "Debts",
  prani: "Wishlist", klienti: "Client profiles", klient_poznamky: "Client notes",
  klient_komunikace: "Client communications", sezeni: "Sessions",
};
const STATES = {
  pending: ["Čeká na otevření aplikace", "Waiting for the app to open"],
  applied: ["Provedeno", "Applied"], partial: ["Provedeno zčásti", "Partly applied"],
  noop: ["Už platilo", "Already up to date"], skipped: ["Zachována tvoje úprava", "Your edit was kept"],
  invalid: ["Neprovedeno", "Could not apply"], cancelled: ["Zrušeno", "Cancelled"],
};

async function admin(fetcher, path = "", body, signal) {
  const response = await fetcher("/api/ai/admin" + path, {
    cache: "no-store", credentials: "same-origin", mode: "same-origin", redirect: "error", signal,
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error("Request failed");
  const result = await response.json();
  if (result?.ok !== true) throw new Error("Request refused");
  return result;
}

function Fold({ title, children, initial = false, hint }) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  return <section className="tm-ai-fold">
    <button className="tm-ai-summary" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <span>{title}</span>{hint && <small>{hint}</small>}<span className="tm-ai-arrow" aria-hidden="true" />
    </button>
    <div id={id} hidden={!open} className="tm-ai-fold-body">{children}</div>
  </section>;
}

function SetupGuide({ provider, L }) {
  if (provider === "mistral") return <details className="tm-ai-guide">
    <summary>{L("Postup pro Mistral Vibe", "Mistral Vibe setup guide")}</summary>
    <ol>
      <li><a href="https://chat.mistral.ai/" target="_blank" rel="noopener noreferrer">{L("Otevři Mistral Vibe", "Open Mistral Vibe")}</a>{L(" v další kartě. V části Connectors vyber + Add Connector → Custom MCP Connector.", " in another tab. Under Connectors, select + Add Connector → Custom MCP Connector.")}</li>
      <li>{L("Jako Connector name zadej TanmayPractice bez mezery. V této aplikaci klepni na Kopírovat adresu, vlož ji v Mistralu do Server URL a vyber Connect.", "Enter TanmayPractice without a space for Connector name. Select Copy address in this app, paste it into Server URL in Mistral, then select Connect.")}</li>
      <li>{L("Vrať se sem, vyber místnost a klepni na Vytvořit klíč. Klepni na Kopírovat klíč a vlož ho do pole pro HTTP Bearer Token v Mistralu. Do pole pro token patří samotný klíč.", "Come back here, select a room and choose Create key. Select Copy key and paste it into Mistral’s HTTP Bearer Token field. Enter the key alone in the token field.")}</li>
    </ol>
  </details>;
  if (provider === "chatgpt") return <details className="tm-ai-guide">
    <summary>{L("Postup pro ChatGPT", "ChatGPT setup guide")}</summary>
    <ol>
      <li>{L("Klepni zde na Kopírovat adresu. Pak na počítači otevři ", "Select Copy address here, then open ")}<a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">{L("Pluginy v ChatGPT", "ChatGPT Plugins")}</a>{L(" a vyber + → Přidat vlastní server MCP.", " on your computer and choose + → Add custom MCP server.")}</li>
      <li>{L("Do pole Název napiš Tanmay Practice. V části Připojení vyber Adresa URL serveru a vlož zkopírovanou adresu. Ikonu a popis můžeš přeskočit.", "Enter Tanmay Practice for Name. Under Connection, select Server URL and paste the address you copied. The icon and description are optional.")}</li>
      <li>{L("V poli Ověřování ponech OAuth. Pokud tě Pokročilá nastavení OAuth vyzvou k výběru způsobu registrace, vyber dokument s metadaty klienta (CIMD).", "Under Authentication, select OAuth. If Advanced OAuth settings asks you to choose a registration method, select Client ID Metadata Document (CIMD).")}</li>
      <li>{L("Přečti si upozornění, zaškrtni Rozumím a chci pokračovat a vyber Vytvořit jako plugin. Vytvořený plugin nainstaluj.", "Read the notice, check I understand and want to continue, then select Create as a plugin. Install the plugin you just created.")}</li>
      <li>{L("Až tě ChatGPT vyzve k připojení, otevře se Tanmay Practice. Přihlas se ke svému účtu. Pro první zkoušku vyber u jedné místnosti, třeba u Zápisníku, možnost Pouze čtení. Klepni na Povolit vybraný přístup a vrať se do chatu.", "When ChatGPT prompts you to connect, sign in to Tanmay Practice. For a first test, choose read-only access for one room, such as Notebook. Approve the selected access, then return to the chat.")}</li>
    </ol>
  </details>;
  const claude = provider === "claude";
  return <details className="tm-ai-guide">
    <summary>{claude ? L("Postup pro Claude", "Claude setup guide") : L("Postup pro jiného asistenta", "Setup guide for another assistant")}</summary>
    <ol>
      <li>{claude
        ? <><a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">{L("Otevři konektory v Claudovi", "Open connectors in Claude")}</a>{L(" v další kartě. Vyber + Add → Add custom connector. Pokud se tě zeptá na typ, vyber Web.", " in another tab. Select + Add → Add custom connector. If asked for a type, choose Web.")}</>
        : L("V nastavení svého asistenta najdi konektory nebo nástroje MCP. Vyber přidání vzdáleného serveru přes HTTP. Asistent musí umět předávat vlastní přístupový klíč.", "Open the connectors or MCP tools in your assistant’s settings and add a remote HTTP server. The assistant must support sending your own access key.")}</li>
      <li>{L("V této aplikaci klepni na Kopírovat adresu. Vlož ji u asistenta do pole Server URL. Jako název můžeš napsat Tanmay Practice.", "In this app, select Copy address. Paste it into Server URL in your assistant. You can name it Tanmay Practice.")}</li>
      <li>{L("Vrať se sem, vyber první místnost a klepni na Vytvořit klíč. Pak použij Kopírovat klíč. Tuto stránku nech otevřenou, dokud nastavení nedokončíš.", "Come back here, select your first room and choose Create key. Then select Copy key. Keep this page open until you finish setup.")}</li>
      {claude ? <li>{L("V Claudovi po Continue vyber API key, pokud ji nabízí. Do pole pro klíč vlož zkopírovanou hodnotu. V nabídce Send as zvol Authorization: Bearer. Claude doplní slovo Bearer sám.",
        "After Continue, choose API key if Claude offers it. Paste the copied value in the key field. Under Send as, select Authorization: Bearer. Claude adds the word Bearer for you.")}</li> : null}
      <li>{claude
        ? L("Pokud místo toho vidíš Request headers, zvol No sign in a otevři Request headers, případně Advanced. Název hlavičky je Authorization. Do hodnoty napiš Bearer, jednu mezeru a vlož klíč. Nakonec klepni na Add a případně Connect.",
          "If your form instead offers Request headers, choose No sign in and open Request headers, under Advanced if needed. Set the header name to Authorization. In the value, type Bearer, add one space, then paste the key. Select Add, then Connect if shown.")
        : L("Pokud má asistent pole Bearer token, vlož do něj samotný klíč. Pokud chce název a hodnotu HTTP hlavičky, jako název napiš Authorization. Do hodnoty napiš Bearer, jednu mezeru a vlož klíč. Ulož připojení.",
          "If your assistant has a Bearer token field, paste the key alone. If it asks for an HTTP header name and value, use Authorization as the name. For the value, type Bearer, add one space, then paste the key. Save the connection.")}</li>
    </ol>
  </details>;
}

function ConnectionSetup({ data, L, roomName, busy, change, fresh, setFresh, copy }) {
  const [provider, setProvider] = useState("claude");
  const [name, setName] = useState("Claude");
  const [choice, setChoice] = useState(null);
  const [showKey, setShowKey] = useState(false);
  const enabled = data.roomDefs.filter(r => data.rooms[r.name]);
  const firstRoom = choice === null && enabled.some(r => r.name === "zapisnik") ? "zapisnik"
    : enabled.some(r => r.name === choice) ? choice : "";
  const selectProvider = (event) => {
    const next = event.target.value;
    setProvider(next);
    if (!name || ["Claude", "Mistral Vibe"].includes(name)) setName(({ claude: "Claude", mistral: "Mistral Vibe" })[next] || "");
  };
  const create = (event) => {
    event.preventDefault();
    if (busy || fresh || !name.trim()) return;
    const perms = Object.fromEntries(data.roomDefs.map(r => [r.name, r.name === firstRoom ? "read" : "none"]));
    change("/connections", { name: name.trim(), perms }, L("Klíč je připravený ke zkopírování.", "Your key is ready to copy."), result => {
      setShowKey(false);
      setFresh(result.connection);
    });
  };
  return <>
    <p>{L("Vyber asistenta, kterého chceš propojit se svým účtem.", "Choose the assistant you want to connect to your account.")}</p>
    <label className="tm-ai-field">{L("Asistent", "Assistant")}
      <select value={provider} onChange={selectProvider} disabled={busy || !!fresh}>
        <option value="claude">Claude</option><option value="mistral">Mistral Vibe</option><option value="chatgpt">ChatGPT</option>
        <option value="other">{L("Jiný asistent", "Other assistant")}</option>
      </select>
    </label>
    {provider === "chatgpt" && <p>{L("Do ChatGPT zkopíruješ adresu serveru. Přístup ke svým místnostem pak schválíš přímo v Tanmay Practice.", "Copy the server address into ChatGPT, then approve access to your rooms in Tanmay Practice.")}</p>}
    <div className="tm-ai-field"><span>{L("Adresa serveru (MCP)", "Server address (MCP)")}</span>
      <div className="tm-ai-address"><code>{data.endpoint}</code>
        <button type="button" onClick={() => copy(data.endpoint, L("Adresa zkopírována.", "Address copied."))}>{L("Kopírovat adresu", "Copy address")}</button>
      </div>
    </div>
    <SetupGuide key={provider} provider={provider} L={L} />
    {provider !== "chatgpt" && (fresh ? <div className="tm-ai-key-panel">
        <strong>{L("Klíč pro ", "Key for ")}{fresh.name}</strong>
        <p>{L("Vlož ho přímo do nastavení asistenta. Po zavření stránky už klíč znovu nezobrazíš.", "Paste it directly into the assistant’s settings. Once you close this page, the key cannot be shown again.")}</p>
        <label className="tm-ai-field">{L("Přístupový klíč", "Access key")}
          <input type={showKey ? "text" : "password"} value={fresh.token} readOnly autoComplete="off" spellCheck="false" onFocus={e => e.target.select()} />
        </label>
        <div className="tm-ai-actions">
          <button type="button" className="tm-ai-primary" onClick={() => copy(fresh.token, L("Klíč zkopírován.", "Key copied."))}>{L("Kopírovat klíč", "Copy key")}</button>
          <button type="button" aria-pressed={showKey} onClick={() => setShowKey(!showKey)}>{showKey ? L("Skrýt klíč", "Hide key") : L("Zobrazit klíč", "Show key")}</button>
          <button type="button" onClick={() => { setFresh(null); setShowKey(false); }}>{L("Klíč mám uložený", "I’ve saved the key")}</button>
        </div>
      </div> : <form onSubmit={create}>
        <label className="tm-ai-field">{L("Název připojení", "Connection name")}
          <input value={name} onChange={e => setName(e.target.value)} maxLength={60} required disabled={busy} placeholder={L("Např. Claude", "For example, Claude")} />
        </label>
        <label className="tm-ai-field">{L("Povolit čtení v místnosti", "Allow reading in room")}
          <select value={firstRoom} onChange={e => setChoice(e.target.value)} disabled={busy}>
            <option value="">{L("Zatím žádná", "None for now")}</option>
            {enabled.map(r => <option key={r.name} value={r.name}>{roomName(r)}</option>)}
          </select>
        </label>
        <p>{L("Další místnosti a právo zapisovat můžeš přidat v části Připojení a oprávnění.", "You can add more rooms and allow writing under Connections and permissions.")}</p>
        <button type="submit" className="tm-ai-primary" disabled={busy || !name.trim()}>{L("Vytvořit klíč", "Create key")}</button>
      </form>)}
    <details className="tm-ai-guide"><summary>{L("Jak ověřit spojení", "How to check the connection")}</summary>
      <p>{provider === "chatgpt"
        ? L("V novém chatu napiš @, vyber Tanmay Practice a pošli následující zprávu. Pokud se objeví tlačítko pro připojení, potvrď přístup ke svému účtu.", "In a new chat, type @, select Tanmay Practice, then send the message below. If a connect button appears, follow it to approve access to your account.")
        : L("Zapni konektor v chatu se svým asistentem a pošli mu tento pokyn.", "Enable the connector in a chat with your assistant and send this message.")}</p>
      <blockquote>{L("Použij Tanmay Practice a vypiš místnosti, které můžeš číst.", "Use Tanmay Practice and list the rooms you can read.")}</blockquote>
      <p>{provider === "chatgpt"
        ? L("V odpovědi porovnej seznam se svou volbou při připojení. Tady klepni na Obnovit stav. V části Připojení a oprávnění otevři ChatGPT. Uvidíš čas použití, můžeš povolit zápis nebo zvolit Odpojit asistenta.", "Compare the rooms in the reply with the access you approved. Select Refresh status here. Under Connections and permissions, open ChatGPT to see when it was used, allow writing, or choose Disconnect assistant.")
        : L("Po úspěšném volání uvidíš u připojení čas použití. Pokud se objeví chyba 401, ověř adresu a způsob vložení klíče. Ztracený klíč vyřešíš odpojením asistenta a vytvořením nového klíče.", "After a successful call, the connection shows when the key was used. If you see error 401, check the address and how the key was entered. If you lose the key, disconnect the assistant and create another key.")}</p>
    </details>
  </>;
}

function Connection({ connection, data, L, roomName, when, change, busy }) {
  const [confirm, setConfirm] = useState(false);
  const c = connection;
  return <Fold title={c.name} hint={c.revokedAt ? L("Odpojeno", "Disconnected") : undefined}>
    <p>{c.lastUsedAt ? L("Naposledy použito ", "Last used ") + when(c.lastUsedAt) : L("Toto připojení zatím žádný asistent nepoužil.", "No assistant has used this connection yet.")}</p>
    {!c.revokedAt && <>
      {data.roomDefs.filter(r => data.rooms[r.name]).map(r => <label key={r.name} className="tm-ai-perm">
        <span>{roomName(r)}</span>
        <select value={c.perms[r.name] || "none"} disabled={busy} onChange={e =>
          change("/connections/" + encodeURIComponent(c.id), { perms: { ...c.perms, [r.name]: e.target.value } }, L("Oprávnění uloženo.", "Permission saved."))}>
          <option value="none">{L("Bez přístupu", "No access")}</option>
          <option value="read">{L("Pouze čtení", "Read only")}</option>
          <option value="write">{L("Číst i psát", "Read and write")}</option>
        </select>
      </label>)}
      {confirm ? <div className="tm-ai-note">
        <p>{L("Odpojit připojení „", "Disconnect “")}{c.name}{L("“? Asistent ztratí přístup ke všem povoleným místnostem.", "”? The assistant will lose access to all rooms granted to this connection.")}</p>
        <div className="tm-ai-actions">
          <button type="button" disabled={busy} onClick={() => change("/connections/" + encodeURIComponent(c.id), { revoke: true }, L("Asistent odpojen.", "Assistant disconnected."))}>{L("Potvrdit odpojení", "Confirm disconnection")}</button>
          <button type="button" disabled={busy} onClick={() => setConfirm(false)}>{L("Zpět", "Back")}</button>
        </div>
      </div> : <button type="button" disabled={busy} onClick={() => setConfirm(true)}>{L("Odpojit asistenta", "Disconnect assistant")}</button>}
    </>}
  </Fold>;
}

export function AiConnectionsSettings({ t = {}, lang = "cs", fetcher = globalThis.fetch }) {
  const en = lang === "en";
  const L = (cs, english) => en ? english : cs;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [fresh, setFresh] = useState(null);
  const active = useRef(null);
  const pending = useRef(false);
  const roomName = r => en ? r.labelEn || ROOM_EN[r.name] || r.label : r.label;
  const when = value => new Date(value).toLocaleString(en ? "en-GB" : "cs-CZ", { dateStyle: "short", timeStyle: "short" });

  // Keep the issued key in this component only. Abort old session work on unmount.
  async function run(path, body, message, done) {
    if (pending.current) return;
    pending.current = true;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError(false); setNotice("");
    try {
      if (body !== undefined) {
        const result = await admin(fetcher, path, body, controller.signal);
        if (controller.signal.aborted) return;
        done?.(result);
        if (body.revoke) setFresh(key => key && path === "/connections/" + key.id ? null : key);
        setNotice(message);
        window.dispatchEvent(new Event("tm-ai-connections-changed"));
      }
      const current = await admin(fetcher, "", undefined, controller.signal);
      if (!controller.signal.aborted) setData(current);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) { pending.current = false; setBusy(false); }
    }
  }
  useEffect(() => {
    run();
    return () => { active.current?.abort(); pending.current = false; };
  }, []);

  const copy = async (value, message) => {
    try { await navigator.clipboard.writeText(value); setNotice(message); return; } catch { /* Older webviews may lack the Clipboard API. */ }
    const previous = document.activeElement;
    const field = document.createElement("textarea");
    field.value = value;
    field.readOnly = true;
    field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;";
    document.body.appendChild(field);
    try {
      field.select();
      if (!document.execCommand("copy")) throw new Error();
      setNotice(message);
    } catch { setNotice(L("Kopírování se nezdařilo. Označ hodnotu a zkopíruj ji ručně.", "Copy failed. Select the value and copy it manually.")); }
    finally { field.value = ""; field.remove(); previous?.focus?.({ preventScroll: true }); }
  };
  return <div data-testid="ai-settings" className="tm-ai-settings" style={{
    "--ai-line": t.borderSoft || t.border, "--ai-text": t.text, "--ai-muted": t.textSec,
    "--ai-accent": t.accent, "--ai-on-accent": t.onAccent, "--ai-surface": t.card || t.bg,
  }}>
    <div role="status" aria-live="polite" className="tm-ai-feedback">{notice || (!data && busy ? L("Načítám připojení…", "Loading connections…") : "")}</div>
    {error && <div role="alert" className="tm-ai-note">
      <p>{L("Stav připojení se nepodařilo ověřit. Zkontroluj internet a přihlášení. Obnov seznam, než požadavek zopakuješ.", "Could not verify the connection status. Check your internet connection and sign-in. Refresh the list before repeating the action.")}</p>
      <button type="button" disabled={busy} onClick={() => run()}>{L("Znovu načíst", "Reload")}</button>
    </div>}
    {data && <>
      <Fold title={L("Připojit asistenta", "Connect an assistant")} initial={!data.connections.some(c => !c.revokedAt)}>
        <ConnectionSetup data={data} L={L} roomName={roomName} busy={busy || error} change={run} fresh={fresh} setFresh={setFresh} copy={copy} />
      </Fold>
      <Fold title={L("Připojení a oprávnění", "Connections and permissions")} hint={String(data.connections.filter(c => !c.revokedAt).length)}>
        <p>{L("Vyber asistenta a nastav, co smí v jednotlivých místnostech dělat. Oprávnění se uloží hned po změně.", "Select an assistant to choose what it can do in each room. Your changes are saved immediately.")}</p>
        {!data.connections.length && <p>{L("Zatím nemáš žádné připojení.", "You have no connections yet.")}</p>}
        {data.connections.map(c => <Connection key={c.id} connection={c} data={data} L={L} roomName={roomName} when={when} change={run} busy={busy || error} />)}
      </Fold>
      <Fold title={L("Místnosti dostupné pro AI", "Rooms available to AI")}>
        <p>{L("Tady vybíráš místnosti pro všechna připojení. Když místnost vypneš, každý asistent k ní ztratí přístup. Práva jednoho asistenta upravíš v části Připojení a oprávnění.", "These switches apply to every connection. Turning a room off removes access for all assistants. Use Connections and permissions to change access for just one assistant.")}</p>
        {!data.roomDefs.length && <p>{L("Pro tento účet zatím není dostupná žádná místnost. Zkontroluj v nastavení místností, jestli máš zapnutý Deník nebo Zápisník.", "No rooms are currently available for this account. Check your room settings to see whether Journal or Notebook is enabled.")}</p>}
        {data.roomDefs.map(r => <label key={r.name} className="tm-ai-check"><input type="checkbox" checked={!!data.rooms[r.name]} disabled={busy || error}
          onChange={e => run("/rooms", { rooms: { [r.name]: e.target.checked } }, L("Nastavení místnosti uloženo.", "Room settings saved."))} />
          <span>{roomName(r)}</span></label>)}
      </Fold>
      <Fold title={L("Změny od AI", "Changes made by AI")}>
        <p>{L("Asistent zařadí zápis do fronty. Tvoje aplikace ho převezme, když je otevřená a připojená k internetu.", "An assistant’s edits enter a queue. Your app applies them when it is open and online.")}</p>
        {!data.changes.length && <p>{L("Asistenti zatím nic nezměnili.", "Your assistants have not made any changes yet.")}</p>}
        {data.changes.map(x => <article key={x.seq} className="tm-ai-change">
          <strong>{x.summary}</strong>
          <small>{x.connection} · {when(x.createdAt)} · #{x.seq}</small>
          <span>{STATES[x.status]?.[en ? 1 : 0] || x.status}</span>
          {x.undoneBy ? <small>{L("Vráceno změnou ", "Undone by change ")}#{x.undoneBy}</small>
            : ["pending", "applied", "partial"].includes(x.status) && x.tool !== "change_undo" &&
              <button type="button" disabled={busy || error} onClick={() => run("/undo", { seq: x.seq }, L("Požadavek na vrácení byl přijat.", "Undo request accepted."))}>{L("Vrátit změnu", "Undo change")}</button>}
        </article>)}
      </Fold>
      <button type="button" disabled={busy} onClick={() => run()}>{L("Obnovit stav", "Refresh status")}</button>
    </>}
  </div>;
}
