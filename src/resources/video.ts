/**
 * Video Service - deprecated.
 *
 * The `/api/v2/video` routes these methods called are not served by the API,
 * so every call failed with a 404 (PLAT-4805). The methods now reject with a
 * clear error instead.
 */

import type AudioPod from "../client";
import { AudioPodError } from "../errors";

export type VideoType = "karaoke" | "music_video" | "lyric_video";
export type AspectRatio = "16:9" | "9:16" | "1:1";
export type SceneGeneration = "flux" | "veo3" | "static";
export type AnimationStyle =
  | "typewriter"
  | "fade-word"
  | "slide-up"
  | "bounce"
  | "wave"
  | "zoom";

export interface KaraokeOptions {
  audioUrl?: string;
  aspectRatio?: AspectRatio;
  sceneGeneration?: SceneGeneration;
  keyShift?: number;
  style?: Record<string, unknown>;
  webhookUrl?: string;
}

export interface MusicVideoOptions {
  audioUrl?: string;
  musicJobId?: string;
  aspectRatio?: AspectRatio;
  sceneGeneration?: SceneGeneration;
  sceneCount?: number;
  includeLyrics?: boolean;
  style?: Record<string, unknown>;
  webhookUrl?: string;
}

export interface LyricVideoOptions {
  audioUrl?: string;
  lyrics?: string;
  aspectRatio?: AspectRatio;
  animationStyle?: AnimationStyle;
  backgroundColor?: string;
  accentColor?: string;
  particlesEnabled?: boolean;
  backgroundImageUrl?: string;
  webhookUrl?: string;
}

export interface VideoJob {
  id: string;
  type: VideoType;
  status: string;
  progress: number;
  currentStep: string;
  createdAt: number;
  updatedAt: number;
  etaSeconds?: number;
  error?: string;
}

export interface VideoDownload {
  id: string;
  status: "completed";
  videoUrl: string;
  instrumentalUrl?: string;
  subtitleUrl?: string;
  thumbnailUrl?: string;
  durationSeconds: number;
  fileSizeBytes: number;
  expiresAt: number;
}


const GONE = "client.video is deprecated: the API does not serve /api/v2/video.";

/** @deprecated The API does not serve these routes; every method rejects. */
export class VideoResource {
  constructor(private client: AudioPod) {}

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async createKaraoke(_options: KaraokeOptions): Promise<VideoJob> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async createMusicVideo(_options: MusicVideoOptions): Promise<VideoJob> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async createLyricVideo(_options: LyricVideoOptions): Promise<VideoJob> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async getJob(_jobId: string): Promise<VideoJob> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async getDownload(_jobId: string): Promise<VideoDownload> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async deleteJob(_jobId: string): Promise<{ deleted: boolean }> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async listJobs(_options?: {
    type?: VideoType;
    limit?: number;
    offset?: number;
  }): Promise<{ jobs: VideoJob[]; total: number }> {
    throw new AudioPodError(GONE);
  }

  /** @deprecated Rejects: the API does not serve `/api/v2/video`. */
  async waitForCompletion(
    _jobId: string,
    _options?: { timeout?: number; pollInterval?: number }
  ): Promise<VideoDownload> {
    throw new AudioPodError(GONE);
  }
}
