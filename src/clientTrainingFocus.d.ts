interface NamedWorkout {
  id: string;
  cz?: string;
  en?: string;
}

interface Slot {
  id: string;
  templateId: string;
  date?: string | null;
}

interface Plan {
  id: string;
  sessions?: readonly Slot[];
}

interface TrainingRecord extends NamedWorkout {
  planId?: string | null;
  planSessionId?: string | null;
  templateId?: string | null;
  date?: string;
  state: string;
}

interface AssignedRow {
  id: string;
  date: string;
  plan: Plan;
  planned: Slot;
}

export type TrainingFocus =
  | { kind: 'empty' | 'unavailable' | 'complete'; row?: undefined }
  | { kind: 'resume'; row: AssignedRow & { record: TrainingRecord; template?: NamedWorkout } }
  | {
      kind: 'today' | 'next' | 'schedule' | 'reschedule';
      row: AssignedRow & { record?: undefined; template: NamedWorkout };
    };

export function clientTrainingFocus(input: {
  delivery?: { plans?: readonly Plan[]; templates?: readonly NamedWorkout[] } | null;
  schedule?: Record<string, Record<string, string>>;
  sessions?: readonly TrainingRecord[];
  today: string;
}): TrainingFocus;
