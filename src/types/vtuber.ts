export type StudioMode = '3d' | '2d' | 'png';

export type DockTab = 'studio' | 'look' | 'advanced';

export type AdvancedSection = 'tuning' | 'bridge';

export type TrackingSourceMode = 'idle' | 'webcam' | 'demo' | 'bridge';

export type CameraPreset = 'face' | 'bust' | 'full';

export type StageBackdrop = 'canvas' | 'grid' | 'transparent' | 'chroma-green' | 'chroma-blue';

export type LightingPreset = 'studio' | 'editorial' | 'high-contrast' | 'flat';

export type Vtuber2dLayerKey =
  | 'backHair'
  | 'body'
  | 'head'
  | 'eyesOpen'
  | 'eyesClosed'
  | 'mouthClosed'
  | 'mouthOpen'
  | 'frontHair';

export interface SpriteAsset {
  url: string;
  name: string;
}

export type Vtuber2dLayers = Record<Vtuber2dLayerKey, SpriteAsset | null>;

export interface Vtuber2dSettings {
  parallaxDepth: number;
  handTracking: boolean;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export type PngTuberSlotKey = 'idle' | 'talking' | 'blink' | 'talkingBlink';

export type PngTuberSprites = Record<PngTuberSlotKey, SpriteAsset | null>;

export interface PngTuberSettings {
  micThreshold: number;
  bounceHeight: number;
  squashAmount: number;
  talkScale: number;
  dimWhenSilent: boolean;
  reactToCamMouth: boolean;
  reactToCamBlink: boolean;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface LoadedAvatarEntry {
  id: string;
  name: string;
  author: string;
  version: string;
  kind: 'vrm';
  fileName: string;
  boneCount: number;
  expressionNames: string[];
  objectUrl?: string;
}

export interface FingerCurlState {
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  little: number;
}

export interface HandTrackingPose {
  detected: boolean;
  wristPosition: { x: number; y: number; z: number };
  wristRotation: { x: number; y: number; z: number };
  curls: FingerCurlState;
  spread: number;
}

export interface ArmPoseAngles {
  detected: boolean;
  shoulderLift: number;
  upperPitch: number;
  upperYaw: number;
  upperRoll: number;
  lowerYaw: number;
  lowerRoll: number;
}

export interface LegPoseAngles {
  detected: boolean;
  upperPitch: number; // + = kick backward, - = lift leg forward
  upperYaw: number;
  upperRoll: number; // outward spread magnitude (>=0 for outward)
  kneeBend: number; // >=0 natural backward knee bend
  footPitch: number; // + = toe point down, - = toe lift up
  footRoll: number;
}

export interface BodyTrackingPose {
  detected: boolean;
  hipOffset: { x: number; y: number };
  spine: { pitch: number; yaw: number; roll: number };
  chest: { pitch: number; yaw: number; roll: number };
  leftArm: ArmPoseAngles;
  rightArm: ArmPoseAngles;
  leftLeg: LegPoseAngles;
  rightLeg: LegPoseAngles;
}

export interface TrackingFrame {
  timestamp: number;
  faceDetected: boolean;
  micActive: boolean;
  headRotation: { pitch: number; yaw: number; roll: number };
  eyeLook: { x: number; y: number };
  blinkLeft: number;
  blinkRight: number;
  mouth: {
    aa: number;
    ih: number;
    ou: number;
    ee: number;
    oh: number;
  };
  micMouth: {
    aa: number;
    ih: number;
    ou: number;
    ee: number;
    oh: number;
  };
  faceExpressions: {
    happy: number;
    angry: number;
    sad: number;
    surprised: number;
  };
  leftHand: HandTrackingPose;
  rightHand: HandTrackingPose;
  body: BodyTrackingPose;
}

export interface TrackingSettings {
  faceEnabled: boolean;
  handsEnabled: boolean;
  bodyEnabled: boolean;
  legsEnabled: boolean;
  micLipSyncEnabled: boolean;
  micGain: number;
  mirror: boolean;
  smoothing: number;
  headSensitivity: number;
  armRestAngle: number;
  autoBlink: boolean;
  breathing: boolean;
  cameraDisplayBlocked: boolean;
  cameraHardBlocked: boolean;
  tPoseIdle: boolean;
}

export interface StageSettings {
  backdrop: StageBackdrop;
  lighting: LightingPreset;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  showFloorGrid: boolean;
}

export interface BridgeState {
  url: string;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastError: string | null;
  packetsReceived: number;
  lastPacketAt: number | null;
}

export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = {
  faceEnabled: true,
  handsEnabled: true,
  bodyEnabled: true,
  legsEnabled: true,
  micLipSyncEnabled: false,
  micGain: 1.4,
  mirror: true,
  smoothing: 0.35,
  headSensitivity: 1.15,
  armRestAngle: 1.22,
  autoBlink: true,
  breathing: true,
  cameraDisplayBlocked: true,
  cameraHardBlocked: false,
  tPoseIdle: false,
};

export const DEFAULT_STAGE_SETTINGS: StageSettings = {
  backdrop: 'grid',
  lighting: 'studio',
  keyIntensity: 1.35,
  fillIntensity: 0.65,
  rimIntensity: 0.85,
  showFloorGrid: true,
};

export const DEFAULT_VTUBER_2D_LAYERS: Vtuber2dLayers = {
  backHair: null,
  body: null,
  head: null,
  eyesOpen: null,
  eyesClosed: null,
  mouthClosed: null,
  mouthOpen: null,
  frontHair: null,
};

export const DEFAULT_VTUBER_2D_SETTINGS: Vtuber2dSettings = {
  parallaxDepth: 1.0,
  handTracking: true,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

export const DEFAULT_PNGTUBER_SPRITES: PngTuberSprites = {
  idle: null,
  talking: null,
  blink: null,
  talkingBlink: null,
};

export const DEFAULT_PNGTUBER_SETTINGS: PngTuberSettings = {
  micThreshold: 0.14,
  bounceHeight: 22,
  squashAmount: 0.08,
  talkScale: 1.04,
  dimWhenSilent: false,
  reactToCamMouth: true,
  reactToCamBlink: true,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

export function createEmptyLegPose(): LegPoseAngles {
  return {
    detected: false,
    upperPitch: 0,
    upperYaw: 0,
    upperRoll: 0,
    kneeBend: 0,
    footPitch: 0,
    footRoll: 0,
  };
}

export function createEmptyArmPose(): ArmPoseAngles {
  return {
    detected: false,
    shoulderLift: 0,
    upperPitch: 0,
    upperYaw: 0,
    upperRoll: 0,
    lowerYaw: 0,
    lowerRoll: 0,
  };
}

export function createEmptyTrackingFrame(): TrackingFrame {
  return {
    timestamp: performance.now(),
    faceDetected: false,
    micActive: false,
    headRotation: { pitch: 0, yaw: 0, roll: 0 },
    eyeLook: { x: 0, y: 0 },
    blinkLeft: 0,
    blinkRight: 0,
    mouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    micMouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    faceExpressions: { happy: 0, angry: 0, sad: 0, surprised: 0 },
    leftHand: {
      detected: false,
      wristPosition: { x: 0, y: 0, z: 0 },
      wristRotation: { x: 0, y: 0, z: 0 },
      curls: { thumb: 0.15, index: 0.12, middle: 0.14, ring: 0.18, little: 0.22 },
      spread: 0.1,
    },
    rightHand: {
      detected: false,
      wristPosition: { x: 0, y: 0, z: 0 },
      wristRotation: { x: 0, y: 0, z: 0 },
      curls: { thumb: 0.15, index: 0.12, middle: 0.14, ring: 0.18, little: 0.22 },
      spread: 0.1,
    },
    body: {
      detected: false,
      hipOffset: { x: 0, y: 0 },
      spine: { pitch: 0, yaw: 0, roll: 0 },
      chest: { pitch: 0, yaw: 0, roll: 0 },
      leftArm: createEmptyArmPose(),
      rightArm: createEmptyArmPose(),
      leftLeg: createEmptyLegPose(),
      rightLeg: createEmptyLegPose(),
    },
  };
}
