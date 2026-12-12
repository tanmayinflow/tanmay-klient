import { assignedTrainingShare } from './training/coachShare.js';

const timestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8_640_000_000_000_000;

export function completedAssignment(session) {
  return session?.state === 'done' && timestamp(session.endedAt) &&
    !!session.id && !!session.planId && !!session.planSessionId;
}

// The server filters by current sharing. Independently match the local
// prescription before navigating by ID, including old logs without templateId.
export function feedbackForWorkouts(feedback, sessions, delivery) {
  const byId = new Map();
  let latest = null;
  if (!feedback?.length || !delivery) return { byId, latest };
  const logs = new Map();
  const wanted = new Set(feedback.map(item => item?.sessionId));
  for (const session of sessions) {
    if (!session?.id || !wanted.has(session.id)) continue;
    // The runner opens by ID alone. Ambiguous IDs cannot be safe shortcuts.
    logs.set(session.id, logs.has(session.id) ? null : session);
  }
  // Resolve the delivery once for the whole inbox. Never copy a block,
  // personal note or outgoing message into the lookup.
  const references = [...logs.values()].filter(completedAssignment)
    .map(({ id, planId, planSessionId, templateId }) => ({ id, planId, planSessionId, templateId }));
  const assigned = assignedTrainingShare({ sessions: references }, delivery);
  const templates = new Map(assigned.sessions.map(s => [s.id, s.templateId]));
  for (const item of feedback) {
    const session = logs.get(item?.sessionId);
    if (!session || item.planId !== session.planId || item.planSessionId !== session.planSessionId ||
        !item.templateId || templates.get(session.id) !== item.templateId || item.endedAt !== session.endedAt) continue;
    if (typeof item.message !== 'string' || !item.message.trim() ||
        !timestamp(item.updatedAt) ||
        item.updatedAt <= (byId.get(session.id)?.updatedAt || 0)) continue;
    const reply = { message: item.message.trim(), updatedAt: item.updatedAt };
    byId.set(session.id, reply);
    if (!latest || reply.updatedAt > latest.updatedAt) latest = { ...reply, session };
  }
  return { byId, latest };
}

// One subscription for the mounted Training room. A late response must pass
// the owner check again after parsing, even if the request ignored its signal.
export function watchTrainingFeedback({ owner, account, storedOwner, request, publish, page = window, doc = document }) {
  let disposed = false, pending = null;
  const current = () => !disposed && account.isCurrent(owner) && storedOwner() === owner &&
    account.getSnapshot().member === true && ['ready', 'checking'].includes(account.getSnapshot().status);
  function clear() {
    pending?.abort();
    pending = null;
    if (!disposed) publish(null);
  }
  async function refresh() {
    clear();
    if (!current() || doc.visibilityState === 'hidden') return;
    const controller = new AbortController();
    pending = controller;
    const timer = setTimeout(() => {
      if (pending !== controller) return;
      controller.abort();
      pending = null;
      if (current()) publish({ error: true });
    }, 15000);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    try {
      const response = await request('/api/training-feedback', { cache: 'no-store', signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!response.ok || response.redirected) throw Error();
      const body = await response.json();
      if (body?.ok !== true || !Array.isArray(body.feedback)) throw Error();
      if (pending === controller && current()) publish({ feedback: body.feedback });
    } catch {
      if (pending === controller && current()) publish({ error: true });
    } finally {
      clearTimeout(timer);
      if (pending === controller) pending = null;
    }
  }
  const unsubscribe = account.subscribe(() => { if (!current()) clear(); });
  page.addEventListener('online', refresh);
  page.addEventListener('tm-plan-refresh', refresh);
  page.addEventListener('pagehide', clear);
  doc.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    disposed = true;
    clear();
    unsubscribe();
    page.removeEventListener('online', refresh);
    page.removeEventListener('tm-plan-refresh', refresh);
    page.removeEventListener('pagehide', clear);
    doc.removeEventListener('visibilitychange', refresh);
  };
}
