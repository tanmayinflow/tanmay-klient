import type { ReactElement, ReactNode } from 'react';

interface PlanReference {
  id: string;
  cz?: string;
  en?: string;
}

export function ClientPlanResponses(props: {
  owner: string | null;
  revision?: number | null;
  request: (path: string, init: RequestInit) => Promise<Response>;
  account: {
    isCurrent(owner: string): boolean;
    subscribe(listener: () => void): () => void;
  };
  storedOwner: () => string | null | undefined;
  t: {
    text: string;
    textSec: string;
    borderSoft: string;
    accent: string;
    accentInk?: string;
  };
  children: (renderAnswer: (plan: PlanReference) => ReactNode) => ReactNode;
}): ReactElement;
