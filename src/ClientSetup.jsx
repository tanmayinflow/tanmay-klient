import React, { useLayoutEffect, useRef, useState } from 'react';
import { usePersonalProfile } from './shared/ui/personalProfile.jsx';
import { FONT_BODY, FONT_DISPLAY_CS, FONT_DISPLAY_EN, FONT_TAG } from './shared/ui/type.js';
import { TmIcon } from './shared/ui/icons.jsx';
import { APPEARANCE_PRESETS, appearancePreset } from './shared/ui/themeRegistry.js';
import { normalizeLook, withBodySettings } from './shared/ui/lookStorage.js';
import { lookVars } from './shared/ui/lookDesign.js';
import { LookPreview } from './shared/ui/lookPreview.jsx';
import { ROOM_ART } from './shared/ui/roomArt.js';
import { navigationLabel } from './shared/product/navigation.js';
import { coreRooms, personalRooms, setupPages, changePage } from './clientSetup.js';
import './clientSetup.css';

const swatches = APPEARANCE_PRESETS.map(theme => {
  const vars = lookVars(theme.id);
  return { ...theme, colors: { '--page': vars['--look-paper'], '--ink': vars['--look-text'], '--band': vars['--look-head'] } };
});
const hints = {
  praxe: ['Návyky a ohlédnutí za dnem', 'Habits and daily reflection'],
  trenink: ['Tvůj plán, cviky a výsledky', 'Your plan, exercises and results'],
  terminy: ['Rezervace a další setkání', 'Bookings and upcoming sessions'],
  kompas: ['Cíle a další kroky', 'Goals and next steps'],
};
const symbol = (id, size = 17) => <span aria-hidden="true"><TmIcon id={id} size={size}/></span>;

