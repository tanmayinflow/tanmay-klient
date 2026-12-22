// The guide may open a view. Only the client can start a workout, submit
// a response, confirm a booking or change a sharing preference there.
export const guideViews = Object.freeze({
  plan:     { room: 'trenink', action: 'trenink.plan' },
  library:  { room: 'trenink', action: 'trenink.library' },
  progress: { room: 'trenink', action: 'trenink.results' },
  sessions: { room: 'terminy' },
  practice: { room: 'praxe' },
  compass:  { room: 'kompas' },
  appearance: { room: 'nastaveni', section: 'appearance' },
  pages: { room: 'nastaveni', section: 'rooms' },
});

export function guideDestination(key, rooms) {
  const view = Object.hasOwn(guideViews, key) && guideViews[key];
  return view && rooms.includes(view.room) ? view : null;
}

// A supplied plan is not necessarily active, scheduled, or due today.
export function guidePlan(delivery, rooms, lang) {
  if (!rooms.includes('trenink') || !Array.isArray(delivery?.plans)) return null;
  const plans = delivery.plans.filter(p => p && typeof p === 'object');
  if (!plans.length) return null;
  const { cz, en } = plans[0];
  const title = (lang === 'cs' ? [cz, en] : [en, cz]).find(s => typeof s === 'string' && s.trim());
  return { count: plans.length, title: plans.length === 1 ? title?.trim() || '' : '' };
}

export function startPrivately(collection) {
  // A concurrent update can finish setup before this click is applied.
  if (Array.isArray(collection.modules)) return collection;
  return { ...collection, modules: [], share: { habits: false, goals: false, training: false, trainingHistory: false } };
}

export const sampleTarget = 8;
export function changeSample(value, step) {
  return Math.max(0, Math.min(99, value + step));
}

