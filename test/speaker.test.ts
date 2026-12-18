/**
 * PLAT-4799: `POST /speaker/extract` reads the file or url from the form and
 * the speaker counts and overlap mode from the query string.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Speaker } from '../src/resources/speaker';

function makeResource(job: any = { id: 9, status: 'PENDING' }) {
  const calls: { via: string; endpoint: string; data?: any }[] = [];
  const record = (via: string) => async (endpoint: string, data?: any) => {
    calls.push({ via, endpoint, data });
    return job;
  };
  const client = { get: record('get'), postForm: record('postForm'), upload: record('upload') };
  return { speaker: new Speaker(client as any), calls };
}

const URL_JOB = { url: 'https://example.com/a.mp3' };

test('extract sends the url as a form field and the options as query', async () => {
  const { speaker, calls } = makeResource();
  await speaker.extract({ ...URL_JOB, numSpeakers: 3, minSpeakers: 2, maxSpeakers: 4, overlapMode: 'exclusive' });
  assert.deepEqual(calls, [
    {
      via: 'postForm',
      endpoint: '/api/v1/speaker/extract?num_speakers=3&min_speakers=2&max_speakers=4&overlap_mode=exclusive',
      data: URL_JOB,
    },
  ]);
});

test('extract omits options that are not set', async () => {
  const { speaker, calls } = makeResource();
  await speaker.extract({ file: './a.mp3' });
  await speaker.extract({ file: './a.mp3', numSpeakers: 2 });
  assert.deepEqual(calls, [
    { via: 'upload', endpoint: '/api/v1/speaker/extract', data: './a.mp3' },
    { via: 'upload', endpoint: '/api/v1/speaker/extract?num_speakers=2', data: './a.mp3' },
  ]);
});

test('extract without a file or url rejects before any request', async () => {
  const { speaker, calls } = makeResource();
  await assert.rejects(() => speaker.extract({ numSpeakers: 2 }), /Either file or url/);
  assert.equal(calls.length, 0);
});

test('a failed job throws with the server reason', async () => {
  const { speaker, calls } = makeResource({ id: 9, status: 'FAILED', error: 'No speakers detected' });
  await assert.rejects(() => speaker.waitForCompletion(9), /No speakers detected/);
  assert.equal(calls[0].endpoint, '/api/v1/speaker/jobs/9');
});
