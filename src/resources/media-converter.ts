/**
 * Media Converter Service - convert audio and video between formats
 */

import type AudioPod from '../client';
import { pollDelayMs } from '../http';
import type { MediaConvertParams, MediaConvertJob } from '../types';

const POLL_INTERVAL = 3000;
const DEFAULT_TIMEOUT = 900000; // 15 minutes

export class MediaConverter {
  constructor(private client: AudioPod) {}

  /**
   * Convert an audio or video file to another format and wait for the result.
   *
   * @example
   * ```typescript
   * const job = await client.mediaConverter.convert({ file: './clip.mov', outputFormat: 'mp3' });
   * console.log(job.download_url);
   * ```
   */
  async convert(params: MediaConvertParams): Promise<MediaConvertJob> {
    if (!params.file === !params.url) {
      throw new Error('Provide either file or url');
    }

    const endpoint = '/api/v1/media-converter/convert';
    const fields = {
      output_format: params.outputFormat,
      audio_quality: params.audioQuality,
      video_quality: params.videoQuality,
      start_time: params.startTime,
      end_time: params.endTime,
    };
    const job: MediaConvertJob = params.file
      ? await this.client.upload(endpoint, params.file, 'file', fields)
      : await this.client.postForm(endpoint, { input_url: params.url, ...fields });
    return this.waitForCompletion(job.id);
  }

  /**
   * Get a conversion job by ID
   */
  async get(jobId: number): Promise<MediaConvertJob> {
    return this.client.get(`/api/v1/media-converter/jobs/${jobId}`);
  }

  /**
   * Wait for a conversion to complete
   */
  async waitForCompletion(jobId: number, timeout: number = DEFAULT_TIMEOUT): Promise<MediaConvertJob> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      const job = await this.get(jobId);

      if (job.status === 'COMPLETED') {
        return job;
      }

      if (job.status === 'FAILED') {
        throw new Error(`Conversion failed: ${job.error_message || 'Unknown error'}`);
      }

      await new Promise((resolve) => setTimeout(resolve, pollDelayMs(job, POLL_INTERVAL)));
    }

    throw new Error(`Conversion timed out after ${timeout / 1000}s`);
  }
}