export function guideTopics(rooms, sharing, cs) {
  const L = (cz, en) => cs ? cz : en;
  return [
    {
      id: 'plan', icon: 'training', title: L('Kde najdu svůj plán?', 'Where is my plan?'),
      steps: [
        L('V Tréninku otevři Můj plán. Klepnutím na název tréninku si v klidu prohlédneš cviky, série i pauzy.',
          'Open My plan in Training. Tap a workout name to preview the exercises, sets and rest times.'),
        L('Chybí ti zadání? Klepni na Obnovit plán. Pokud ještě žádný nemáš, můžeš si projít Knihovnu.',
          'Missing a workout? Tap Refresh plan. While you wait for a plan you can explore the Library.'),
        L('Datum v plánu si vybíráš pro sebe. Čas s trenérem si domluvíš v Termínech.',
          'A date in My plan is for your own schedule. Book time with your coach in Sessions.'),
      ],
      link: 'plan', label: L('Otevřít Můj plán', 'Open My plan'),
    },
    {
      id: 'record', icon: 'repetition', title: L('Jak zapíšu trénink?', 'How do I log a workout?'),
      steps: [
        L('Nejdřív zkontroluj datum. Až chceš cvičit, zvol Začít. Tím vznikne záznam a datum se uzamkne.',
          'Check the date first. When you are ready to train, choose Start. This creates a record and locks the date.'),
        L('Spusť trénink. U každé série porovnej cíl s tím, co se ti povedlo. Uprav hodnotu a potvrď ji tlačítkem Hotovo.',
          'Start the workout. Compare your result with the target for each set. Adjust the value and tap Done.'),
        L('Ve shrnutí označ Úsilí dne a dokonči trénink. K výsledkům se vrátíš v části Můj pokrok.',
          'In the summary, rate your effort and finish the workout. Review your results in My progress.'),
      ],
      link: 'plan', label: L('Otevřít Můj plán', 'Open My plan'),
    },
    {
      id: 'sessions', icon: 'calendar', title: L('Jak si domluvím termín?', 'How do I book a session?'),
      steps: [
        L('V Termínech zvol Rezervovat. Pokud rezervace ještě nemáš otevřené, domluv se s trenérem.',
          'Choose Book a session in Sessions. If booking is not open for you yet, contact your coach.'),
        L('Vyber službu, místo a čas. V souhrnu zkontroluj podmínky a případné kredity. Termín vznikne až po potvrzení.',
          'Pick a service, place and time. Review the terms and any credits in the summary. Only the final confirmation books a session.'),
        L('V detailu vyber Zrušit termín nebo u skupiny Zrušit moji účast. Před potvrzením uvidíš dopad na kredit.',
          'In session details choose Cancel the session or, for a group, Cancel my attendance. Check the effect on your credits before confirming.'),
      ],
      link: 'sessions', label: L('Otevřít Termíny', 'Open Sessions'),
    },
    {
      id: 'message', icon: 'notebook', title: L('Jak se zeptám trenéra?', 'How do I ask my coach?'),
      steps: [
        L('K zadání se zeptej přímo v plánu přes Potřebuji vysvětlit. Otázku odešleš zvlášť, i když výsledky nesdílíš.',
          'Choose I have a question in the plan. You can send a question separately even if you keep results private.'),
        sharing ? L('U přiděleného tréninku se Vzkaz trenérovi odešle spolu s dokončeným výsledkem. Odpověď najdeš ve Dnech nebo v části Můj pokrok.',
          'For an assigned workout, Message to your coach goes with the completed result. Look for replies in Days or My progress.')
          : L('Výsledky teď nesdílíš. Pokud chceš poslat vzkaz s dokončeným tréninkem, v Nastavení otevři Sdílení s trenérem a vyber Trénink.',
            'Your workout results are private. To include a message with a completed workout, open Sharing with your coach in Settings and select Training.'),
        L('Moje soukromá poznámka a políčko o bolesti zůstávají u tebe. Když chceš něco probrat, napiš to trenérovi přímo.',
          'My private note and the pain checkbox stay private. If you want to discuss something, tell your coach directly.'),
      ],
      link: 'plan', label: L('Přejít k zadání', 'Go to my plan'),
    },
    {
      id: 'privacy', icon: 'share', title: L('Co uvidí trenér?', 'What can my coach see?'),
      steps: [
        L('Návyky, cíle a trénink si vybíráš zvlášť. U tréninku se sdílí rozvrh a výsledky dokončených zadání včetně úsilí a vzkazů. Starší výsledky mají vlastní přepínač.',
          'Habits, goals and training have separate switches. Training shares scheduled dates and completed assignments, including effort and messages. Earlier results have their own switch.'),
        L('Před uložením zvol Ukázat, co přesně odejde. Samotné otevření nastavení nic nezapíná.',
          'Before saving, choose Show exactly what will be sent. Opening settings changes nothing.'),
        L('Deník, Zápisník a večerní Ohlédnutí zůstávají soukromé. Rezervace a odeslané otázky trenér vidí i bez sdílení výsledků.',
          'Journal, Notebook and your evening reflection stay private. Bookings and questions you send are visible to your coach independently of result sharing.'),
      ],
      link: 'sharing', label: L('Prohlédnout sdílení', 'Review sharing'),
    },
    {
      id: 'practice', icon: 'practice', title: L('Co si dnes chci připomenout?', 'How do I start a daily practice?'),
      steps: [
        L('V Praxi otevři dnešní datum. Ráno si můžeš napsat jednu věc, které chceš věnovat pozornost.',
          'Open today in Practice. In the morning, write down one thing you want to give your attention to.'),
        L('Během dne si označ návyk. Večer se v Ohlédnutí vrať k tomu, co si chceš ze dne odnést.',
          'Mark a habit as you go. In the evening, reflect on what you want to remember from the day.'),
      ],
      link: 'practice', label: L('Otevřít Praxi', 'Open Practice'),
    },
    {
      id: 'compass', icon: 'compass', title: L('Jak si vyberu další krok?', 'How do I choose a next step?'),
      steps: [
        L('V Kompasu otevři krajinu, které se chceš věnovat. Vyber jeden cíl a pojmenuj nejbližší krok.',
          'Open a landscape in Compass. Choose a goal and write down one step you can take next.'),
        L('Při sdílení cílů vidí trenér název a stav cíle. Další krok a poznámky zůstávají u tebe.',
          'When you share goals, your coach sees the title and status. Your next step and notes stay private.'),
      ],
      link: 'compass', label: L('Otevřít Kompas', 'Open Compass'),
    },
    {
      id: 'preferences', icon: 'settings-room', title: L('Jak si aplikaci upravím?', 'How do I make the app my own?'),
      steps: [
        L('Ve Vzhledu a jazyku si můžeš porovnat motivy, zvětšit písmo nebo změnit jazyk. Velikost textu změní měřítko celé aplikace.',
          'Compare themes, adjust text size or switch languages in Appearance and language. Text size scales the entire app.'),
        L('Ve Stránkách a navigaci si nech po ruce to, co používáš nejčastěji. Tady najdeš i volitelné stránky jako Deník a Zápisník.',
          'Use Pages and navigation to keep your frequent destinations close. You can also find optional pages like Journal and Notebook here.'),
      ],
      link: 'pages', label: L('Otevřít Stránky a navigaci', 'Open Pages and navigation'),
    },
  ].filter(item => item.link === 'sharing' || guideDestination(item.link, rooms));
}