export function SetupSteps({ lang, onLanguage, onExit, onSkip, firstRun, rooms, appearance, home,
  modules, icons, saving, onSave, canSave, newProfile = false, sharing, preview = false }) {
  const cs = lang === 'cs';
  const L = (cz, en) => cs ? cz : en;
  const labels = [L('Jméno', 'Name'), L('Vzhled', 'Theme'), L('Stránky', 'Pages')];
  const titles = [L('Jak ti mám říkat?', 'What should I call you?'), L('Vyber si motiv', 'Pick a theme'),
    L('Co chceš mít po ruce?', 'What do you want to see?')];
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(null);
  const [preset, setPreset] = useState(firstRun && newProfile && !appearance.look && appearance.preset === 'landscape-day' ? 'notebook' : null);
  const [shareTraining, setShareTraining] = useState(true);
  const offerSharing = firstRun && newProfile;
  const [sample, setSample] = useState(['denik','trenink'].includes(home) ? home : 'praxe');
  const [changes, setChanges] = useState({});
  const [preferred, setPreferred] = useState(null);
  const [error, setError] = useState('');
  const title = useRef(null);
  const body = useRef(null);
  const profile = usePersonalProfile();
  const ready = preview || (profile.status === 'ready' && !!profile.accountKey);
  const name = draft?.value ?? (preview ? '' : profile.profile.name);
  const { visible, home: start } = setupPages(rooms, changes, preferred ?? home);
  const label = key => navigationLabel(key, lang);
  const active = normalizeLook(appearance.look || appearance.preset);
  const custom = !!appearance.look && preset === null;
  const look = preset ? withBodySettings(preset, active) : active;
  const theme = appearancePreset(look.preset);
  const themeName = custom ? L('Vlastní motiv', 'Custom theme') : L(theme.labelCs, theme.labelEn);
  const progress = L('Krok ', 'Step ') + (step + 1) + L(' ze 3', ' of 3');
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [step, error]);

  function editName(value) {
    setError('');
    setDraft({ value, owner: draft?.owner ?? profile.accountKey, revision: draft?.revision ?? profile.revision });
  }
  function toggle(key) {
    const next = changePage(rooms, changes, key, !visible.includes(key));
    setChanges(next);
    if (key === start) setPreferred(setupPages(rooms, next, start).home || null);
  }
  async function finish() {
    if (!start || saving) return;
    if (preview) { onExit(); return; }
    const value = name.trim();
    const changed = draft && value !== profile.profile.name;
    const stale = changed && (!ready || draft.owner !== profile.accountKey || draft.revision !== profile.revision);
    if (stale) { setError('profile'); setStep(0); return; }
    try {
      await onSave({
        changes, home: start, look: preset ? look : null,
        shareTraining: offerSharing ? shareTraining : undefined,
        saveName: changed ? () => profile.updateProfile({ name: value }, { revision: draft.revision }) : null,
      });
    } catch (e) {
      if (e.message === 'pages-changed') { setError('pages'); return; }
      setError(e.message === 'conflict' || e.message === 'account-changed' ? 'profile' : 'save');
      setStep(0);
    }
  }
  const advance = () => step < 2 ? setStep(step + 1) : finish();
  const pages = (heading, keys) => <div role="group" aria-label={heading} className="tcs-group">
    <h3>{heading}</h3>
    {keys.map(key => {
      const Icon = icons[key];
      const on = visible.includes(key);
      const info = modules.find(m => m.key === key);
      return <button type="button" className="tcs-page" key={key} aria-pressed={on} disabled={saving}
        onClick={() => toggle(key)}>
        <span aria-hidden="true"><Icon size={22}/></span>
        <span>{label(key)}<small>{info ? L(info.dcs, info.den) : L(...hints[key])}</small></span>
        <span className="tcs-mark" aria-hidden="true">{on && symbol('check', 15)}</span>
      </button>;
    })}
  </div>;
  return <div className="tcg-content tcs" style={{ '--tcg-title': cs ? FONT_DISPLAY_CS : FONT_DISPLAY_EN, '--tcg-tag': FONT_TAG, fontFamily: FONT_BODY }}>
    <div>
      <div className="tcg-bar">
        {step ? <button type="button" disabled={saving} onClick={() => setStep(step - 1)}>{symbol('back')}{L('Zpět','Back')}</button>
          : <span className="tcg-kicker">tanmay</span>}
        <span className="tcg-spacer"/>
        <button type="button" disabled={saving} lang={cs ? 'en' : 'cs'} onClick={onLanguage} aria-label={L('Switch to English','Přepnout do češtiny')}>{cs ? 'EN' : 'CZ'}</button>
        <button type="button" disabled={saving} onClick={onExit} aria-label={firstRun && !sharing && !preview
          ? L('Přeskočit a vstoupit bez sdílení','Skip and enter without sharing') : L('Zavřít bez uložení','Close without saving')}><span aria-hidden="true" className="tcg-close">×</span></button>
      </div>
      <ol className="tcs-steps" aria-label={progress}>{labels.map((text, i) =>
        <li key={i} aria-current={step === i ? 'step' : undefined} data-done={step > i}>
          <span>{step > i ? symbol('check', 14) : i + 1}</span>{text}
        </li>)}</ol>
    </div>
    <div className="tcg-body" ref={body}>
      <h2 tabIndex={-1} ref={title}>{titles[step]}</h2>
      {step === 0 && <>
        <p>{L('Vyber si jméno, vzhled a stránky. Všechno můžeš později změnit v Nastavení.',
          'Choose your name, theme and pages. You can change them later in Settings.')}</p>
        <div className="tcs-book" aria-hidden="true" style={lookVars(look)}>
          <div><small>{L('Moje praxe', 'My practice')}</small><strong dir="auto">{name.trim() || 'tanmay'}</strong></div>
          <span style={{ '--tree': "url('/media/icons/" + ROOM_ART.zapisnik + "')" }}/>
        </div>
        <label className="tcs-field">{L('Jméno nebo přezdívka · volitelné', 'Name or nickname · optional')}
          <input autoComplete="given-name" maxLength={80} enterKeyHint="next" value={name} disabled={!ready || saving}
            placeholder={L('Tvoje jméno','Your name')} aria-describedby="tcs-name-note"
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); advance(); } }}
            onChange={event => editName(event.target.value)} />
        </label>
        <p id="tcs-name-note" className="tcg-note">{L('Po uložení uvidí jméno i trenér v seznamu klientů.',
          'Your coach will see the saved name in their client list.')}</p>
        {(!ready || (error && error !== 'pages')) && <div className="tcs-error" role="alert">
          {error === 'profile' ? L('Profil se změnil. Načti aktuální jméno a zkontroluj ho.', 'Your profile changed. Reload your name and review it.')
            : error ? L('Změny se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.', 'Could not save your changes. Check your connection and try again.')
            : profile.status === 'error' ? L('Profil není dostupný. Můžeš pokračovat bez úpravy jména.', 'Profile unavailable. You can continue without editing your name.')
            : L('Načítám profil…', 'Loading profile…')}
          {(error || profile.status === 'error') && <button type="button" onClick={() => { setDraft(null); setError(''); profile.refresh(); }}>
            {L('Načíst uložené jméno', 'Reload saved name')}</button>}
        </div>}
      </>}
      {step === 1 && <>
        <LookPreview compact look={look} room={sample} onRoom={setSample} L={L}/>
        <div className="tcs-theme"><strong aria-live="polite">{themeName}</strong>
          {appearance.look && <button type="button" aria-pressed={custom} onClick={() => setPreset(null)}>{L('Můj motiv', 'My theme')}</button>}
        </div>
        <div className="tcs-swatches" role="group" aria-label={L('Motivy','Themes')}>
          {swatches.map(({id, labelCs, labelEn, colors}) => <button key={id} type="button" aria-label={L(labelCs,labelEn)}
            title={L(labelCs,labelEn)} aria-pressed={!custom && look.preset === id} style={colors}
            onClick={() => setPreset(!appearance.look && id === active.preset ? null : id)}>
            <span aria-hidden="true">{!custom && look.preset === id && symbol('check')}</span>
          </button>)}
        </div>
        <p className="tcg-note">{L('Klepnutím na barvu změníš náhled. Motiv se po uložení použije jen v tomto prohlížeči.',
          'Tap a colour to preview it. Your saved theme applies to this browser only.')}</p>
      </>}
      {step === 2 && <>
        {error === 'pages' && <p role="alert">{L('Nabídka se mezitím změnila. Zkontroluj úvodní stránku a výběr znovu potvrď.',
          'The menu changed. Review your starting page and confirm again.')}</p>}
        {offerSharing ? <div className="tcs-share">
          <label>
            <span>{L('Sdílet tréninky s trenérem', 'Share workouts with my coach')}</span>
            <input type="checkbox" checked={shareTraining} disabled={saving} aria-describedby="tcs-scope"
              onChange={event => setShareTraining(event.target.checked)}/>
            <span className="tcs-switch" aria-hidden="true">
              <span className="tcs-track"><span>{shareTraining && symbol('check', 14)}</span></span>
              {shareTraining ? L('Zapnuto','On') : L('Vypnuto','Off')}
            </span>
          </label>
          <p id="tcs-scope" className="tcg-note" aria-live="polite">{shareTraining
            ? L('Trenér uvidí rozvrh a výsledky dokončených zadání včetně úsilí a vzkazů. Návyky a cíle zůstanou soukromé.',
              'Your coach will see scheduled dates and completed assignments, including effort and messages. Habits and goals stay private.')
            : L('Výsledky zůstanou u tebe. Sdílení můžeš kdykoliv zapnout v Nastavení.',
              'Results stay private. You can turn sharing on later in Settings.')}</p>
        </div> : <p className="tcg-note">{sharing
          ? L('Tréninky sdílíš s trenérem. Sdílení můžeš změnit v Nastavení.', 'You share workouts with your coach. You can change this in Settings.')
          : L('Tréninky nesdílíš. Sdílení můžeš změnit v Nastavení.', 'Your workouts are private. You can change this in Settings.')}</p>}
        <label className="tcs-field">{L('Při spuštění otevřít','Open on launch')}
          <select disabled={saving || !start} value={start} onChange={event => setPreferred(event.target.value)}>
            {!start && <option value="">{L('Vyber stránku níže','Choose a page below')}</option>}
            {start && !visible.includes(start) && <option value={start}>{label(start)}</option>}
            {visible.map(key => <option key={key} value={key}>{label(key)}</option>)}
          </select>
        </label>
        {pages(L('Základní stránky', 'Main pages'), coreRooms)}
        {pages(L('Můžeš si přidat', 'Optional pages'), personalRooms)}
        <p className="tcg-note">{L('Další stránky ti může po domluvě přidat trenér. Skrytím stránky o její obsah nepřijdeš.',
          'Your coach can add other pages by arrangement. Hiding a page keeps its contents intact.')}</p>
      </>}
    </div>
    <div className="tcg-foot">
      {preview && <div className="tcs-recap">{L('Náhled prvního vstupu · nic se neuloží ani neodešle', 'Preview only · nothing will be saved or sent')}</div>}
      {step === 2 && <div className="tcs-recap" aria-live="polite">{start
        ? [themeName, L('Začínáš na stránce ', 'Start on ') + label(start), visible.length + '/7'].join(' · ')
        : L('Vyber alespoň jednu stránku.', 'Select at least one page.')}</div>}
      <button type="button" className="tcg-main" disabled={saving || (step === 2 && (!start || !canSave))} onClick={advance}>
        {saving ? L('Ukládám…','Saving…') : [L('Vybrat vzhled','Choose a theme'), L('Vybrat stránky','Choose pages'),
          preview ? L('Ukončit náhled', 'End preview') : offerSharing && shareTraining ? L('Uložit a sdílet tréninky','Save and share workouts') : L('Uložit nastavení','Save settings')][step]}
        {symbol(step === 2 ? 'check' : 'forward')}
      </button>
      {!preview && <button type="button" className="tcg-skip" disabled={saving} onClick={onSkip}>{L('Přeskočit nastavení','Skip setup')}</button>}
    </div>
  </div>;
}
