/** PLAT-4877: the CLI uploads local files and reads the id shapes create routes answer with. HTTP goes to a local server. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import type { AddressInfo } from 'node:net';

import { main } from '../src/cli';

async function withServer(run: (baseUrl: string, hits: string[]) => Promise<void>) {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    req.resume().on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      const id = req.url!.startsWith('/api/v1/music/text2music') ? { job: { id: 7 } } : { job_id: 7 };
      res.end(JSON.stringify({ ...id, status: 'COMPLETED', output_url: `http://${req.headers.host}/out.mp3` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits);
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
