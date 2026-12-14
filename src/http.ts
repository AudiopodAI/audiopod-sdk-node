/**
 * Retry and polling rules shared by the client and resources (PLAT-4805).
 */

import * as http from 'http';
import * as https from 'https';
import { APIError } from './errors';

export const DEFAULT_CONNECT_TIMEOUT = 10000;
export const RETRY_STATUSES = [502, 503, 504];
export const RETRY_DELAYS_MS = [1000, 3000];

/**
 * POST routes whose server dedupes on `Idempotency-Key`. Every POST carries a
 * key, but only these are retried after a timeout or 502/503/504: on a route
 * that ignores the key a retry could start (and charge for) a second job. Add a
 * prefix here as the backend rolls the header out route by route.
 */
export const IDEMPOTENT_POST_PREFIXES = ['/api/v1/music/'];

/** Whether a failed request may be sent again. */
export function isRetryableRequest(method: string | undefined, url: string | undefined): boolean {
  const m = (method ?? 'get').toLowerCase();
  if (m === 'get') return true;
  return m === 'post' && IDEMPOTENT_POST_PREFIXES.some((p) => (url ?? '').startsWith(p));
}

/** Back-off before retry number `attempt` (1-based), with jitter. */
export function retryDelayMs(attempt: number): number {
  return RETRY_DELAYS_MS[attempt - 1] + Math.random() * 500;
}

/** A network failure (no HTTP status) or 502/503/504: poll again, not a job failure. */
export function isTransient(err: unknown): boolean {
  return (
    err instanceof APIError &&
    (err.statusCode === undefined || RETRY_STATUSES.includes(err.statusCode))
  );
}

/** The server's `poll_after_seconds` hint in ms when present, else `defaultMs`. */
export function pollDelayMs(job: unknown, defaultMs: number): number {
  const after = (job as { poll_after_seconds?: unknown } | null | undefined)?.poll_after_seconds;
  return typeof after === 'number' && after > 0 ? after * 1000 : defaultMs;
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** An agent that gives up when the TCP connection takes longer than `ms`. */
export function withConnectTimeout<A extends http.Agent | https.Agent>(agent: A, ms: number): A {
  const create = (agent as any).createConnection.bind(agent);
  (agent as any).createConnection = (...args: unknown[]) => {
    const socket = create(...args);
    const timer = setTimeout(() => {
      const err: NodeJS.ErrnoException = new Error(`Connection timed out after ${ms} ms`);
      err.code = 'ETIMEDOUT';
      socket.destroy(err);
    }, ms);
    timer.unref?.();
    socket.once('connect', () => clearTimeout(timer));
    socket.once('close', () => clearTimeout(timer));
    return socket;
  };
  return agent;
}
