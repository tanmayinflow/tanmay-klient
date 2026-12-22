import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVrstva } from './shared/ui/overlay.jsx';
import { TmIcon } from './shared/ui/icons.jsx';
import { DavidExerciseImage } from './shared/ui/DavidExerciseImage.jsx';
import { GUIDE_MATERIAL_BORDER, GUIDE_MATERIAL_SHADOW } from './shared/ui/guideMaterial.js';
import { FONT_BODY, FONT_DISPLAY_CS, FONT_DISPLAY_EN, FONT_TAG } from './shared/ui/type.js';
import { changeSample, guideDestination, guidePlan, guideTopics, sampleTarget } from './clientGuide.js';
import { SetupSteps } from './ClientSetup.jsx';
import { coreRooms } from './clientSetup.js';
import { navigationLabel } from './shared/product/navigation.js';
import './clientGuide.css';

const squat = { base: '/media/david/v3/drep' };
const icon = (id, size = 21) => <span aria-hidden="true"><TmIcon id={id} size={size}/></span>;

// Local only. This component never receives a workout or a sharing setter.
export function GuideContent({ firstRun, replay = false, arrival, onReplay, lang, rooms, delivery, sharing, onExit, onLanguage, onDestination, onTour, onWalk }) {
  const cs = lang === 'cs';
  const L = (cz, en) => cs ? cz : en;
  const [trail, setTrail] = useState([firstRun || replay ? 'welcome' : 'topics']);
  const inIntro = trail[0] === 'welcome';
  const reviewing = inIntro && !firstRun;
  const [reps, setReps] = useState(sampleTarget);
  // A slow plan refresh must not replace the controls under the client's finger.
  const [touched, setTouched] = useState(false);
  const adjust = delta => { setTouched(true); setReps(n => changeSample(n, delta)); };
  const titleRef = useRef(null);
  const contentRef = useRef(null);
  const plan = guidePlan(delivery, rooms, lang);
  const topics = guideTopics(rooms, sharing, cs);
  const [filter, setFilter] = useState('all');
  const category = item => {
    const key = guideDestination(item.link, rooms)?.room;
    return ['trenink', 'terminy', 'praxe', 'kompas'].includes(key) ? key : 'other';
  };
  const groups = ['trenink', 'terminy', 'praxe', 'kompas', 'other'].filter(key => topics.some(item => category(item) === key));
  const chosen = groups.includes(filter) ? filter : 'all';
  const groupName = key => ({
    all: L('Vše', 'All'), trenink: L('Trénink', 'Training'), terminy: L('Termíny', 'Sessions'),
    praxe: L('Praxe', 'Practice'), kompas: L('Kompas', 'Compass'), other: L('Další', 'More'),
  })[key];
  const training = rooms.includes('trenink');
  const current = trail[trail.length - 1];
  const topic = topics.find(item => item.id === current);
  const destination = topic && guideDestination(topic.link, rooms);
  const walkable = onWalk && destination && destination.room !== 'nastaveni';
  const screen = topic || current === 'welcome' || current === 'topics' || (training && ['sample','result'].includes(current)) ? current : 'topics';
  const sample = screen === 'sample' || screen === 'result';
  const welcome = screen === 'welcome';
  const index = screen === 'topics';
  const forward = key => setTrail(path => [...path, key]);
  const back = () => setTrail(path => path.slice(0, -1));
  const open = key => () => onDestination(key);
  const trial = () => forward('sample');
  const landed = welcome && !!arrival;
  const help = () => row('help', 'guide', L('Ukázat konkrétní kroky', 'Show step-by-step guides'), () => forward('topics'));
  const hasSample = training && (sample || (welcome && !landed && (!plan || touched)));
  const button = (label, run, marker = 'forward') =>
    <button type="button" className="tcg-main" onClick={run}>{label}{icon(marker, 17)}</button>;
  const row = (key, glyph, label, run) => <button key={key} type="button" className="tcg-row" onClick={run}>
    {icon(glyph)}<span>{label}</span>{icon('forward', 15)}
  </button>;

  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    titleRef.current?.focus({ preventScroll: true });
  }, [screen]);

  const title = landed ? L('Vše je připravené', 'You’re all set') : welcome
    ? plan && !touched ? L('Tvůj plán je tady', 'Your plan is here')
      : training ? L('Zkus si zapsat sérii', 'Try logging a set') : L('Vítej ve své praxi', 'Welcome to your practice')
    : index ? L('S čím chceš pomoct?', 'What would you like to do?')
    : screen === 'sample' ? L('Kolik opakování?', 'How many reps?')
    : screen === 'result' ? L('Takhle vypadá zápis', 'Here’s your example')
    : topic?.title;
  const sampleEntry = hasSample && screen !== 'result';
  const sampleLink = () => row('sample', 'repetition', L('Vyzkoušet zápis série', 'Try logging a set'), trial);
  const showPlan = () => button(L('Otevřít Můj plán', 'Open My plan'), open('plan'));
  const checkSessions = () => forward('sessions');
  return <div className="tcg-content" style={{ '--tcg-title': cs ? FONT_DISPLAY_CS : FONT_DISPLAY_EN, '--tcg-tag': FONT_TAG, fontFamily: FONT_BODY }}>
    <div className="tcg-bar">
      {trail.length > 1
        ? <button type="button" onClick={back}>{icon('back', 16)}{L('Zpět', 'Back')}</button>
        : <span className="tcg-kicker">{reviewing ? L('Úvod do aplikace', 'Introduction') : firstRun ? 'tanmay' : L('Průvodce', 'Guide')}</span>}
      <span className="tcg-spacer"/>
      <button type="button" lang={cs ? 'en' : 'cs'} onClick={onLanguage} aria-label={L('Switch to English', 'Přepnout do češtiny')}>{cs ? 'EN' : 'CZ'}</button>
      <button type="button" onClick={onExit} aria-label={L('Zavřít průvodce', 'Close guide')}><span aria-hidden="true" className="tcg-close">×</span></button>
    </div>
    <div className="tcg-body" ref={contentRef}>
      {landed && <div className="tcg-status">{icon('check', 17)}{L('Nastavení uloženo', 'Settings saved')}</div>}
      {!landed && inIntro && (welcome || screen === 'result') && <div className="tcg-status">
        {icon('check', 17)}{L('Přihlášení', 'Signed in')}
        {hasSample && <>{icon('forward', 13)}{screen === 'result' && icon('check', 17)}{L('Zápis nanečisto', 'Try a set')}</>}
      </div>}
      {sample && (!inIntro || screen !== 'result') && <div className="tcg-status">{L('Ukázka bez uložení', 'Practice only · not saved')}</div>}
      {topic && <div className="tcg-symbol">{icon(topic.icon, 36)}</div>}
      <h2 tabIndex={-1} ref={titleRef}>{title}</h2>
      {landed && <>
        <p>{L('Při spuštění se ti otevře stránka ', 'Your app will open on ')}<strong>{navigationLabel(arrival.home, lang)}</strong>.</p>
        {help()}
        {plan && row('open-plan', 'training', L('Můj plán', 'My plan') + (plan.title ? ' · ' + plan.title : ''), open('plan'))}
        {training && sampleLink()}
        {row('share', 'share', sharing ? L('Tréninky sdílíš s trenérem', 'Workouts shared with coach') : L('Tréninky nesdílíš', 'Workouts are private'), open('sharing'))}
      </>}
      {welcome && !landed && plan && !touched && <>
        <div className="tcg-plan">{icon('training', 32)}<span>{plan.title || (plan.count > 1 ? L('Plány od trenéra', 'Plans from your coach') : L('Plán od trenéra', 'Plan from your coach'))}</span></div>
        <p>{L('Klepni na název tréninku a prohlédni si cviky. Záznam vznikne až po klepnutí na Začít.',
          'Tap a workout name to preview the exercises. A record is created only when you choose Start.')}</p>
        {sampleLink()}
      </>}
      {welcome && !landed && !training && <p>{L('Vyber si, čemu se chceš dnes věnovat. Průvodce najdeš i v Nastavení.', 'Choose what you want to focus on today. The guide is also in Settings.')}</p>}
      {sampleEntry && <>
        <p>{L('Představ si, že máš v plánu osm dřepů. Uprav počet podle toho, kolik se ti jich povedlo.',
          'Imagine your plan calls for eight squats. Adjust the number to match how many you did.')}</p>
        <div className="tcg-example">
          <div className="tcg-art" aria-hidden="true"><DavidExerciseImage art={squat} size={128} dark fallback={icon('training', 55)}/></div>
          <div><div className="tcg-exercise">{L('Dřep', 'Squat')}</div>
            <div className="tcg-target">{L('Cíl', 'Target')} · {sampleTarget} {L('opakování', 'reps')}</div>
            <div className="tcg-stepper" role="group" aria-label={L('Skutečný počet opakování', 'Actual reps')}>
              <button type="button" aria-label={L('O jedno méně', 'One fewer')} disabled={reps === 0} onClick={() => adjust(-1)}>−</button>
              <output aria-live="polite" aria-label={L('Opakování', 'Reps')}>{reps}</output>
              <button type="button" aria-label={L('O jedno víc', 'One more')} disabled={reps === 99} onClick={() => adjust(1)}>+</button>
            </div>
          </div>
        </div>
        <p className="tcg-note">{L('Zkus si jen zápis. Nic se neuloží ani neodešle trenérovi.',
          'Just try the controls. Nothing is saved or sent to your coach.')}</p>
      </>}
      {screen === 'result' && <>
        <div className="tcg-result">
          <div>{icon('check', 23)}{L('Dřep', 'Squat')}</div>
          <div><span>{L('Cíl', 'Target')}</span><strong>{sampleTarget}</strong></div>
          <div><span>{L('Zapsáno', 'Logged')}</span><strong>{reps}</strong></div>
        </div>
        <p>{L('Zadání zůstává vedle výsledku. Příště tak uvidíš, na co navázat.', 'The target stays next to your result so you can see where to pick up next time.')}</p>
        <p className="tcg-note">{L('Ukázka se do historie nepočítá.', 'This example stays out of your history.')}</p>
        {!plan && <p>{L('Až ti trenér pošle zadání, najdeš ho v Tréninku pod Můj plán. Zatím můžeš prozkoumat cviky v Knihovně.',
          'When your coach sends a plan, look under Training → My plan. In the meantime you can explore the exercise library.')}</p>}
        {row('retry', 'repetition', L('Upravit zkušební zápis', 'Edit example'), back)}
      </>}
      {index && <>
        {!inIntro && row('intro', 'guide', L('Spustit úvod znovu', 'Replay introduction'), onReplay)}
        {training && <div className="tcg-invite">{plan ? <>
          <span>{L('Plán od trenéra', 'From your coach')}</span>
          {plan.title && <strong>{plan.title}</strong>}
        </> : <span>{L('Jedna série nanečisto, bez ukládání.', 'Try one set without saving it.')}</span>}</div>}
        {training && plan && sampleLink()}
        <div className="tcg-filters" role="group" aria-label={L('Vybrat oblast','Filter guides')}>
          {['all', ...groups].map(key => <button key={key} type="button" aria-pressed={chosen === key}
            aria-label={groupName(key)} onClick={() => setFilter(key)}>{groupName(key)}
            <small aria-hidden="true">{key === 'all' ? topics.length : topics.filter(item => category(item) === key).length}</small>
          </button>)}
        </div>
        {groups.filter(key => chosen === 'all' || key === chosen).map(key => <section key={key} className="tcg-goals">
          <h3>{key === 'other' ? L('Soukromí a moje stránky', 'Privacy and my pages') : groupName(key)}</h3>
          {topics.filter(item => category(item) === key).map(item =>
            <button type="button" key={item.id} className="tcg-row" aria-label={item.title} onClick={() => forward(item.id)}>
              {icon(item.icon)}<span>{item.title}</span><small>{item.steps.length} {cs ? item.steps.length < 5 ? 'kroky' : 'kroků' : 'steps'}</small>{icon('forward', 15)}
            </button>)}
        </section>)}
        {row('tour', 'guide', L('Ukázat přímo v aplikaci', 'Show me around the app'), onTour)}
        <p className="tcg-note">{L('Průvodce najdeš v Nastavení → O aplikaci.', 'Find this guide in Settings → About.')}</p>
      </>}
      {topic && <>
        <ol className="tcg-path">{topic.steps.map((line, i) => <li key={i}>{line}</li>)}</ol>
        {topic.tip && <p className="tcg-tip">{topic.tip}</p>}
        {topic.id === 'preferences' && row('appearance', 'settings-room', L('Vzhled a jazyk', 'Appearance and language'), open('appearance'))}
        {topic.id === 'record' && sampleLink()}
        {topic.id === 'plan' && !plan && row('library', 'book', L('Prohlédnout Knihovnu', 'Explore the library'), open('library'))}
        {topic.id === 'message' && row('progress', 'target', L('Otevřít Můj pokrok', 'Open My progress'), open('progress'))}
      </>}
      {(welcome || screen === 'result') && <>
        {rooms.includes('terminy') && row('sessions', 'calendar', L('Chci si domluvit termín', 'I want to book a session'), checkSessions)}
        {!landed && !trail.includes('topics') && help()}
        {reviewing && !landed && <p className="tcg-note">{L('Tvoje nastavení sdílení zůstává stejné.', 'Your sharing settings stay as they are.')}</p>}
        {firstRun && !sharing && <p className="tcg-note">{L('Sdílení výsledků je vypnuté. Průvodce najdeš i v Nastavení.', 'Result sharing is off. You can reopen this guide in Settings.')}</p>}
        {firstRun && <button type="button" className="tcg-settings" onClick={open('sharing')}>{L('Sdílení s trenérem', 'Sharing with your coach')}</button>}
      </>}
    </div>
    <div className="tcg-foot">
      {landed ? button(L('Vstoupit do aplikace', 'Open the app'), onExit)
      : sampleEntry ? button(L('Zapsat nanečisto', 'Try logging this set'), () => {
        if (welcome) setTouched(true);
        forward('result');
      }, 'check') : topic ? walkable ? <>
        {button(L('Provést krok za krokem', 'Walk me through it'), () => onWalk(topic.id), 'guide')}
        <button type="button" className="tcg-skip" onClick={open(topic.link)}>{topic.label}</button>
      </> : button(topic.label, open(topic.link))
        : plan ? showPlan()
        : screen === 'result' ? button(L('Prohlédnout cviky', 'Explore exercises'), open('library'))
        : index && training ? button(L('Vyzkoušet zápis série', 'Try logging a set'), trial)
        : !index ? button(L('Vybrat téma', 'Choose a topic'), () => forward('topics')) : null}
      {reviewing && !landed && <button type="button" className="tcg-skip" onClick={onExit}>{L('Zavřít úvod', 'Close introduction')}</button>}
      {firstRun && <button type="button" className="tcg-skip" onClick={onExit}>{sharing ? L('Vstoupit do aplikace', 'Open the app') : L('Vstoupit bez sdílení', 'Enter without sharing')}</button>}
    </div>
  </div>;
}

