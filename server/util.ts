import os from 'node:os';
import type { Request } from 'express';
import { PUBLIC_URL } from './config';

/** Addresses of this computer that a phone on the same Wi-Fi can open (no Docker, VM or VPN interfaces). */
export function lanAddresses(): string[] {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|vbox|utun|tun|tap|wg|tailscale|zt|podman|cni)/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address);
}

export const isLocalhost = (url: string) => /^https?:\/\/(localhost|127\.|\[::1\])/i.test(url);

/**
 * Public base URL without trailing slash, for the QR code: PUBLIC_URL, else the address of the request (honours trust
 * proxy). Phones cannot open localhost, so a wall opened by it gets this computer's network IP instead.
 */
export function publicUrl(req: Request): string {
  if (PUBLIC_URL) return PUBLIC_URL;
  const url = `${req.protocol}://${req.get('host')}`;
  const ip = isLocalhost(url) ? lanAddresses()[0] : undefined;
  return ip ? url.replace(/\/\/(\[::1\]|[^:/]+)/, `//${ip}`) : url;
}
