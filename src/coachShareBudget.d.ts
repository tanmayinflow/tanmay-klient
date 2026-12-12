interface ProjectedWorkout {
  id: string;
  planId: string;
  planSessionId: string;
  templateId: string;
  date: string;
  startedAt: number | null;
  endedAt: number | null;
  effort: number | null;
  coachMessage?: string;
  blocks: readonly {
    exId: string;
    measurementType: string;
    techniqueFlagged: boolean;
    sets: readonly {
      planned: Record<string, number>;
      actual: Record<string, number>;
      completed: boolean;
      completedAt: number | null;
      rir: number | null;
      side: 'L' | 'R' | null;
    }[];
  }[];
}

// The budget is applied to an already projected snapshot, never to client state.
export interface CoachShare {
  habits?: { days: number; window: number; rows: readonly { name: string; done: number }[] };
  goals?: readonly { name: string; status: string }[];
  training?: {
    v: 2;
    at: number | null;
    sched: Record<string, Record<string, string>>;
    sessions: readonly ProjectedWorkout[];
  };
}

export function fitCoachShare(snapshot: CoachShare):
  | { snapshot: CoachShare; limited: false; totalSessions?: never }
  | { snapshot: CoachShare; limited: true; totalSessions: number | undefined };
