import {
  CameraPreset,
  PngTuberSettings,
  StageSettings,
  StudioMode,
  TrackingFrame,
  TrackingSettings,
  TrackingSourceMode,
  Vtuber2dSettings,
} from '../types/vtuber';

const CHANNEL_NAME = 'veil_obs_sync_v1';

export interface ObsStateSnapshot {
  studioMode: StudioMode;
  activeAvatarId: string | null;
  trackingMode: TrackingSourceMode;
  trackingSettings: TrackingSettings;
  stageSettings: StageSettings;
  vtuber2dSettings: Vtuber2dSettings;
  pngSettings: PngTuberSettings;
  manualExpressions: Record<string, number>;
  obsTransparent: boolean;
  assetsVersion: number;
}

export type ObsSyncMessage =
  | { type: 'obs-hello' }
  | { type: 'state'; payload: ObsStateSnapshot }
  | { type: 'frame'; payload: TrackingFrame }
  | { type: 'camera-preset'; payload: { preset: CameraPreset; nonce: number } };

export function createObsBroadcastChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
}
