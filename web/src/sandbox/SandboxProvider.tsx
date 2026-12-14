import { createContext, useContext, useRef, type ReactNode } from 'react';
import type { SandboxHost } from './SandboxHost';
import { useSandbox } from './useSandbox';

const SandboxContext = createContext<SandboxHost | null>(null);

export interface SandboxProviderProps {
  /** Called when the status of any code/tixy item below changes (deduped). Report it to the server from here. */
  onStatus?: (id: string, status: string) => void;
  children: ReactNode;
}

/** One sandbox worker for everything below (one per `<Stage>`). */
export function SandboxProvider({ onStatus, children }: SandboxProviderProps) {
  const cb = useRef(onStatus);
  cb.current = onStatus;
  const host = useSandbox({ onStatus: (id, s) => cb.current?.(id, s) });
  return <SandboxContext.Provider value={host}>{children}</SandboxContext.Provider>;
}

/** The host of the nearest `<SandboxProvider>`, or null. */
export function useSandboxHost(): SandboxHost | null {
  return useContext(SandboxContext);
}
