/**
 * Speaker Service - Speaker Diarization & Separation
 */

import type AudioPod from '../client';
import { pollDelayMs } from '../http';
import type { SpeakerDiarizeParams, SpeakerExtractParams, SpeakerJob, PaginationParams } from '../types';

const POLL_INTERVAL = 3000;
const DEFAULT_TIMEOUT = 600000; // 10 minutes

export class Speaker {
  constructor(private client: AudioPod) {}

  /**
   * Create a speaker diarization job: who spoke when, no audio files. Use
   * {@link Speaker.extract} for one audio file per speaker.
   * 
   * @example
   * ```typescript
   * // Diarize from file
   * const job = await client.speaker.diarize({
   *   file: './meeting.mp3',
   *   numSpeakers: 3,
   * });
   * 
   * // Diarize from URL
   * const job = await client.speaker.diarize({
   *   url: 'https://youtube.com/watch?v=...',
   * });
   * ```
   */
  async diarize(params: SpeakerDiarizeParams): Promise<SpeakerJob> {
    // The API reads `url` from the form body and `num_speakers` from the query
    // string; a JSON body lost both (PLAT-3976).
    const endpoint =
      params.numSpeakers != null
        ? `/api/v1/speaker/diarize?num_speakers=${encodeURIComponent(params.numSpeakers)}`
        : '/api/v1/speaker/diarize';

    if (params.file) {
      return this.client.upload(endpoint, params.file, 'file');
    }

    if (params.url) {
      return this.client.postForm(endpoint, { url: params.url });
    }

    throw new Error('Either file or url must be provided');
  }

  /**
   * Split a recording into one audio file per speaker. Returns the job at
   * once; `waitForCompletion` returns it with its download links.
   *
   * @example
   * ```typescript
   * const job = await client.speaker.extract({ file: './interview.mp3', numSpeakers: 2 });
   * const done = await client.speaker.waitForCompletion(job.id);
   * for (const speaker of done.result?.speakers ?? []) {
   *   console.log(speaker.label, speaker.download_url);
   * }
   * ```
   */
  async extract(params: SpeakerExtractParams): Promise<SpeakerJob> {
    // As on diarize, the API reads the speaker counts from the query string.
    const query = new URLSearchParams();
    if (params.numSpeakers != null) query.set('num_speakers', String(params.numSpeakers));
    if (params.minSpeakers != null) query.set('min_speakers', String(params.minSpeakers));
    if (params.maxSpeakers != null) query.set('max_speakers', String(params.maxSpeakers));
    if (params.overlapMode != null) query.set('overlap_mode', params.overlapMode);
    const suffix = query.toString();
    const endpoint = `/api/v1/speaker/extract${suffix ? `?${suffix}` : ''}`;

    if (params.file) {
      return this.client.upload(endpoint, params.file, 'file');
    }

    if (params.url) {
      return this.client.postForm(endpoint, { url: params.url });
    }

    throw new Error('Either file or url must be provided');
  }

  /**
   * Get a speaker job by ID
   */
  async get(jobId: number): Promise<SpeakerJob> {
    return this.client.get(`/api/v1/speaker/jobs/${jobId}`);
  }

  /**
   * List speaker jobs
   */
  async list(params: PaginationParams & { status?: string; jobType?: string } = {}): Promise<SpeakerJob[]> {
    return this.client.get('/api/v1/speaker/jobs', {
      skip: params.skip ?? 0,
      limit: params.limit ?? 50,
      status: params.status,
      job_type: params.jobType,
    });
  }

  /**
   * Delete a speaker job
   */
  async delete(jobId: number): Promise<void> {
    await this.client.delete(`/api/v1/speaker/jobs/${jobId}`);
  }

  /**
   * Wait for speaker job to complete
   */
  async waitForCompletion(jobId: number, timeout: number = DEFAULT_TIMEOUT): Promise<SpeakerJob> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      const job = await this.get(jobId);

      if (job.status === 'COMPLETED') {
        return job;
      }

      if (job.status === 'FAILED') {
        throw new Error(`Speaker processing failed: ${job.error || job.error_message || 'Unknown error'}`);
      }

      await new Promise((resolve) => setTimeout(resolve, pollDelayMs(job, POLL_INTERVAL)));
    }

    throw new Error(`Speaker processing timed out after ${timeout / 1000}s`);
  }

  /**
   * Diarize and wait for completion
   */
  async identify(params: SpeakerDiarizeParams): Promise<SpeakerJob> {
    const job = await this.diarize(params);
    return this.waitForCompletion(job.id);
  }
}




