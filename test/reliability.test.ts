/**
 * Request reliability (PLAT-4805): an Idempotency-Key on every POST reused
 * across retries, retries only where a resend is safe, a connect timeout, and
 * polling that honours `poll_after_seconds` and survives a lost poll.
 *
 * HTTP is mocked with an axios adapter on the real client (so the interceptors
 * run); resource-level tests use a fake client. Back-off sleeps are stubbed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';

import AudioPod from '../src/client';
import { Music } from '../src/resources/music';
import { StemExtraction } from '../src/resources/stems';
import { APIError, AudioPodError } from '../src/errors';
import { pollDelayMs } from '../src/http';

type Outcome = number | 'network';

/** A client whose transport answers with `outcomes` in order (status code or a network error). */
function makeClient(outcomes: Outcome[], options: { maxRetries?: number } = {}) {
  const client = new AudioPod({ apiKey: 'ap_test', ...options });
  const sent: InternalAxiosRequestConfig[] = [];
  const sleeps: number[] = [];
  client._sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  (client as any)._axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    sent.push({ ...config, headers: config.headers });
    const out = outcomes.shift() ?? 200;
    if (out === 'network') {
      throw new AxiosError('socket hang up', 'ECONNRESET', config);
    }
    const response = { data: { job: { id: 7 } }, status: out, statusText: '', headers: {}, config };
    if (out >= 400) {
      throw new AxiosError(`Request failed with status code ${out}`, 'ERR_BAD_RESPONSE', config, null, response);
    }
    return response;
  };
  const keys = () => sent.map((c) => c.headers.get('Idempotency-Key'));
  return { client, sent, sleeps, keys };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('music POST: key generated once and reused on every retry', async () => {
  const { client, sent, sleeps, keys } = makeClient([503, 'network', 200]);
  await client.music.create({ prompt: 'ambient' });
  assert.equal(sent.length, 3);
  assert.match(String(keys()[0]), UUID);
  assert.deepEqual(new Set(keys()).size, 1);
  assert.equal(sleeps.length, 2);
  assert.ok(sleeps[0] >= 1000 && sleeps[0] < 1500 && sleeps[1] >= 3000 && sleeps[1] < 3500);
});

test('each call gets its own key', async () => {
  const { client, keys } = makeClient([200, 200]);
  await client.music.create({ prompt: 'a' });
  await client.music.create({ prompt: 'b' });
  assert.notEqual(keys()[0], keys()[1]);
});

test('caller-supplied idempotencyKey is sent and reused', async () => {
  const { client, keys } = makeClient([504, 200]);
  await client.music.create({ prompt: 'ambient', idempotencyKey: 'my-key' });
  assert.deepEqual(keys(), ['my-key', 'my-key']);
});

test('POST to a route that does not dedupe is never retried (key still sent)', async () => {
  const { client, sent, keys } = makeClient([503, 200]);
  await assert.rejects(
    () => client.post('/api/v1/denoiser/denoise', {}),
    (err: unknown) => err instanceof APIError && err.statusCode === 503,
  );
  assert.equal(sent.length, 1);
  assert.match(String(keys()[0]), UUID);
});

test('POST network error on a non-dedupe route is not retried', async () => {
  const { client, sent } = makeClient(['network', 200]);
  await assert.rejects(() => client.post('/api/v1/stem-extraction/extract', {}));
  assert.equal(sent.length, 1);
});

test('GET retried twice on network errors, then gives up', async () => {
  const { client, sent } = makeClient(['network', 'network', 'network']);
  await assert.rejects(() => client.get('/api/v1/transcription/jobs/1'), APIError);
  assert.equal(sent.length, 3);
  assert.equal(sent[0].headers.get('Idempotency-Key'), undefined);
});

test('4xx is never retried', async () => {
  const { client, sent } = makeClient([422, 200]);
  await assert.rejects(() => client.get('/api/v1/music/jobs/1/status'), APIError);
  assert.equal(sent.length, 1);
});

test('maxRetries: 0 turns retries off', async () => {
  const { client, sent } = makeClient([503, 200], { maxRetries: 0 });
  await assert.rejects(() => client.get('/api/v1/music/jobs/1/status'), APIError);
  assert.equal(sent.length, 1);
});

test('connect timeout gives up on a connection that never opens', async () => {
  // 10.255.255.1 is unroutable: the TCP handshake never completes.
  const client = new AudioPod({ apiKey: 'ap_test', baseUrl: 'http://10.255.255.1', connectTimeout: 200, maxRetries: 0 });
  const start = Date.now();
  await assert.rejects(() => client.get('/x'), APIError);
  assert.ok(Date.now() - start < 3000);
});

// --- polling ---------------------------------------------------------------

function fakeMusic(...outcomes: unknown[]) {
  const calls: string[] = [];
  const fakeClient = {
    async get(endpoint: string) {
      calls.push(endpoint);
      const out = outcomes.shift();
      if (out instanceof Error) throw out;
      return out;
    },
    async post() {
      return { job: { id: 42 } };
    },
  };
  return { music: new Music(fakeClient as any), calls };
}

test('generate polls the returned job id and honours poll_after_seconds', async () => {
  const { music, calls } = fakeMusic(
    { id: 42, status: 'PROCESSING', poll_after_seconds: 0.01 },
    { id: 42, status: 'COMPLETED' },
  );
  const start = Date.now();
  const job = await music.generate({ prompt: 'x' });
  assert.equal(job.status, 'COMPLETED');
  assert.deepEqual(calls, ['/api/v1/music/jobs/42/status', '/api/v1/music/jobs/42/status']);
  assert.ok(Date.now() - start < 1000, 'slept the 5 s default instead of the hint');
});

test('waitForV3Job survives a transient poll error and honours the hint', async () => {
  const { music } = fakeMusic(
    new APIError('Service Unavailable', 503),
    new APIError('socket hang up'),
    { job_id: 9, status: 'PROCESSING', poll_after_seconds: 0.01 },
    { job_id: 9, status: 'COMPLETED' },
  );
  const job = await music.waitForV3Job(9, { pollInterval: 1 });
  assert.equal(job.status, 'COMPLETED');
});

test('waitForV3Job still fails fast on a real error', async () => {
  const { music } = fakeMusic(new APIError('Not found', 404));
  await assert.rejects(() => music.waitForV3Job(9, { pollInterval: 1 }), (err: unknown) => {
    return err instanceof APIError && err.statusCode === 404;
  });
});

test('pollDelayMs ignores missing or bad hints', () => {
  assert.equal(pollDelayMs({ poll_after_seconds: 2 }, 5000), 2000);
  assert.equal(pollDelayMs({ poll_after_seconds: null }, 5000), 5000);
  assert.equal(pollDelayMs({ poll_after_seconds: 0 }, 5000), 5000);
  assert.equal(pollDelayMs(undefined, 5000), 5000);
});

// --- unserved routes ---------------------------------------------------------

test('client.video rejects with a clear deprecation error', async () => {
  const client = new AudioPod({ apiKey: 'ap_test' });
  await assert.rejects(() => client.video.createKaraoke({} as any), (err: unknown) => {
    return err instanceof AudioPodError && /deprecated/.test(err.message);
  });
});

test('stems.get uses the served status route', async () => {
  const calls: string[] = [];
  const stems = new StemExtraction({ get: async (e: string) => (calls.push(e), {}) } as any);
  await stems.get(5);
  assert.deepEqual(calls, ['/api/v1/stem-extraction/status/5']);
});