// The walkthrough is read-only and stays beside the real controls. Nothing
// here calls a booking, workout, profile or sharing action on the user's behalf.
export function ClientWalk({ topic, lang, onClose, onTopics }) {
  const [step, setStep] = useState(0);
  const [folded, setFolded] = useState(false);
  const cs = lang === 'cs';
  const L = (cz, en) => cs ? cz : en;
  const total = topic.steps.length;
  const progress = L('Krok ', 'Step ') + (step + 1) + ' / ' + total;
  const last = step === total - 1;
  return createPortal(<aside className="tcw" data-folded={folded} aria-label={topic.title} lang={lang}
    style={{ fontFamily: FONT_BODY, '--tcw-font': cs ? FONT_DISPLAY_CS : FONT_DISPLAY_EN }}>
    <div aria-hidden="true" className="tcg-material" style={{ borderImage: GUIDE_MATERIAL_BORDER, filter: GUIDE_MATERIAL_SHADOW }}/>
    <div className="tcw-head">
      <button type="button" aria-expanded={!folded} onClick={() => setFolded(!folded)}
        aria-label={(folded ? L('Rozbalit', 'Expand') : L('Sbalit', 'Collapse')) + ' · ' + progress}>
        {icon('guide', 18)}{progress}<span aria-hidden="true">{folded ? '+' : '−'}</span>
      </button>
      <button type="button" aria-label={L('Zavřít průvodce', 'Close guide')} onClick={onClose}>×</button>
    </div>
    {!folded && <>
      <div className="tcw-meter" aria-hidden="true"><div style={{width: (step + 1) / total * 100 + '%'}}/></div>
      <div aria-live="polite" aria-atomic="true" className="tcw-copy" key={topic.id + step}>
        <h3>{topic.title}</h3>
        <p>{topic.steps[step]}</p>
        {last && topic.tip && <small>{topic.tip}</small>}
      </div>
      <div className="tcw-controls">
        <button type="button" onClick={() => step ? setStep(step - 1) : onTopics()}>{icon('back', 14)}
          {step ? L('Zpět', 'Back') : L('Témata', 'Topics')}</button>
        <button type="button" onClick={() => last ? onClose() : setStep(step + 1)}>
          {last ? L('Ukončit návod', 'End guide') : L('Další krok', 'Next step')}{icon(last ? 'check' : 'forward', 15)}</button>
      </div>
    </>}
  </aside>, document.body);
}

