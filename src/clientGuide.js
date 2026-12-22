// The guide may open a view. Only the client can start a workout, submit
// a response, confirm a booking or change a sharing preference there.
export const guideViews = Object.freeze({
  plan:     { room: 'trenink', action: 'trenink.plan' },
  library:  { room: 'trenink', action: 'trenink.library' },
  progress: { room: 'trenink', action: 'trenink.results' },
  sessions: { room: 'terminy' },
  practice: { room: 'praxe' },
  compass:  { room: 'kompas' },
  sources:  { room: 'prameny' },
  journal:  { room: 'denik' },
  notebook: { room: 'zapisnik' },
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
  // Legacy accounts may already have sharing choices but no modules array.
  const share = collection.share ?? { habits: false, goals: false, training: false, trainingHistory: false };
  return { ...collection, modules: [], share };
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
        L('V Tréninku otevři Můj plán. Zadání od trenéra se tu objeví automaticky.',
          'Open My plan in Training. Plans from your coach appear here automatically.'),
        L('Najdi svůj týden a klepni na název tréninku. Rozbalí se cviky, série a pauzy.',
          'Find your week and tap the workout name to see the exercises, sets and rest times.'),
        L('Klepni na cvik a otevři Provedení. Pokyny si můžeš přečíst ještě před začátkem.',
          'Tap an exercise and choose Technique to read the instructions before you start.'),
      ],
      tip: L('Chybí ti zadání? Klepni na Obnovit plán. Než ti ho trenér pošle, můžeš si projít Knihovnu.',
        'Missing a workout? Tap Refresh plan. You can explore the Library while you wait for your coach to send a plan.'),
      link: 'plan', label: L('Otevřít Můj plán', 'Open My plan'),
    },
    {
      id: 'schedule', icon: 'calendar', title: L('Jak si rozvrhnu tréninky?', 'How do I schedule my workouts?'),
      steps: [
        L('V části Můj plán najdi trénink bez data. Pro jeden trénink stačí klepnout na pole s datem a vybrat den.',
          'Find an undated workout in My plan. To schedule just one, tap its date field and choose a day.'),
        L('Pro více tréninků zvol Doplnit chybějící termíny. Už vybrané dny můžeš změnit přes Přeplánovat od dneška.',
          'For several workouts, choose Fill missing dates. To change existing dates, choose Reschedule from today.'),
        L('Porovnej původní a navržené dny. Pokud ti rozvrh vyhovuje, klepni na Použít termíny.',
          'Compare the old and proposed dates. If the schedule works for you, tap Apply dates.'),
        L('Hned po uložení můžeš návrh vzít zpět přes Vrátit termíny.',
          'To undo the change, tap Undo date changes just after saving.'),
      ],
      tip: L('Datum v plánu určuje den tvého tréninku. Čas s trenérem si rezervuješ zvlášť v Termínech.',
        'These dates are for your own workouts. To book time with your coach, go to Sessions.'),
      link: 'plan', label: L('Otevřít Můj plán', 'Open My plan'),
    },
    {
      id: 'record', icon: 'repetition', title: L('Jak zapíšu trénink?', 'How do I log a workout?'),
      steps: [
        L('V části Můj plán zkontroluj datum. Tlačítkem Začít založíš záznam a datum se uzamkne.',
          'Check the date in My plan. Tapping Begin creates a record and locks the date.'),
        L('Projdi si pořadí cviků a zvol Spustit trénink. Průvodce ukáže první sérii.',
          'Review the exercise order and tap Start the workout. The guide opens the first set.'),
        L('Po sérii uprav hodnotu podle skutečnosti a klepni na Hotovo. U výdrže můžeš použít Spustit odpočet.',
          'Enter your actual result after each set and tap Done. For timed holds, you can use Start the countdown.'),
        L('Ve shrnutí zkontroluj počet sérií. Chybu opravíš přes Zpět k sériím.',
          'Check the set count in the summary. To correct an entry, tap Back to sets.'),
        L('Vyber Úsilí dne a potvrď trénink tlačítkem Hotovo. Výsledek najdeš v části Můj pokrok.',
          'Rate Effort today and tap Done to finish. Find the result in My progress.'),
      ],
      tip: L('Potřebuješ přestávku? Po zavření rozpracovaného tréninku se k němu vrátíš v plánu přes Pokračovat.',
        'Need a break? Close the unfinished workout, then tap Resume in your plan when you’re ready.'),
      link: 'plan', label: L('Otevřít Můj plán', 'Open My plan'),
    },
    {
      id: 'library', icon: 'book', title: L('Jak najdu návod ke cviku?', 'How do I find exercise instructions?'),
      steps: [
        L('V Knihovně klepni na lupu a napiš část názvu cviku, třeba „dřep“.',
          'Tap the search icon in the Library and enter part of an exercise name, such as “squat”.'),
        L('Název neznáš? Nech hledání prázdné a vyber filtr Oblast těla nebo Pohyb.',
          'Unsure of the name? Leave the search blank and filter by Body area or Movement.'),
        L('Otevři cvik a přepni na Provedení. Projdi si výchozí pozici a pokyny k pohybu, pokud jsou k dispozici.',
          'Open an exercise and switch to Technique. Look for the starting position and movement instructions, where available.'),
        L('V Přehledu u stejného cviku najdeš své dosavadní výsledky.',
          'Switch to Overview to see your past results for that exercise.'),
      ],
      tip: L('Prázdný seznam? Zvol Vyčistit hledání a filtry a zkus zadat jediné slovo.',
        'No matches? Choose Clear search and filters and try a single word.'),
      link: 'library', label: L('Otevřít Knihovnu', 'Open Library'),
    },
    {
      id: 'progress', icon: 'progress', title: L('Jak porovnám své výsledky?', 'How do I compare my results?'),
      steps: [
        L('V části Můj pokrok se podívej na počet tréninků, pracovních sérií a průměrné úsilí za posledních 28 dní.',
          'Open My progress to see workouts, working sets and average effort over the last 28 days.'),
        L('Přes Vyber cvik najdi cvik z dokončeného tréninku. Podle druhu cviku uvidíš jeho nejlepší výsledky nebo průběh.',
          'Use Choose an exercise to pick one from a completed workout. Depending on the exercise, you’ll see personal bests or a history.'),
        L('V seznamu pod přehledem otevři trénink podle data. Přes Zpět k sériím si projdeš jednotlivé zápisy.',
          'Open a workout by date in the list below. Tap Back to sets to review each entry.'),
        L('Starší záznamy zobrazíš na konci delšího seznamu přes Načíst další tréninky.',
          'For a longer list, tap Load more sessions at the bottom to see earlier workouts.'),
      ],
      tip: L('Chybí poslední trénink? V části Můj plán u něj hledej Pokračovat. Do přehledu se zařadí až po dokončení.',
        'Missing your latest workout? Look for Resume in My plan. Only finished workouts appear in My progress.'),
      link: 'progress', label: L('Otevřít Můj pokrok', 'Open My progress'),
    },
    {
      id: 'message', icon: 'notebook', title: L('Jak se zeptám trenéra?', 'How do I ask my coach?'),
      steps: [
        L('V části Můj plán zvol u zadání Potřebuji vysvětlit. Už odeslanou otázku změníš přes Upravit otázku.',
          'In My plan, choose I have a question. To change a question you’ve sent, choose Edit question.'),
        L('Napiš název cviku a jednu konkrétní otázku. Třeba „U výpadů mám počítat osm opakování na každou stranu?“',
          'Name the exercise and ask one specific question. For example, “For lunges, do I count eight reps on each side?”'),
        L('Klepni na Odeslat trenérovi. Otázka nahradí předchozí odpověď u plánu a odejde nezávisle na sdílení výsledků.',
          'Tap Send to coach. Your question replaces your previous response on this plan, regardless of result sharing.'),
        sharing ? L('K dokončenému zadání můžeš připojit Vzkaz trenérovi ve shrnutí. Odpověď na trénink najdeš v části Můj pokrok nebo Dny.',
          'To comment on an assigned workout, use Message to your coach in the summary. Look for workout replies in My progress or Days.')
          : L('Výsledky teď nesdílíš. Pro vzkazy ke tréninkům můžeš v Nastavení otevřít Sdílení s trenérem a zapnout Trénink.',
            'Your workout results are private. To send workout messages, open Sharing with your coach in Settings and turn on Training.'),
      ],
      tip: L('Moje soukromá poznámka a políčko o bolesti zůstávají u tebe. Co chceš probrat, napiš trenérovi přímo.',
        'My private note and the pain checkbox stay private. Tell your coach directly about anything you want to discuss.'),
      link: 'plan', label: L('Přejít k zadání', 'Go to my plan'),
    },
    {
      id: 'sessions', icon: 'calendar', title: L('Jak si domluvím termín?', 'How do I book a session?'),
      steps: [
        L('V Termínech zvol Rezervovat. Pokud rezervace ještě nemáš otevřené, domluv se s trenérem.',
          'Choose Book a session in Sessions. If booking isn’t open for you yet, contact your coach.'),
        L('Vyber službu a případně místo. V části Kdy klepni na volný čas.',
          'Choose a service and a location if prompted. Under When, tap an available time.'),
        L('V Souhrnu zkontroluj datum, časové pásmo, případné kredity a do kdy můžeš termín zrušit.',
          'In Summary, check the date, time zone, any credits needed and the cancellation deadline.'),
        L('Rezervaci odešleš až po potvrzení tlačítkem Rezervovat. V Termínech pak zkontroluj její stav.',
          'Only the final Book it button submits the booking. Check its status in Sessions.'),
      ],
      tip: L('Nevyhovuje ti žádný čas? Přes Další dny se podívej na další volné termíny.',
        'None of the times work? Use Next days to check availability further ahead.'),
      link: 'sessions', label: L('Otevřít Termíny', 'Open Sessions'),
    },
    {
      id: 'reschedule', icon: 'clock', title: L('Jak přesunu domluvený termín?', 'How do I reschedule a session?'),
      steps: [
        L('V Termínech otevři rezervaci, kterou chceš změnit. Ověř si původní den a čas.',
          'Open the booking in Sessions and check the original day and time.'),
        L('Pokud je změna dostupná, klepni na Přesunout termín.',
          'If the booking can be moved, tap Reschedule.'),
        L('V části Nový čas vyber volný termín. Zkontroluj datum a čas na tlačítku Přesunout na.',
          'Under A new time, choose an available slot. Check the date and time on the Move to button.'),
        L('Klepnutím na toto tlačítko potvrď přesun. V přehledu ověř nový čas setkání.',
          'Tap that button to confirm the move. Check the new time in your session list.'),
      ],
      tip: L('Skupinový termín přesouvá trenér pro všechny. Když se nemůžeš zúčastnit jen ty, otevři Zrušit moji účast.',
        'Your coach moves group sessions for everyone. If only you can’t attend, choose Cancel my attendance.'),
      link: 'sessions', label: L('Otevřít Termíny', 'Open Sessions'),
    },
    {
      id: 'cancel', icon: 'undo', title: L('Jak zruším účast a ověřím kredit?', 'How do I cancel and check my credit?'),
      steps: [
        L('V Termínech otevři rezervaci podle data. Zvol Zrušit termín nebo u skupiny Zrušit moji účast.',
          'Open the booking by date in Sessions. Tap Cancel or, for a group, Cancel my attendance.'),
        L('Přečti si, jestli rušíš včas, kolik kreditů se vrátí a jaký bude nový zůstatek.',
          'Check whether you’re cancelling in time, how much credit you’ll get back and the new balance.'),
        L('Chceš rezervaci zachovat? Klepni na Nechat být. Jinak potvrď zrušení druhým klepnutím.',
          'To keep the booking, tap Leave it. To cancel, tap Cancel the session or Cancel my attendance to confirm.'),
        L('Po zrušení se vrať do Termínů. Pohyby kreditů najdeš v Historii kreditů.',
          'After cancelling, return to Sessions. Open Credit history to review changes to your balance.'),
      ],
      tip: L('Při zrušení účasti ve skupině zůstává rezervace ostatních beze změny.',
        'Cancelling your place in a group leaves everyone else’s booking in place.'),
      link: 'sessions', label: L('Otevřít Termíny', 'Open Sessions'),
    },
    {
      id: 'privacy', icon: 'share', title: L('Co uvidí trenér?', 'What can my coach see?'),
      steps: [
        L('Otevři Sdílení s trenérem. Návyky, Cíle a Trénink mají každý vlastní přepínač.',
          'Open Sharing with your coach. Habits, Goals and Training each have a separate switch.'),
        L('U Tréninku zkontroluj sdílení termínů z plánu, výsledků sérií, úsilí a vzkazů trenérovi.',
          'Check Training for scheduled workout dates, set results, effort and messages to your coach.'),
        L('Při zapnutém Tréninku si všimni samostatné volby I starší výsledky. Týká se dokončených tréninků z aktuálně přidělených plánů.',
          'When Training is on, check the separate Include earlier results option. It covers completed workouts from currently assigned plans.'),
        L('Zvol Ukázat, co přesně odejde. Změny potvrď přes Uložit, nebo odejdi bez změn přes Zavřít.',
          'Choose Show exactly what will be sent. Tap Save to apply changes or Close to leave without changing anything.'),
      ],
      tip: L('Rezervace a odeslané otázky vidí trenér i bez sdílení výsledků. Deník, Zápisník a večerní Ohlédnutí zůstávají soukromé.',
        'Your coach sees bookings and questions you send even when result sharing is off. Journal, Notebook and your evening review stay private.'),
      link: 'sharing', label: L('Prohlédnout sdílení', 'Review sharing'),
    },
    {
      id: 'practice', icon: 'practice', title: L('Co si dnes chci připomenout?', 'How do I start a daily practice?'),
      steps: [
        L('V Praxi klepni na dnes a otevři Ráno. Do pole Dnes jsem napiš třeba „zvědavý, co při chůzi uslyším“.',
          'Tap today in Practice and open Morning. Try completing Today I am with “curious about what I’ll hear on my walk”.'),
        L('Na kartě Den najdi Dnešní cíle. Přidej jednu věc, třeba „Po obědě obejít blok“.',
          'Open Day and find Today’s goals. Add one thing, such as “Walk around the block after lunch”.'),
        L('Klepnutím označ splněný návyk. Pokud je seznam prázdný, zvol Přidat návyk.',
          'Tap a habit to mark it complete. If the list is empty, choose Add a habit.'),
        L('Na kartě Večer rozbal Ohlédnutí. Vyber jednu otázku a odpověz na ni vlastními slovy.',
          'Open Evening and expand Review. Choose one question and answer it in your own words.'),
      ],
      tip: L('Když se dnes rozhodneš návyk odložit, podrž ho. Čárka se počítá jako splnění. Dalším podržením ji odstraníš.',
        'To set a habit aside for today, press and hold it. The dash counts as completion. Hold again to undo.'),
      link: 'practice', label: L('Otevřít Praxi', 'Open Practice'),
    },
    {
      id: 'compass', icon: 'compass', title: L('Jak si vyberu další krok?', 'How do I choose a next step?'),
      steps: [
        L('V Kompasu otevři cíl v části V pohybu. Pokud začínáš, zvol Přidat první cíl, napiš název a ulož ho.',
          'Open a goal under In motion in Compass. If you’re starting out, choose Add your first goal, name it and save it.'),
        L('U vlastního cíle doplň Spouštěč. Třeba „Až ráno postavím vodu na čaj, rozložím podložku.“',
          'For your own goal, fill in Trigger. Try “When I put the kettle on in the morning, I’ll roll out my mat.”'),
        L('U cíle od trenéra napiš do pole Můj krok, co můžeš udělat dnes.',
          'For a goal from your coach, use My step to describe what you can do today.'),
        L('Zvol poslat do dnešních cílů. V horní části Kompasu pod Dnešní krok si ověř, že se cíl přidal.',
          'Choose send to today’s goals. Check Today’s step at the top of Compass to see the goal there.'),
      ],
      tip: L('Při sdílení cílů vidí trenér název a stav cíle. Tvůj další krok a poznámky zůstávají soukromé.',
        'When you share goals, your coach sees each goal’s name and status. Your next step and notes stay private.'),
      link: 'compass', label: L('Otevřít Kompas', 'Open Compass'),
    },
    {
      id: 'sources', icon: 'sources', title: L('Jak si uložím knihu nebo podcast?', 'How do I save a book or podcast?'),
      steps: [
        L('V Pramenech zkus přes lupu najít název. Pokud už titul máš, otevři ho.',
          'Search for the title in Sources. If it’s already there, open it.'),
        L('Pokud chybí, klepni na plus pro Nový titul. Zadej název, vyber druh pramene a klepni na Přidat.',
          'If it’s missing, tap the plus for New title. Enter the title, choose the type and tap Add.'),
        L('V detailu si do poznámek napiš jednu myšlenku a kde ji znovu najdeš.',
          'In the details, add a note with one idea and where to find it again.'),
      ],
      tip: L('U podcastu si poznamenej i minutu. Třeba „12. minuta, jak si připravit prostor na cvičení“.',
        'Include the minute for a podcast. Try “Minute 12, setting up a space to practise”.'),
      link: 'sources', label: L('Otevřít Prameny', 'Open Sources'),
    },
    {
      id: 'journal', icon: 'journal', title: L('Jak se vrátím k dnešnímu zápisu?', 'How do I return to today’s journal entry?'),
      steps: [
        L('V Deníku začni psát do pole nahoře. Pokud už máš dnešní zápis uložený, zvol Upravit.',
          'Write in the field at the top of Journal. If you’ve already saved today’s entry, choose Edit.'),
        L('Popiš jeden okamžik ze dne. Pokud chceš přidat fotku, klepni na sponku a vyber soubor.',
          'Describe a moment from the day. To add a photo, tap the paperclip and choose a file.'),
        L('Klepni na Uložit. Až se k zápisu vrátíš, otevři ho přes Číst.',
          'Tap Save. When you return to your entry, choose Read to open it.'),
      ],
      tip: L('Chceš dnes napsat ještě něco jiného? Zvol Samostatný zápisek. Oba texty pak najdeš zvlášť.',
        'Want to write about something else today? Choose Separate entry to keep the two texts apart.'),
      link: 'journal', label: L('Otevřít Deník', 'Open Journal'),
    },
    {
      id: 'notebook', icon: 'notebook', title: L('Jak si poznamenám nápad a znovu ho najdu?', 'How do I capture an idea and find it later?'),
      steps: [
        L('V Zápisníku začni psát do pole Piš. Použij slovo, které si později vybavíš, třeba „hřiště“.',
          'In Notebook, start typing in the Write field. Use a word you’ll remember, such as “playground”.'),
        L('Pro delší poznámku můžeš zvolit Otevřít jako stránku. Krátkou poznámku rovnou potvrď přes Uložit.',
          'For a longer note, choose Open as page. For a quick note, tap Save right there.'),
        L('Klepni na lupu, napiš „hřiště“ a ve výsledcích otevři svou poznámku.',
          'Tap the search icon, enter “playground” and open the note in the results.'),
      ],
      tip: L('Není poznámka v seznamu? Vrať se na Vše, zruš výběr složky a zkontroluj filtr jen oblíbené.',
        'Can’t see the note in the list? Choose All, clear the folder selection and check the starred only filter.'),
      link: 'notebook', label: L('Otevřít Zápisník', 'Open Notebook'),
    },
    {
      id: 'preferences', icon: 'settings-room', title: L('Jak si aplikaci upravím?', 'How do I make the app my own?'),
      steps: [
        L('V Nastavení otevři Stránky a navigaci. U stránky klepni na její současné umístění.',
          'Open Pages and navigation in Settings. Tap a page’s current placement.'),
        L('Vyber Boční nabídka, Dolní dok nebo Nabídka i dok. Volbou Skrýt stránku schováš a její obsah zůstane uložený.',
          'Choose Side menu, Bottom dock or Menu and dock. Hide removes the page from navigation and keeps its contents.'),
        L('Pod seznamem vyber, která z viditelných stránek se má otevřít jako první.',
          'Below the list, choose which visible page should open first.'),
        L('Ve Vzhledu a jazyku vyber motiv, velikost textu a jazyk. Velikost textu mění měřítko celé aplikace.',
          'Open Appearance and language to choose a theme, text size and language. Text size scales the whole app.'),
      ],
      tip: L('Chceš mít například Deník v nabídce? Změň u něj Skrýt na Boční nabídka. Další stránky ti může po domluvě přidat trenér.',
        'Want Journal in your menu? Change Hide to Side menu for that page. Talk to your coach about adding other pages.'),
      link: 'pages', label: L('Otevřít Stránky a navigaci', 'Open Pages and navigation'),
    },
  ].filter(item => item.link === 'sharing' || guideDestination(item.link, rooms));
}
