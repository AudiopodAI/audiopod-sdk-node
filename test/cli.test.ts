/** PLAT-4877: the CLI uploads local files and reads the id shapes create routes answer with. HTTP goes to a local server. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import type { AddressInfo } from 'node:net';

import { main } from '../src/cli';

const SRT = '1\n00:00:00,000 --> 00:00:01,000\nCafé\n';

async function withServer(run: (baseUrl: string, hits: string[], bodies: string[]) => Promise<void>) {
  const hits: string[] = [];
  const bodies: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    let body = '';
    req.on('data', (chunk) => (body += chunk)).on('end', () => {
      bodies.push(body);
      if (req.url!.endsWith('/transcript?format=srt')) {
        res.setHeader('Content-Type', 'text/srt');
        res.end(SRT);
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      const id = req.url!.startsWith('/api/v1/music/text2music') ? { job: { id: 7 } } : { job_id: 7 };
      res.end(JSON.stringify({ ...id, status: 'COMPLETED', output_url: `http://${req.headers.host}/out.mp3` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits, bodies);
  } finally {
    server.close();
  }
}

test('transcribe and stems upload a local file; tts and music --out poll the created job', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audiopod-cli-'));
  const file = path.join(dir, 'a.mp3');
  fs.writeFileSync(file, 'x');
  try {
    await withServer(async (baseUrl, hits) => {
      const global = ['--api-key', 'ap_test', '--base-url', baseUrl];
      await main(['transcribe', file, ...global]);
      await main(['stems', file, ...global]);
      await main(['tts', 'hi', '--out', path.join(dir, 'o.mp3'), ...global]);
      await main(['music', 'lofi', '--out', path.join(dir, 'm.mp3'), ...global]);
      assert.deepEqual(hits, [
        'POST /api/v1/transcription/transcribe-upload',
        'GET /api/v1/transcription/jobs/7',
        'GET /api/v1/transcription/jobs/7/transcript?format=txt',
        'POST /api/v1/stem-extraction/api/extract',
        'POST /api/v1/voice/voices/368/generate',
        'GET /api/v1/voice/tts-jobs/7/status',
        'GET /out.mp3',
        'POST /api/v1/music/text2music',
        'GET /api/v1/music/jobs/7/status',
        'GET /out.mp3',
      ]);
    });
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('transcribe waits and saves the requested format', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audiopod-cli-'));
  const out = path.join(dir, 'a.srt');
  try {
    await withServer(async (baseUrl, hits) => {
      const global = ['--api-key', 'ap_test', '--base-url', baseUrl];
      await main(['transcribe', 'https://example.com/a.mp3', '--format', 'srt', '--out', out, ...global]);
      assert.deepEqual(hits, [
        'POST /api/v1/transcription/transcribe',
        'GET /api/v1/transcription/jobs/7',
        'GET /api/v1/transcription/jobs/7/transcript?format=srt',
      ]);
      assert.equal(fs.readFileSync(out, 'utf8'), SRT);
    });
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('stems --mode sixteen sends mastering; an unknown mode exits before any request', async (t) => {
  await withServer(async (baseUrl, hits, bodies) => {
    const global = ['--api-key', 'ap_test', '--base-url', baseUrl];
    await main(['stems', 'https://example.com/a.mp3', '--mode', 'sixteen', ...global]);
    assert.match(bodies[0], /mastering/);

    const exit = t.mock.method(process, 'exit', () => {
      throw new Error('exit');
    });
    await assert.rejects(main(['stems', 'https://example.com/a.mp3', '--mode', 'seven', ...global]), /exit/);
    assert.equal(exit.mock.calls[0].arguments[0], 2);
    assert.equal(hits.length, 1);
  });
});