export function ClientGuide(props) {
  const root = useRef(null);
  const [previewLang, setPreviewLang] = useState(props.lang);
  const [route, setRoute] = useState(props.firstRun || props.replay ? 'setup' : 'help');
  const [arrival, setArrival] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const close = () => { if (!busy.current) props.onExit(); };
  useVrstva({ close, ref: root });
  async function save(selection) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await props.onApply(selection);
      setArrival({ home: selection.home });
      setRoute('welcome');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return createPortal(<div className="tcg-layer" style={{ background: props.t.overlay }}
    onClick={event => { if (!props.firstRun && route !== 'setup' && event.target === event.currentTarget) close(); }}>
    <div className="tcg-dialog" ref={root} role="dialog" aria-modal="true" lang={props.preview ? previewLang : props.lang}
      aria-label={(props.preview ? previewLang : props.lang) === 'cs' ? 'Průvodce aplikací' : 'App guide'}>
      <div aria-hidden="true" className="tcg-material" style={{ borderImage: GUIDE_MATERIAL_BORDER, filter: GUIDE_MATERIAL_SHADOW }}/>
      {props.preview
        ? <SetupSteps preview firstRun newProfile canSave rooms={coreRooms} lang={previewLang} appearance={{preset:'notebook'}}
            home="praxe" modules={props.modules} icons={props.icons} onExit={close}
            onLanguage={() => setPreviewLang(previewLang === 'cs' ? 'en' : 'cs')}/>
        : route === 'setup'
        ? <SetupSteps {...props} saving={saving} onSave={save} onSkip={() => setRoute('welcome')} onExit={close}/>
        : <GuideContent {...props} replay={route === 'welcome'} arrival={arrival} onReplay={() => setRoute('setup')}/>}
    </div>
  </div>, document.body);
}
