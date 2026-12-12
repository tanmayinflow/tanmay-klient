import React, { useCallback, useEffect, useRef, useState } from 'react';
import { L } from './shared/lang/lang.js';
import { FONT_BODY } from './shared/ui/type.js';
import { PLAN_QUESTION_LIMIT, planAnswers, planQuestion } from './shared/product/planAnswers.js';

const endpoint = '/api/plan/acknowledgements';
const text = t => ({ fontFamily: FONT_BODY, lineHeight: 1.5, fontSize: 14, color: t.textSec, overflowWrap: 'anywhere' });
const button = t => ({
  ...text(t), color: t.accentInk || t.accent, cursor: 'pointer', minHeight: 44,
  background: 'transparent', border: '1px solid ' + t.borderSoft, borderRadius: 10, padding: '7px 12px',
});

// A single request for all plans. Changing the account or delivery remounts
// the whole scope, including any question the client has not sent yet.
export function ClientPlanResponses(props) {
  return <ResponseScope key={JSON.stringify([props.owner, props.revision])} {...props} />;
}

function ResponseScope({ owner, revision, request, account, storedOwner, t, children }) {
  const [answers, setAnswers] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(null);
  const active = useCallback(() => !!owner && account.isCurrent(owner) && storedOwner() === owner &&
    Number.isSafeInteger(revision) && revision > 0, [owner, account, storedOwner, revision]);
  const abort = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
  }, []);
  const transfer = useCallback(async sent => {
    if (pending.current || !active()) return false;
    const controller = new AbortController();
    pending.current = controller;
    setError('');
    setBusy(sent ? sent.planId : true);
    const timer = setTimeout(() => {
      if (pending.current !== controller) return;
      abort();
      setBusy('');
      setError('unavailable');
    }, 15000);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    try {
      const response = await request(endpoint, {
        cache: 'no-store', signal: controller.signal,
        ...(sent ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent) } : {}),
      });
      const confirmed = await planAnswers(response, revision, sent);
      if (controller.signal.aborted || !active()) return false;
      setAnswers(confirmed);
      return true;
    } catch (reason) {
      if (!controller.signal.aborted && active()) setError(reason.message === 'conflict' ? 'conflict' : 'unavailable');
      return false;
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setBusy('');
      }
    }
  }, [abort, active, request, revision]);
  useEffect(() => {
    if (!active()) return;
    const refresh = () => { if (!document.hidden) void transfer(); };
    const stop = account.subscribe(() => {
      if (!active()) { abort(); setAnswers(null); setBusy(''); }
    });
    window.addEventListener('online', refresh);
    window.addEventListener('tm-plan-refresh', refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      stop();
      abort();
      window.removeEventListener('online', refresh);
      window.removeEventListener('tm-plan-refresh', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [abort, account, active, transfer]);
  const ready = active();
  const renderAnswer = plan => !ready || !answers ? null : <PlanAnswer
    key={plan.id} t={t} answer={answers.get(plan.id)} blocked={!!busy || !!error} stale={!!error}
    sending={busy === plan.id} plan={plan}
    send={(kind, message) => !busy && !error && transfer({
      kind, message, planId: plan.id, revision, expectedUpdatedAt: answers.get(plan.id)?.updatedAt ?? null,
    })} />;
  return <>
    {!ready ? <p style={text(t)}>{L('Odpověď trenérovi bude dostupná po ověření plánu a připojení.', 'You can respond once your plan and connection are verified.')}</p>
      : error ? <div role="alert" style={{ ...text(t), marginBottom: 10 }}>
        {error === 'conflict'
          ? L('Plán nebo odpověď se změnily. Obnov plán a zkontroluj novou verzi.', 'Your plan or response changed. Refresh the plan and check the new version.')
          : L('Odpověď se nepodařilo ověřit. Zkontroluj stav před dalším pokusem.', 'Could not verify your response. Check its status before trying again.')}
        <div><button type="button" disabled={!!busy} style={button(t)}
          onClick={() => window.dispatchEvent(new Event('tm-plan-refresh'))}>{L('Obnovit stav', 'Refresh status')}</button></div>
      </div>
      : !answers && <p role="status" style={text(t)}>{L('Načítám odpovědi k plánu…', 'Loading plan responses…')}</p>}
    {children(renderAnswer)}
  </>;
}

function PlanAnswer({ plan, answer, send, t, sending, blocked, stale }) {
  const [draft, setDraft] = useState(null);
  const savedQuestion = answer?.kind === 'question';
  const changed = draft && draft.previous !== (answer?.updatedAt ?? null);
  const message = draft && planQuestion(draft.text);
  const submit = async (kind, body) => {
    if (!blocked && !changed && await send(kind, body)) setDraft(null);
  };
  return <div style={{ ...text(t), marginTop: 12, paddingBlock: 10, borderTop: '1px solid ' + t.borderSoft }}>
    <div role="status">
      {stale ? L('Stav odpovědi není ověřený.', 'Response status is not verified.')
        : sending ? L('Odesílám…', 'Sending…')
        : answer?.kind === 'understood' ? L('Trenér vidí, že zadání rozumíš.', 'Your coach can see that you understand the plan.')
        : savedQuestion ? L('Tvoje otázka pro trenéra', 'Your question for your coach')
        : L('Dej trenérovi vědět, jestli je ti zadání jasné.', 'Let your coach know if the plan is clear.')}
    </div>
    {savedQuestion && !stale && <div style={{ color: t.text, whiteSpace: 'pre-wrap', marginTop: 5 }}>{answer.message}</div>}
    {!draft ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
      {answer?.kind !== 'understood' && <button type="button" style={button(t)} disabled={blocked}
        onClick={() => submit('understood', '')}>{savedQuestion
          ? L('Nahradit otázku potvrzením, že rozumím', 'Replace question with confirmation')
          : L('Zadání rozumím', 'I understand the plan')}</button>}
      <button type="button" style={button(t)} disabled={blocked}
        onClick={() => setDraft({ text: answer?.message || '', previous: answer?.updatedAt ?? null })}>
        {savedQuestion ? L('Upravit otázku', 'Edit question') : L('Potřebuji vysvětlit', 'I have a question')}
      </button>
    </div> : <>
      <label style={{ display: 'block', marginBlock: 8 }}>
        {L('Otázka k plánu', 'Question about')} · {L(plan.cz, plan.en)}
        <textarea value={draft.text} disabled={sending} maxLength={PLAN_QUESTION_LIMIT} rows={3}
          style={{ ...text(t), color: t.text, background: 'transparent', width: '100%', fontSize: 16,
            boxSizing: 'border-box', borderRadius: 10, border: '1px solid ' + t.borderSoft, padding: 10, marginTop: 6 }}
          onChange={event => setDraft({ ...draft, text: event.target.value })} />
      </label>
      <p>{answer ? L('Otázka nahradí tvoji dosavadní odpověď u trenéra.', 'This replaces your previous response for the coach.')
        : L('Trenér uvidí tuto otázku u tvého plánu.', 'Your coach will see this question with your plan.')}</p>
      {draft.text.trim() && !message && <p role="alert">{L('Použij prostý text do 500 znaků.', 'Use plain text up to 500 characters.')}</p>}
      {changed && <div role="alert">
        {L('Mezitím přišla jiná odpověď. Zkontroluj ji nahoře.', 'The saved response changed. Review it above.')}
        <button type="button" style={button(t)} disabled={blocked}
          onClick={() => setDraft({ ...draft, previous: answer?.updatedAt ?? null })}>{L('Ponechat můj návrh', 'Keep my draft')}</button>
      </div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={button(t)} disabled={blocked || !message || changed || message === answer?.message}
          onClick={() => submit('question', message)}>{L('Odeslat trenérovi', 'Send to coach')}</button>
        <button type="button" style={button(t)} disabled={sending}
          onClick={() => setDraft(null)}>{L('Zrušit', 'Cancel')}</button>
      </div>
    </>}
  </div>;
}
