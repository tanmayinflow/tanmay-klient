export interface CompletedAssignment {
  state: 'done';
  id: string;
  planId: string;
  planSessionId: string;
  templateId?: string | null;
  endedAt: number;
  cz?: string;
  en?: string;
}

export interface WorkoutReply {
  message: string;
  updatedAt: number;
}

export type FeedbackEvent =
  | { feedback: unknown[]; error?: never }
  | { error: true; feedback?: never }
  | null;

export function completedAssignment(session: unknown): session is CompletedAssignment;

// Both transport and stored logs may contain outdated or unrecognized rows.
// Only validated replies to unambiguous completed assignments are returned.
export function feedbackForWorkouts(
  feedback: readonly unknown[] | null | undefined,
  sessions: readonly unknown[],
  delivery?: { plans?: readonly unknown[]; templates?: readonly unknown[] } | null,
): {
  byId: Map<string, WorkoutReply>;
  latest: (WorkoutReply & { session: CompletedAssignment }) | null;
};

export function watchTrainingFeedback(options: {
  owner: string;
  account: {
    isCurrent(owner: string): boolean;
    getSnapshot(): { member?: boolean | null; status: string };
    subscribe(listener: () => void): () => void;
  };
  storedOwner: () => string | null | undefined;
  request: (path: string, init: RequestInit) => Promise<Response>;
  publish: (value: FeedbackEvent) => void;
  page?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
}): () => void;
