/**
 * PLAT-4877: `POST /media-converter/convert` takes form fields (file |
 * input_url, output_format, ...) and is polled on its own job route.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MediaConverter } from '../src/resources/media-converter';
import AudioPod from '../src/client';

const CONVERT = '/api/v1/media-converter/convert';
const JOB = '/api/v1/media-converter/jobs/5';

/** A real client whose transport records each request and answers with `bodies` in order. */
function makeClient(...bodies: any[]) {
  const client = new AudioPod({ apiKey: 'ap_test' });
  const sent: { method?: string; url?: string; body: string }[] = [];
  (client as any)._axios.defaults.adapter = async (config: any) => {
    const body = config.data?.getBuffer ? config.data.getBuffer().toString() : '';
    sent.push({ method: config.method, url: config.url, body });
    return { data: bodies.shift(), status: 200, statusText: '', headers: {}, config };
  };
  return { client, sent };
}

const fieldNames = (body: string) => [...body.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);

test('convert by url sends only the set form fields and waits', async () => {
  const done = { id: 5, status: 'COMPLETED', output_format: 'mp3', download_url: 'https://x/o.mp3' };
  const { client, sent } = makeClient({ id: 5, status: 'PENDING' }, done);
  const job = await client.mediaConverter.convert({
    url: 'https://example.com/a.mov',
    outputFormat: 'mp3',
    endTime: 30,
  });
  assert.deepEqual(job, done);
  assert.deepEqual(sent.map((s) => [s.method, s.url]), [['post', CONVERT], ['get', JOB]]);
  assert.deepEqual(fieldNames(sent[0].body).sort(), ['end_time', 'input_url', 'output_format']);
});

test('convert uploads a local file', async () => {
  const calls: any[][] = [];
  const client = {
    upload: async (...args: any[]) => (calls.push(args), { id: 5 }),
    get: async () => ({ id: 5, status: 'COMPLETED' }),
  };
  await new MediaConverter(client as any).convert({ file: './a.wav', outputFormat: 'flac' });
  assert.deepEqual(calls[0].slice(0, 3), [CONVERT, './a.wav', 'file']);
  assert.equal(calls[0][3].output_format, 'flac');
});

test('a failed conversion throws the server reason', async () => {
  const { client } = makeClient({ id: 5 }, { id: 5, status: 'FAILED', error_message: 'Unreadable file' });
  await assert.rejects(
    () => client.mediaConverter.convert({ url: 'https://example.com/a.mov', outputFormat: 'mp3' }),
    /Unreadable file/,
  );
});

test('convert needs exactly one of file and url', async () => {
  const { client, sent } = makeClient();
  await assert.rejects(() => client.mediaConverter.convert({ outputFormat: 'mp3' }), /either file or url/);
  assert.equal(sent.length, 0);
});
