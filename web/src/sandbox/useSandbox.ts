import { useEffect, useState } from 'react';
import { SandboxHost, type SandboxHostOptions } from './SandboxHost';

/** One SandboxHost per component instance (one per `<Stage>`), disposed on unmount. */
export function useSandbox(options?: SandboxHostOptions): SandboxHost {
  const [host] = useState(() => new SandboxHost(options));
  useEffect(() => () => host.dispose(), [host]);
  return host;
}
