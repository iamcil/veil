import * as THREE from 'three';
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  NormalizedLandmark,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import {
  ArmPoseAngles,
  createEmptyArmPose,
  createEmptyLegPose,
  FingerCurlState,
  HandTrackingPose,
  LegPoseAngles,
  TrackingFrame,
} from '../types/vtuber';
import { addLog } from '../lib/logger';

interface WebCodecsVideoFrame {
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly format?: string | null;
  close(): void;
}

interface TrackProcessorConstructor {
  new (init: { track: MediaStreamTrack }): {
    readable: ReadableStream<WebCodecsVideoFrame>;
  };
}

const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const FACE_HOLD_MS = 260;
const HAND_HOLD_MS = 380;
const BODY_HOLD_MS = 340;

const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _headX = new THREE.Vector3();
const _headY = new THREE.Vector3();
const _headZ = new THREE.Vector3();
const _headMat = new THREE.Matrix4();

const _palmX = new THREE.Vector3();
const _palmY = new THREE.Vector3();
const _palmZ = new THREE.Vector3();
const _palmMat = new THREE.Matrix4();
const _palmEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const _downVec = new THREE.Vector3(0, -1, 0);
const _fwdVec = new THREE.Vector3(0, 0, 1);
const _leftArmRest = new THREE.Vector3(1, 0, 0);
const _rightArmRest = new THREE.Vector3(-1, 0, 0);
const _limbUpperDir = new THREE.Vector3();
const _limbLowerDir = new THREE.Vector3();
const _limbFootDir = new THREE.Vector3();
const _qUpper = new THREE.Quaternion();
const _qUpperInv = new THREE.Quaternion();
const _qLower = new THREE.Quaternion();
const _qLegChainInv = new THREE.Quaternion();
const _qFoot = new THREE.Quaternion();
const _limbEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _footKneeEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const POSE_PREVIEW_CONNECTIONS: Array<[number, number]> = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 31],
  [24, 26], [26, 28], [28, 32],
];

class OneEuroFilter {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;

  filter(value: number, timestampSec: number, minCutoff = 1.6, beta = 0.08, dCutoff = 1.0): number {
    if (this.xPrev === null) {
      this.xPrev = value;
      this.dxPrev = 0;
      this.tPrev = timestampSec;
      return value;
    }

    const dt = Math.max(1 / 120, Math.min(0.2, timestampSec - this.tPrev));
    this.tPrev = timestampSec;

    const alphaD = this.alpha(dt, dCutoff);
    const dx = (value - this.xPrev) / dt;
    const dxHat = alphaD * dx + (1 - alphaD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = minCutoff + beta * Math.abs(dxHat);
    const a = this.alpha(dt, cutoff);
    const xHat = a * value + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = 0;
  }

  private alpha(dt: number, cutoff: number): number {
    const tau = 1.0 / (2 * Math.PI * Math.max(0.01, cutoff));
    return 1.0 / (1.0 + tau / dt);
  }
}

class HandFilterBank {
  wx = new OneEuroFilter();
  wy = new OneEuroFilter();
  wz = new OneEuroFilter();
  rx = new OneEuroFilter();
  ry = new OneEuroFilter();
  rz = new OneEuroFilter();
  thumb = new OneEuroFilter();
  index = new OneEuroFilter();
  middle = new OneEuroFilter();
  ring = new OneEuroFilter();
  little = new OneEuroFilter();
  spread = new OneEuroFilter();

  filterPoseInto(
    pose: HandTrackingPose,
    out: HandTrackingPose,
    tSec: number,
    minCutoff: number,
    beta: number,
  ): void {
    out.detected = true;
    out.wristPosition.x = this.wx.filter(pose.wristPosition.x, tSec, minCutoff, beta);
    out.wristPosition.y = this.wy.filter(pose.wristPosition.y, tSec, minCutoff, beta);
    out.wristPosition.z = this.wz.filter(pose.wristPosition.z, tSec, minCutoff, beta);
    out.wristRotation.x = this.rx.filter(pose.wristRotation.x, tSec, minCutoff, beta);
    out.wristRotation.y = this.ry.filter(pose.wristRotation.y, tSec, minCutoff, beta);
    out.wristRotation.z = this.rz.filter(pose.wristRotation.z, tSec, minCutoff, beta);
    out.curls.thumb = this.thumb.filter(pose.curls.thumb, tSec, minCutoff * 1.3, beta);
    out.curls.index = this.index.filter(pose.curls.index, tSec, minCutoff * 1.4, beta);
    out.curls.middle = this.middle.filter(pose.curls.middle, tSec, minCutoff * 1.4, beta);
    out.curls.ring = this.ring.filter(pose.curls.ring, tSec, minCutoff * 1.4, beta);
    out.curls.little = this.little.filter(pose.curls.little, tSec, minCutoff * 1.4, beta);
    out.spread = this.spread.filter(pose.spread, tSec, minCutoff, beta * 0.5);
  }

  reset(): void {
    this.wx.reset();
    this.wy.reset();
    this.wz.reset();
    this.rx.reset();
    this.ry.reset();
    this.rz.reset();
    this.thumb.reset();
    this.index.reset();
    this.middle.reset();
    this.ring.reset();
    this.little.reset();
    this.spread.reset();
  }
}

class BodyFilterBank {
  hipX = new OneEuroFilter();
  hipY = new OneEuroFilter();
  spinePitch = new OneEuroFilter();
  spineYaw = new OneEuroFilter();
  spineRoll = new OneEuroFilter();
  lUpperPitch = new OneEuroFilter();
  lUpperYaw = new OneEuroFilter();
  lUpperRoll = new OneEuroFilter();
  lLowerYaw = new OneEuroFilter();
  lLowerRoll = new OneEuroFilter();
  rUpperPitch = new OneEuroFilter();
  rUpperYaw = new OneEuroFilter();
  rUpperRoll = new OneEuroFilter();
  rLowerYaw = new OneEuroFilter();
  rLowerRoll = new OneEuroFilter();
  lLegPitch = new OneEuroFilter();
  lLegYaw = new OneEuroFilter();
  lLegRoll = new OneEuroFilter();
  lKnee = new OneEuroFilter();
  lFootPitch = new OneEuroFilter();
  lFootRoll = new OneEuroFilter();
  rLegPitch = new OneEuroFilter();
  rLegYaw = new OneEuroFilter();
  rLegRoll = new OneEuroFilter();
  rKnee = new OneEuroFilter();
  rFootPitch = new OneEuroFilter();
  rFootRoll = new OneEuroFilter();

  reset(): void {
    this.hipX.reset();
    this.hipY.reset();
    this.spinePitch.reset();
    this.spineYaw.reset();
    this.spineRoll.reset();
    this.lUpperPitch.reset();
    this.lUpperYaw.reset();
    this.lUpperRoll.reset();
    this.lLowerYaw.reset();
    this.lLowerRoll.reset();
    this.rUpperPitch.reset();
    this.rUpperYaw.reset();
    this.rUpperRoll.reset();
    this.rLowerYaw.reset();
    this.rLowerRoll.reset();
    this.lLegPitch.reset();
    this.lLegYaw.reset();
    this.lLegRoll.reset();
    this.lKnee.reset();
    this.lFootPitch.reset();
    this.lFootRoll.reset();
    this.rLegPitch.reset();
    this.rLegYaw.reset();
    this.rLegRoll.reset();
    this.rKnee.reset();
    this.rFootPitch.reset();
    this.rFootRoll.reset();
  }
}

function computeFingerCurl(
  lm: Array<{ x: number; y: number; z: number }>,
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
): number {
  _vA.set(lm[pipIdx].x - lm[mcpIdx].x, lm[pipIdx].y - lm[mcpIdx].y, lm[pipIdx].z - lm[mcpIdx].z).normalize();
  _vB.set(lm[dipIdx].x - lm[pipIdx].x, lm[dipIdx].y - lm[pipIdx].y, lm[dipIdx].z - lm[pipIdx].z).normalize();
  _vC.set(lm[tipIdx].x - lm[dipIdx].x, lm[tipIdx].y - lm[dipIdx].y, lm[tipIdx].z - lm[dipIdx].z).normalize();

  const angle1 = Math.acos(THREE.MathUtils.clamp(_vA.dot(_vB), -1, 1));
  const angle2 = Math.acos(THREE.MathUtils.clamp(_vB.dot(_vC), -1, 1));
  const totalBend = angle1 + angle2;
  return THREE.MathUtils.clamp((totalBend - 0.18) / 2.25, 0, 1);
}

function solveHandPose(
  normLm: NormalizedLandmark[],
  worldLm: Array<{ x: number; y: number; z: number }>,
  isLeft: boolean,
  mirror: boolean,
): HandTrackingPose {
  const wrist = normLm[0];
  const mirrorX = mirror ? 1 - wrist.x : wrist.x;
  const wristX = (mirrorX - 0.5) * 2;
  const wristY = (0.5 - wrist.y) * 2;
  const wristZ = -wrist.z * 2;

  const curls: FingerCurlState = {
    thumb: computeFingerCurl(worldLm, 1, 2, 3, 4),
    index: computeFingerCurl(worldLm, 5, 6, 7, 8),
    middle: computeFingerCurl(worldLm, 9, 10, 11, 12),
    ring: computeFingerCurl(worldLm, 13, 14, 15, 16),
    little: computeFingerCurl(worldLm, 17, 18, 19, 20),
  };

  _vA.set(worldLm[8].x - worldLm[5].x, worldLm[8].y - worldLm[5].y, worldLm[8].z - worldLm[5].z).normalize();
  _vB.set(worldLm[20].x - worldLm[17].x, worldLm[20].y - worldLm[17].y, worldLm[20].z - worldLm[17].z).normalize();
  const spread = THREE.MathUtils.clamp(1 - _vA.dot(_vB), 0, 0.7);

  _vA.set(worldLm[5].x - worldLm[0].x, -(worldLm[5].y - worldLm[0].y), -(worldLm[5].z - worldLm[0].z));
  _vB.set(worldLm[17].x - worldLm[0].x, -(worldLm[17].y - worldLm[0].y), -(worldLm[17].z - worldLm[0].z));
  _vC.set(worldLm[9].x - worldLm[0].x, -(worldLm[9].y - worldLm[0].y), -(worldLm[9].z - worldLm[0].z));

  _palmY.copy(_vC).normalize();
  _palmX.subVectors(_vA, _vB).normalize();
  if (!isLeft) _palmX.negate();
  _palmZ.crossVectors(_palmX, _palmY).normalize();
  _palmX.crossVectors(_palmY, _palmZ).normalize();
  _palmMat.makeBasis(_palmX, _palmY, _palmZ);
  _palmEuler.setFromRotationMatrix(_palmMat, 'YXZ');

  return {
    detected: true,
    wristPosition: { x: wristX, y: wristY, z: wristZ },
    wristRotation: {
      x: THREE.MathUtils.clamp(_palmEuler.x * 0.55, -0.75, 0.75),
      y: THREE.MathUtils.clamp(_palmEuler.y * 0.45 * (mirror ? -1 : 1), -0.75, 0.75),
      z: THREE.MathUtils.clamp(_palmEuler.z * 0.5 * (mirror ? -1 : 1), -0.75, 0.75),
    },
    curls,
    spread,
  };
}

function solveHeadFromLandmarks(lm: NormalizedLandmark[], mirror: boolean) {
  const forehead = lm[10];
  const chin = lm[152];
  const rCheek = lm[234];
  const lCheek = lm[454];

  if (!forehead || !chin || !rCheek || !lCheek) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }

  _headX.set(lCheek.x - rCheek.x, -(lCheek.y - rCheek.y), -(lCheek.z - rCheek.z)).normalize();
  _headY.set(forehead.x - chin.x, -(forehead.y - chin.y), -(forehead.z - chin.z)).normalize();
  _headZ.crossVectors(_headX, _headY).normalize();
  _headX.crossVectors(_headY, _headZ).normalize();

  _headMat.makeBasis(_headX, _headY, _headZ);
  _euler.setFromRotationMatrix(_headMat, 'YXZ');

  const mirrorSign = mirror ? -1 : 1;
  return {
    pitch: THREE.MathUtils.clamp(_euler.x * 1.15, -0.65, 0.65),
    yaw: THREE.MathUtils.clamp(_euler.y * mirrorSign * 1.15, -0.85, 0.85),
    roll: THREE.MathUtils.clamp(_euler.z * mirrorSign, -0.6, 0.6),
  };
}

function isPoseLandmarkVisible(
  normLm: NormalizedLandmark | undefined,
  minVis = 0.52,
): boolean {
  if (!normLm) return false;
  const vis = normLm.visibility ?? 1;
  return vis >= minVis && normLm.y >= -0.08 && normLm.y <= 1.06;
}

function solvePoseArm(
  normLm: NormalizedLandmark[],
  worldLm: Array<{ x: number; y: number; z: number }>,
  shoulderIdx: number,
  elbowIdx: number,
  wristIdx: number,
  isAvatarLeft: boolean,
  mirror: boolean,
): ArmPoseAngles {
  if (
    !isPoseLandmarkVisible(normLm[shoulderIdx], 0.5) ||
    !isPoseLandmarkVisible(normLm[elbowIdx], 0.5) ||
    !isPoseLandmarkVisible(normLm[wristIdx], 0.45)
  ) {
    return createEmptyArmPose();
  }

  const xSign = mirror ? -1 : 1;
  const s = worldLm[shoulderIdx];
  const e = worldLm[elbowIdx];
  const w = worldLm[wristIdx];

  _limbUpperDir.set((e.x - s.x) * xSign, -(e.y - s.y), -(e.z - s.z));
  _limbLowerDir.set((w.x - e.x) * xSign, -(w.y - e.y), -(w.z - e.z));
  if (_limbUpperDir.lengthSq() < 1e-5 || _limbLowerDir.lengthSq() < 1e-5) {
    return createEmptyArmPose();
  }
  _limbUpperDir.normalize();
  _limbLowerDir.normalize();

  const restVec = isAvatarLeft ? _leftArmRest : _rightArmRest;
  _qUpper.setFromUnitVectors(restVec, _limbUpperDir);
  _limbEuler.setFromQuaternion(_qUpper, 'YXZ');

  const upperPitch = THREE.MathUtils.clamp(_limbEuler.x, -1.2, 1.2);
  const upperYaw = THREE.MathUtils.clamp(_limbEuler.y, -1.6, 1.6);
  const upperRoll = THREE.MathUtils.clamp(_limbEuler.z, -1.55, 1.55);

  _qUpperInv.copy(_qUpper).invert();
  _limbLowerDir.applyQuaternion(_qUpperInv).normalize();
  _qLower.setFromUnitVectors(restVec, _limbLowerDir);
  _limbEuler.setFromQuaternion(_qLower, 'YXZ');

  const shoulderLift = THREE.MathUtils.clamp(Math.max(0, _limbUpperDir.y + 0.35) * 0.28, 0, 0.25);

  return {
    detected: true,
    shoulderLift,
    upperPitch,
    upperYaw,
    upperRoll,
    lowerYaw: THREE.MathUtils.clamp(_limbEuler.y, -2.1, 2.1),
    lowerRoll: THREE.MathUtils.clamp(_limbEuler.z, -1.2, 1.2),
  };
}

function solvePoseLeg(
  normLm: NormalizedLandmark[],
  worldLm: Array<{ x: number; y: number; z: number }>,
  hipIdx: number,
  kneeIdx: number,
  ankleIdx: number,
  heelIdx: number,
  toeIdx: number,
  mirror: boolean,
): LegPoseAngles {
  if (
    !isPoseLandmarkVisible(normLm[hipIdx], 0.52) ||
    !isPoseLandmarkVisible(normLm[kneeIdx], 0.55) ||
    !isPoseLandmarkVisible(normLm[ankleIdx], 0.52)
  ) {
    return createEmptyLegPose();
  }

  const xSign = mirror ? -1 : 1;
  const h = worldLm[hipIdx];
  const k = worldLm[kneeIdx];
  const a = worldLm[ankleIdx];

  _limbUpperDir.set((k.x - h.x) * xSign, -(k.y - h.y), -(k.z - h.z));
  _limbLowerDir.set((a.x - k.x) * xSign, -(a.y - k.y), -(a.z - k.z));
  if (_limbUpperDir.lengthSq() < 1e-5 || _limbLowerDir.lengthSq() < 1e-5) {
    return createEmptyLegPose();
  }
  _limbUpperDir.normalize();
  _limbLowerDir.normalize();

  _qUpper.setFromUnitVectors(_downVec, _limbUpperDir);
  _limbEuler.setFromQuaternion(_qUpper, 'YXZ');

  const upperPitch = THREE.MathUtils.clamp(_limbEuler.x, -1.65, 0.95);
  const upperYaw = THREE.MathUtils.clamp(_limbEuler.y, -0.65, 0.65);
  const upperRoll = THREE.MathUtils.clamp(_limbEuler.z, -0.95, 0.95);

  // Transform shin into thigh space so knee bends cleanly along +X
  _qUpperInv.copy(_qUpper).invert();
  _limbLowerDir.applyQuaternion(_qUpperInv).normalize();
  _qLower.setFromUnitVectors(_downVec, _limbLowerDir);
  _limbEuler.setFromQuaternion(_qLower, 'YXZ');
  const kneeBend = THREE.MathUtils.clamp(_limbEuler.x, 0, 2.25);

  let footPitch = 0;
  let footRoll = 0;
  if (isPoseLandmarkVisible(normLm[toeIdx], 0.45)) {
    const base = isPoseLandmarkVisible(normLm[heelIdx], 0.45) ? worldLm[heelIdx] : a;
    const t = worldLm[toeIdx];
    _limbFootDir.set((t.x - base.x) * xSign, -(t.y - base.y), -(t.z - base.z));
    if (_limbFootDir.lengthSq() > 1e-5) {
      _limbFootDir.normalize();
      _footKneeEuler.set(kneeBend, 0, 0, 'YXZ');
      _qLower.setFromEuler(_footKneeEuler);
      _qLegChainInv.copy(_qUpper).multiply(_qLower).invert();
      _limbFootDir.applyQuaternion(_qLegChainInv).normalize();
      _qFoot.setFromUnitVectors(_fwdVec, _limbFootDir);
      _limbEuler.setFromQuaternion(_qFoot, 'YXZ');
      footPitch = THREE.MathUtils.clamp(_limbEuler.x, -0.65, 0.85);
      footRoll = THREE.MathUtils.clamp(_limbEuler.z, -0.4, 0.4);
    }
  }

  return {
    detected: true,
    upperPitch,
    upperYaw,
    upperRoll,
    kneeBend,
    footPitch,
    footRoll,
  };
}

export class WebcamTracker {
  private vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private faceLandmarker: FaceLandmarker | null = null;
  private handLandmarker: HandLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';
  private switchingDelegate = false;
  private zeroDetectionFrames = 0;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private lastTimestampMs = 0;
  private lastVideoTime = -1;
  private initialized = false;
  private loggedFirstFace = false;
  private loggedFirstHand = false;
  private loggedFirstBody = false;
  private liveFrameConfirmed = false;
  private frameReadbackOpaque = true;
  private initPromise: Promise<void> | null = null;
  private trackProbeStarted = false;
  private usingTrackProcessor = false;
  private trackProcessorStop: (() => void) | null = null;
  private bitmapProbeStarted = false;
  private usingBitmapFallback = false;
  private bitmapLoopStop: (() => void) | null = null;
  private imageCaptureProbeStarted = false;
  private usingImageCaptureFallback = false;
  private imageCaptureLoopStop: (() => void) | null = null;
  private webglProbeStarted = false;
  private usingWebglFallback = false;
  private glFrameCanvas: HTMLCanvasElement | null = null;
  private glFrameDraw: ((video: HTMLVideoElement, w: number, h: number) => boolean) | null = null;
  private glFrameDispose: (() => void) | null = null;
  private frameCanvas: HTMLCanvasElement | null = null;
  private frameCanvasReady = false;
  private frameCanvasUpdated = false;
  private workCanvas: HTMLCanvasElement | null = null;
  private loggedStaticCurrentTime = false;
  private stalledTicks = 0;
  private sameTimeTicks = 0;
  private probeCanvas: HTMLCanvasElement | null = null;

  // Adaptive inference scheduler & cached blendshape indices
  private frameIndex = 0;
  private avgDetectMs = 0;
  private blendshapeIndexMap = new Map<string, number>();
  private lastFaceLandmarks: NormalizedLandmark[] | null = null;
  private lastHandLandmarks: NormalizedLandmark[][] | null = null;
  private lastPoseLandmarks: NormalizedLandmark[] | null = null;

  // Calibration offset for neutral head pose
  private headOffset = { pitch: 0, yaw: 0, roll: 0 };
  private lastRawHead = { pitch: 0, yaw: 0, roll: 0 };

  // Dropout hysteresis timestamps
  private lastFaceDetectedAt = 0;
  private lastLeftHandAt = 0;
  private lastRightHandAt = 0;
  private lastBodyDetectedAt = 0;

  // Temporal One-Euro Filters
  private headPitchFilter = new OneEuroFilter();
  private headYawFilter = new OneEuroFilter();
  private headRollFilter = new OneEuroFilter();
  private blinkLFilter = new OneEuroFilter();
  private blinkRFilter = new OneEuroFilter();
  private mouthAaFilter = new OneEuroFilter();
  private mouthOhFilter = new OneEuroFilter();
  private mouthEeFilter = new OneEuroFilter();
  private mouthOuFilter = new OneEuroFilter();
  private leftHandFilters = new HandFilterBank();
  private rightHandFilters = new HandFilterBank();
  private bodyFilters = new BodyFilterBank();

  calibrateNeutralHead(): void {
    this.headOffset = { ...this.lastRawHead };
    addLog('info', 'Tracker', 'Calibrated neutral head center.');
  }

  resetCalibration(): void {
    this.headOffset = { pitch: 0, yaw: 0, roll: 0 };
    addLog('info', 'Tracker', 'Reset head calibration.');
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const cached = (window as unknown as { __veilSoftwareWebgl?: boolean }).__veilSoftwareWebgl;
      if (typeof cached === 'boolean') return cached;
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const rendererLabel = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      const sw = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererLabel);
      (window as unknown as { __veilSoftwareWebgl?: boolean }).__veilSoftwareWebgl = sw;
      return sw;
    } catch {
      return true;
    }
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
      }, ms);
      promise.then(
        (val) => {
          window.clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          window.clearTimeout(timer);
          reject(err);
        },
      );
    });
  }

  private async createLandmarkers(
    vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
    preferCpu: boolean,
    onProgress?: (msg: string) => void,
  ): Promise<{
    face: FaceLandmarker;
    hand: HandLandmarker;
    pose: PoseLandmarker;
    delegate: 'GPU' | 'CPU';
  }> {
    let anyCpu = preferCpu;
    const loadWithFallback = async <T>(
      label: string,
      progressLabel: string,
      factory: (delegate: 'GPU' | 'CPU') => Promise<T>,
    ): Promise<T> => {
      onProgress?.(progressLabel);
      if (preferCpu) {
        addLog('info', 'Tracker', `Loading ${label} (CPU delegate)...`);
        const res = await factory('CPU');
        addLog('success', 'Tracker', `${label} ready (CPU delegate).`);
        return res;
      }
      try {
        addLog('info', 'Tracker', `Loading ${label} (GPU delegate)...`);
        const res = await this.withTimeout(factory('GPU'), 15000, `${label} GPU init`);
        addLog('success', 'Tracker', `${label} ready (GPU delegate).`);
        return res;
      } catch (gpuErr) {
        anyCpu = true;
        addLog(
          'warn',
          'Tracker',
          `${label} GPU delegate failed, falling back to CPU.`,
          gpuErr instanceof Error ? gpuErr.message : String(gpuErr),
        );
        const res = await factory('CPU');
        addLog('success', 'Tracker', `${label} ready (CPU delegate).`);
        return res;
      }
    };

    // Initialize sequentially: MediaPipe VisionTaskRunner mutates global self.ModuleFactory
    // during WASM script loading, so concurrent Promise.all calls can race or stall WebKitGTK.
    const face = await loadWithFallback('FaceLandmarker', 'Loading face model...', (delegate) =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        runningMode: 'VIDEO',
        numFaces: 1,
      }),
    );

    const hand = await loadWithFallback('HandLandmarker', 'Loading hand model...', (delegate) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      }),
    );

    const pose = await loadWithFallback('PoseLandmarker', 'Loading body model...', (delegate) =>
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    );

    return { face, hand, pose, delegate: anyCpu ? 'CPU' : 'GPU' };
  }

  private async fallbackToCpuDelegate(): Promise<void> {
    if (this.switchingDelegate || this.activeDelegate === 'CPU' || !this.vision || !this.initialized) {
      return;
    }
    this.switchingDelegate = true;
    addLog(
      'warn',
      'Tracker',
      'GPU delegate produced no detections on live frames; switching MediaPipe to CPU delegate...',
    );
    try {
      const next = await this.createLandmarkers(this.vision, true);
      if (!this.initialized) {
        next.face.close();
        next.hand.close();
        next.pose.close();
        return;
      }
      const oldFace = this.faceLandmarker;
      const oldHand = this.handLandmarker;
      const oldPose = this.poseLandmarker;
      this.faceLandmarker = next.face;
      this.handLandmarker = next.hand;
      this.poseLandmarker = next.pose;
      this.activeDelegate = 'CPU';
      this.zeroDetectionFrames = 0;
      oldFace?.close();
      oldHand?.close();
      oldPose?.close();
      addLog('success', 'Tracker', 'Switched MediaPipe trackers to CPU delegate.');
    } catch (err) {
      addLog(
        'error',
        'Tracker',
        'Failed to switch MediaPipe to CPU delegate',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      this.switchingDelegate = false;
    }
  }

  async init(onProgress?: (msg: string) => void): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    const runInit = async () => {
      onProgress?.('Loading tracking runtime...');
      addLog('info', 'Tracker', 'Loading MediaPipe WASM fileset from /mediapipe/wasm...');
      let vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
      try {
        vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      } catch (localErr) {
        addLog(
          'warn',
          'Tracker',
          'Local MediaPipe WASM fileset failed, falling back to CDN...',
          localErr instanceof Error ? localErr.message : String(localErr),
        );
        vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm',
        );
      }
      this.vision = vision;
      addLog('success', 'Tracker', 'MediaPipe WASM runtime loaded.');

      const preferCpu = this.detectSoftwareWebGL();
      if (preferCpu) {
        addLog('info', 'Tracker', 'Software WebGL detected; using MediaPipe CPU delegate.');
      }

      const { face, hand, pose, delegate } = await this.createLandmarkers(
        vision,
        preferCpu,
        onProgress,
      );

      this.faceLandmarker = face;
      this.handLandmarker = hand;
      this.poseLandmarker = pose;
      this.activeDelegate = delegate;
      this.zeroDetectionFrames = 0;
      this.initialized = true;
    };

    this.initPromise = runInit();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  async startCamera(videoEl: HTMLVideoElement, deviceId?: string): Promise<void> {
    this.stopCamera();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'unknown';
    const secure = typeof window !== 'undefined' ? window.isSecureContext : false;
    const isLinux =
      typeof navigator !== 'undefined' && /linux/i.test(navigator.userAgent || '');

    try {
      const preDevices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = preDevices.filter((d) => d.kind === 'videoinput');
      const devSummary = videoInputs
        .map((d, idx) => `#${idx}:${d.label || 'unlabeled'}(${d.deviceId ? d.deviceId.slice(0, 8) : 'empty'})`)
        .join(', ');
      addLog(
        'info',
        'Camera',
        deviceId ? `Requesting camera device ${deviceId.slice(0, 8)}...` : 'Requesting default camera...',
        `origin=${origin}, secureContext=${secure}, videoInputs=${videoInputs.length} [${devSummary || 'none'}]`,
      );
    } catch (enumErr) {
      addLog(
        'info',
        'Camera',
        deviceId ? `Requesting camera device ${deviceId.slice(0, 8)}...` : 'Requesting default camera...',
        `origin=${origin}, secureContext=${secure}, pre-enum failed=${enumErr instanceof Error ? enumErr.message : String(enumErr)}`,
      );
    }

    const primaryVideoConstraints: MediaTrackConstraints | boolean = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
      : isLinux
        ? { width: { ideal: 640 }, height: { ideal: 480 } }
        : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' };

    const primaryConstraints: MediaStreamConstraints = {
      audio: false,
      video: primaryVideoConstraints,
    };

    const waitTimer = window.setTimeout(() => {
      addLog(
        'warn',
        'Camera',
        'Still waiting for getUserMedia() after 4s...',
        'WebKitGTK/GStreamer or PipeWire desktop portal may be stalled or waiting for device lock.',
      );
    }, 4000);

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
      } catch (primaryErr) {
        const errName = primaryErr instanceof Error ? primaryErr.name : 'UnknownError';
        const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        addLog(
          'warn',
          'Camera',
          `Primary getUserMedia constraints failed (${errName}), retrying minimal constraints...`,
          errMsg,
        );
        const fallbackConstraints: MediaStreamConstraints = {
          audio: false,
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
        };
        stream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
      }
    } catch (err) {
      window.clearTimeout(waitTimer);
      let videoInputsSummary: string;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        videoInputsSummary = `videoinputs=${videoInputs.length}`;
      } catch (enumErr) {
        videoInputsSummary = `enumerateDevices error=${enumErr instanceof Error ? enumErr.message : String(enumErr)}`;
      }
      const errName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : 'UnknownError';
      const errMsg = err instanceof Error ? err.message : String(err);
      addLog(
        'error',
        'Camera',
        `getUserMedia rejected (${errName})`,
        `${errMsg} | origin=${origin} | secureContext=${secure} | ${videoInputsSummary}`,
      );
      throw err;
    }
    window.clearTimeout(waitTimer);

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings?.();
    addLog(
      'info',
      'Camera',
      `getUserMedia resolved (${stream.getVideoTracks().length} video track(s))`,
      `label="${track?.label || 'unknown'}", readyState=${track?.readyState}, muted=${track?.muted}, enabled=${track?.enabled}, settings=${settings?.width ?? '?'}x${settings?.height ?? '?'}@${settings?.frameRate ?? '?'}`,
    );

    if (track) {
      track.onmute = () => addLog('warn', 'Camera', 'Video track muted by OS/pipeline.');
      track.onunmute = () => addLog('info', 'Camera', 'Video track unmuted.');
      track.onended = () => addLog('warn', 'Camera', 'Video track ended unexpectedly.');
    }

    this.stream = stream;
    this.video = videoEl;
    videoEl.srcObject = stream;

    addLog('info', 'Camera', 'Starting video playback...');
    const playTimer = window.setTimeout(() => {
      addLog(
        'warn',
        'Camera',
        'video.play() still pending after 4s...',
        `readyState=${videoEl.readyState}, networkState=${videoEl.networkState}, size=${videoEl.videoWidth}x${videoEl.videoHeight}`,
      );
    }, 4000);

    try {
      await videoEl.play();
    } finally {
      window.clearTimeout(playTimer);
    }

    addLog(
      'info',
      'Camera',
      'video.play() resolved',
      `readyState=${videoEl.readyState}, size=${videoEl.videoWidth}x${videoEl.videoHeight}, paused=${videoEl.paused}, currentTime=${videoEl.currentTime.toFixed(3)}`,
    );

    if (videoEl.videoWidth === 0) {
      await new Promise<void>((resolve) => {
        const onMeta = () => {
          videoEl.removeEventListener('loadedmetadata', onMeta);
          videoEl.removeEventListener('loadeddata', onMeta);
          resolve();
        };
        videoEl.addEventListener('loadedmetadata', onMeta);
        videoEl.addEventListener('loadeddata', onMeta);
        window.setTimeout(resolve, 1200);
      });
      if (videoEl.videoWidth === 0) {
        addLog(
          'warn',
          'Camera',
          'Video dimensions still 0x0 after metadata wait',
          `readyState=${videoEl.readyState}, trackState=${track?.readyState}, muted=${track?.muted}`,
        );
      }
    }

    this.loggedFirstFace = false;
    this.loggedFirstHand = false;
    this.loggedFirstBody = false;
    this.liveFrameConfirmed = false;
    this.frameReadbackOpaque = true;
    this.zeroDetectionFrames = 0;
    this.trackProbeStarted = false;
    this.usingTrackProcessor = false;
    this.bitmapProbeStarted = false;
    this.usingBitmapFallback = false;
    this.imageCaptureProbeStarted = false;
    this.usingImageCaptureFallback = false;
    this.webglProbeStarted = false;
    this.usingWebglFallback = false;
    this.frameCanvasReady = false;
    this.frameCanvasUpdated = false;
    this.loggedStaticCurrentTime = false;
    this.stalledTicks = 0;
    this.sameTimeTicks = 0;
    this.lastVideoTime = -1;
    this.resetFilters();

    addLog(
      'success',
      'Camera',
      `Camera active: ${track?.label || 'Video Input'} (${videoEl.videoWidth}×${videoEl.videoHeight})`,
    );
  }

  private resetFilters(): void {
    this.headPitchFilter.reset();
    this.headYawFilter.reset();
    this.headRollFilter.reset();
    this.blinkLFilter.reset();
    this.blinkRFilter.reset();
    this.mouthAaFilter.reset();
    this.mouthOhFilter.reset();
    this.mouthEeFilter.reset();
    this.mouthOuFilter.reset();
    this.leftHandFilters.reset();
    this.rightHandFilters.reset();
    this.bodyFilters.reset();
  }

  stopCamera(): void {
    this.trackProcessorStop?.();
    this.trackProcessorStop = null;
    this.bitmapLoopStop?.();
    this.bitmapLoopStop = null;
    this.imageCaptureLoopStop?.();
    this.imageCaptureLoopStop = null;
    this.glFrameDispose?.();
    this.glFrameDispose = null;
    this.glFrameDraw = null;
    this.glFrameCanvas = null;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      addLog('info', 'Camera', 'Camera stream stopped.');
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.lastVideoTime = -1;
    this.frameIndex = 0;
    this.avgDetectMs = 0;
    this.liveFrameConfirmed = false;
    this.frameReadbackOpaque = true;
    this.zeroDetectionFrames = 0;
    this.trackProbeStarted = false;
    this.usingTrackProcessor = false;
    this.bitmapProbeStarted = false;
    this.usingBitmapFallback = false;
    this.imageCaptureProbeStarted = false;
    this.usingImageCaptureFallback = false;
    this.webglProbeStarted = false;
    this.usingWebglFallback = false;
    this.frameCanvasReady = false;
    this.frameCanvasUpdated = false;
    this.loggedStaticCurrentTime = false;
    this.stalledTicks = 0;
    this.sameTimeTicks = 0;
    this.lastFaceLandmarks = null;
    this.lastHandLandmarks = null;
    this.lastPoseLandmarks = null;
    this.lastFaceDetectedAt = 0;
    this.lastLeftHandAt = 0;
    this.lastRightHandAt = 0;
    this.lastBodyDetectedAt = 0;
  }

  private sampleCanvasSource(source: CanvasImageSource): {
    minLuma: number;
    maxLuma: number;
    avgR: number;
    avgG: number;
    avgB: number;
    avgA: number;
  } | null {
    if (!this.probeCanvas) {
      this.probeCanvas = document.createElement('canvas');
      this.probeCanvas.width = 8;
      this.probeCanvas.height = 8;
    }
    const pCtx = this.probeCanvas.getContext('2d');
    if (!pCtx) return null;
    pCtx.clearRect(0, 0, 8, 8);
    pCtx.drawImage(source, 0, 0, 8, 8);
    const data = pCtx.getImageData(0, 0, 8, 8).data;
    let minLuma = 255;
    let maxLuma = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      sumR += r;
      sumG += g;
      sumB += b;
      sumA += a;
      const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
    }
    return {
      minLuma,
      maxLuma,
      avgR: Math.round(sumR / pixels),
      avgG: Math.round(sumG / pixels),
      avgB: Math.round(sumB / pixels),
      avgA: Math.round(sumA / pixels),
    };
  }

  private async probeOrSwitchTrackProcessor(): Promise<void> {
    if (this.trackProbeStarted || !this.stream) return;
    this.trackProbeStarted = true;

    const TrackProcessor = (
      window as unknown as { MediaStreamTrackProcessor?: TrackProcessorConstructor }
    ).MediaStreamTrackProcessor;
    if (!TrackProcessor) {
      addLog(
        'info',
        'Camera',
        'MediaStreamTrackProcessor unavailable in this WebView; continuing HTMLVideoElement probes.',
      );
      return;
    }

    const baseTrack = this.stream.getVideoTracks()[0];
    if (!baseTrack) return;

    let clonedTrack: MediaStreamTrack | null = null;
    let reader: ReadableStreamDefaultReader<WebCodecsVideoFrame> | null = null;
    let stopped = false;

    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      void reader?.cancel().catch(() => {});
      clonedTrack?.stop();
    };
    this.trackProcessorStop = cleanup;

    try {
      clonedTrack = baseTrack.clone();
      const processor = new TrackProcessor({ track: clonedTrack });
      reader = processor.readable.getReader();

      let checked = 0;
      let lastSummary = 'none';
      while (!stopped) {
        const { value: vf, done } = await reader.read();
        if (done || !vf) break;
        try {
          if (!this.usingTrackProcessor) {
            checked++;
            const stats = this.sampleCanvasSource(vf as unknown as CanvasImageSource);
            if (stats) {
              lastSummary = `rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA}) luma=${stats.minLuma}..${stats.maxLuma}, format=${vf.format ?? 'unknown'}, coded=${vf.codedWidth}×${vf.codedHeight}`;
              if (stats.maxLuma - stats.minLuma > 2 && stats.avgA >= 200) {
                this.usingTrackProcessor = true;
                this.frameReadbackOpaque = true;
                this.liveFrameConfirmed = true;
                addLog(
                  'success',
                  'Camera',
                  `WebCodecs VideoFrame live (${vf.displayWidth}×${vf.displayHeight}, format=${vf.format ?? 'unknown'}, luma ${stats.minLuma}..${stats.maxLuma}) — bypassing HTMLVideoElement compositing.`,
                );
              } else if (checked >= 12) {
                addLog(
                  'warn',
                  'Camera',
                  `WebCodecs VideoFrame also uniform across ${checked} frames`,
                  `${lastSummary} | Upstream GStreamer/PipeWire/libcamera source is producing flat pixels.`,
                );
                cleanup();
                break;
              }
            } else if (checked >= 12) {
              cleanup();
              break;
            }
          }

          if (this.usingTrackProcessor && !stopped) {
            const rawW = vf.displayWidth || vf.codedWidth || 640;
            const rawH = vf.displayHeight || vf.codedHeight || 480;
            const scale = Math.min(1, 640 / Math.max(1, rawW), 480 / Math.max(1, rawH));
            const w = Math.max(2, Math.round(rawW * scale));
            const h = Math.max(2, Math.round(rawH * scale));
            if (!this.frameCanvas) {
              this.frameCanvas = document.createElement('canvas');
            }
            if (this.frameCanvas.width !== w || this.frameCanvas.height !== h) {
              this.frameCanvas.width = w;
              this.frameCanvas.height = h;
            }
            const fCtx = this.frameCanvas.getContext('2d');
            if (fCtx) {
              fCtx.drawImage(vf as unknown as CanvasImageSource, 0, 0, w, h);
              this.frameCanvasReady = true;
              this.frameCanvasUpdated = true;
            }
          }
        } finally {
          vf.close();
        }
      }
    } catch (err) {
      addLog(
        'info',
        'Camera',
        'WebCodecs VideoFrame probe ended',
        err instanceof Error ? err.message : String(err),
      );
      cleanup();
    }
  }

  private async tryBitmapFallback(video: HTMLVideoElement): Promise<void> {
    if (this.bitmapProbeStarted || typeof createImageBitmap !== 'function') return;
    this.bitmapProbeStarted = true;

    let stopped = false;
    let timer = 0;
    const cleanup = () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
    this.bitmapLoopStop = cleanup;

    const testAndPump = async () => {
      if (stopped || !this.video || this.video !== video) return;
      try {
        const bmp = await createImageBitmap(video);
        try {
          const stats = this.sampleCanvasSource(bmp);
          if (stats && stats.avgA >= 200 && stats.maxLuma - stats.minLuma > 2) {
            if (!this.usingBitmapFallback) {
              this.usingBitmapFallback = true;
              this.frameReadbackOpaque = true;
              this.liveFrameConfirmed = true;
              addLog(
                'success',
                'Camera',
                `ImageBitmap fallback active (${bmp.width}×${bmp.height}, rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA})).`,
              );
            }
            const scale = Math.min(1, 640 / Math.max(1, bmp.width), 480 / Math.max(1, bmp.height));
            const tw = Math.max(2, Math.round(bmp.width * scale));
            const th = Math.max(2, Math.round(bmp.height * scale));
            if (!this.frameCanvas) {
              this.frameCanvas = document.createElement('canvas');
            }
            if (this.frameCanvas.width !== tw || this.frameCanvas.height !== th) {
              this.frameCanvas.width = tw;
              this.frameCanvas.height = th;
            }
            const fCtx = this.frameCanvas.getContext('2d');
            if (fCtx) {
              fCtx.drawImage(bmp, 0, 0, tw, th);
              this.frameCanvasReady = true;
              this.frameCanvasUpdated = true;
            }
          } else {
            cleanup();
            return;
          }
        } finally {
          bmp.close();
        }
      } catch {
        cleanup();
        return;
      }

      if (!stopped && this.usingBitmapFallback) {
        timer = window.setTimeout(() => {
          void testAndPump();
        }, 33);
      }
    };

    await testAndPump();
  }

  private async tryImageCaptureFallback(): Promise<void> {
    if (this.imageCaptureProbeStarted || !this.stream) return;
    this.imageCaptureProbeStarted = true;

    const ImageCaptureCtor = (
      window as unknown as {
        ImageCapture?: new (track: MediaStreamTrack) => { grabFrame(): Promise<ImageBitmap> };
      }
    ).ImageCapture;
    const track = this.stream.getVideoTracks()[0];
    if (!ImageCaptureCtor || !track) return;

    let stopped = false;
    let timer = 0;
    const cleanup = () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
    this.imageCaptureLoopStop = cleanup;

    try {
      const capture = new ImageCaptureCtor(track);
      const pump = async () => {
        if (stopped || !this.stream || this.usingTrackProcessor || this.usingBitmapFallback) {
          cleanup();
          return;
        }
        try {
          const bmp = await capture.grabFrame();
          try {
            const stats = this.sampleCanvasSource(bmp);
            if (stats && stats.avgA >= 200 && stats.maxLuma - stats.minLuma > 2) {
              if (!this.usingImageCaptureFallback) {
                this.usingImageCaptureFallback = true;
                this.frameReadbackOpaque = true;
                this.liveFrameConfirmed = true;
                addLog(
                  'success',
                  'Camera',
                  `ImageCapture.grabFrame() active (${bmp.width}×${bmp.height}, rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA})).`,
                );
              }
              const scale = Math.min(1, 640 / Math.max(1, bmp.width), 480 / Math.max(1, bmp.height));
              const tw = Math.max(2, Math.round(bmp.width * scale));
              const th = Math.max(2, Math.round(bmp.height * scale));
              if (!this.frameCanvas) {
                this.frameCanvas = document.createElement('canvas');
              }
              if (this.frameCanvas.width !== tw || this.frameCanvas.height !== th) {
                this.frameCanvas.width = tw;
                this.frameCanvas.height = th;
              }
              const fCtx = this.frameCanvas.getContext('2d');
              if (fCtx) {
                fCtx.drawImage(bmp, 0, 0, tw, th);
                this.frameCanvasReady = true;
                this.frameCanvasUpdated = true;
              }
            } else {
              cleanup();
              return;
            }
          } finally {
            bmp.close();
          }
        } catch {
          cleanup();
          return;
        }

        if (!stopped && this.usingImageCaptureFallback) {
          timer = window.setTimeout(() => {
            void pump();
          }, 33);
        }
      };

      await pump();
    } catch {
      cleanup();
    }
  }

  private tryWebglReadbackFallback(video: HTMLVideoElement): void {
    if (this.webglProbeStarted || this.usingTrackProcessor || this.usingBitmapFallback || this.usingImageCaptureFallback) {
      return;
    }
    this.webglProbeStarted = true;

    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: true });
    if (!gl) return;

    const vsSrc = `attribute vec2 aPos; varying vec2 vUv; void main() { vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); gl_Position = vec4(aPos, 0.0, 1.0); }`;
    const fsSrc = `precision mediump float; uniform sampler2D uTex; varying vec2 vUv; void main() { gl_FragColor = texture2D(uTex, vUv); }`;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (prog) gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    const uTex = gl.getUniformLocation(prog, 'uTex');

    const drawToGl = (v: HTMLVideoElement, w: number, h: number): boolean => {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      gl.uniform1i(uTex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    };

    const disposeGl = () => {
      gl.deleteTexture(tex);
      gl.deleteBuffer(vbo);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };

    const scale = Math.min(1, 640 / Math.max(1, video.videoWidth), 480 / Math.max(1, video.videoHeight));
    const tw = Math.max(2, Math.round(video.videoWidth * scale));
    const th = Math.max(2, Math.round(video.videoHeight * scale));
    drawToGl(video, tw, th);
    const stats = this.sampleCanvasSource(canvas);
    if (stats && stats.avgA >= 200 && stats.maxLuma - stats.minLuma > 2) {
      this.glFrameCanvas = canvas;
      this.glFrameDraw = drawToGl;
      this.glFrameDispose = disposeGl;
      this.usingWebglFallback = true;
      this.frameReadbackOpaque = true;
      this.liveFrameConfirmed = true;
      addLog(
        'success',
        'Camera',
        `WebGL2 texImage2D fallback active (${tw}×${th}, rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA})).`,
      );
    } else {
      disposeGl();
    }
  }

  private inspectVideoFrames(video: HTMLVideoElement, source: CanvasImageSource, frameIdx: number): void {
    if (this.liveFrameConfirmed) return;
    const shouldInspect =
      frameIdx === 0 ||
      frameIdx === 5 ||
      frameIdx === 15 ||
      frameIdx === 45 ||
      frameIdx === 90 ||
      (frameIdx > 90 && frameIdx % 150 === 0);
    if (!shouldInspect) return;

    try {
      const stats = this.sampleCanvasSource(source);
      if (!stats) return;
      if (stats.maxLuma - stats.minLuma > 2 && stats.avgA >= 200) {
        this.liveFrameConfirmed = true;
        this.frameReadbackOpaque = true;
        addLog(
          'success',
          'Camera',
          `Live video frames flowing (${video.videoWidth}×${video.videoHeight}, rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA}), luma ${stats.minLuma}..${stats.maxLuma} at frame #${frameIdx}).`,
        );
      } else {
        this.frameReadbackOpaque = stats.avgA >= 200;
        const hint =
          stats.avgA < 200
            ? `Canvas drawImage(video) emitted transparent/partial pixels (alpha=${stats.avgA}/255) — trying ImageBitmap/WebGL readback fallbacks.`
            : frameIdx === 0
              ? 'Checking follow-up frames for camera sensor warm-up vs WebKitGTK GStreamer pipeline.'
              : 'Still flat after warm-up; verify WEBKIT_GST_DMABUF_SINK_DISABLED=1 or PipeWire/libcamera camera feed.';
        addLog(
          'warn',
          'Camera',
          `Video frame #${frameIdx} (${video.videoWidth}×${video.videoHeight}) unusable: rgba(${stats.avgR},${stats.avgG},${stats.avgB},${stats.avgA}), luma ${stats.minLuma}..${stats.maxLuma}`,
          hint,
        );
        if ((stats.avgA < 200 || frameIdx >= 15) && !this.trackProbeStarted) {
          void this.probeOrSwitchTrackProcessor();
        }
        if (stats.avgA < 200 && frameIdx >= 5 && !this.bitmapProbeStarted && !this.usingTrackProcessor) {
          void this.tryBitmapFallback(video);
        }
        if (
          stats.avgA < 200 &&
          frameIdx >= 10 &&
          !this.imageCaptureProbeStarted &&
          !this.usingTrackProcessor &&
          !this.usingBitmapFallback
        ) {
          void this.tryImageCaptureFallback();
        }
        if (
          stats.avgA < 200 &&
          frameIdx >= 15 &&
          !this.webglProbeStarted &&
          !this.usingTrackProcessor &&
          !this.usingBitmapFallback &&
          !this.usingImageCaptureFallback
        ) {
          this.tryWebglReadbackFallback(video);
        }
      }
    } catch (err) {
      addLog(
        'warn',
        'Camera',
        'Could not inspect decoded video frame pixels',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  processFrame(
    outFrame: TrackingFrame,
    options: {
      faceEnabled: boolean;
      handsEnabled: boolean;
      bodyEnabled: boolean;
      legsEnabled: boolean;
      mirror: boolean;
      cameraDisplayBlocked: boolean;
      smoothing?: number;
    },
    previewCanvas?: HTMLCanvasElement | null,
  ): boolean {
    const video = this.video;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      if (video) {
        this.stalledTicks++;
        if (this.stalledTicks === 60 || (this.stalledTicks > 60 && this.stalledTicks % 240 === 0)) {
          const track = this.stream?.getVideoTracks()[0];
          addLog(
            'warn',
            'Camera',
            `Waiting for decoded frames (tick=${this.stalledTicks})`,
            `readyState=${video.readyState}, size=${video.videoWidth}x${video.videoHeight}, paused=${video.paused}, currentTime=${video.currentTime.toFixed(3)}, trackState=${track?.readyState}, muted=${track?.muted}`,
          );
        }
      }
      return false;
    }
    this.stalledTicks = 0;

    const perfNow = performance.now();
    const hasSideCanvas =
      (this.usingTrackProcessor || this.usingBitmapFallback || this.usingImageCaptureFallback) &&
      this.frameCanvasReady &&
      this.frameCanvas;

    if (hasSideCanvas && this.frameCanvasUpdated) {
      this.frameCanvasUpdated = false;
    } else if (video.currentTime === this.lastVideoTime) {
      this.sameTimeTicks++;
      const track = this.stream?.getVideoTracks()[0];
      if (this.sameTimeTicks >= 3 && !video.paused && track?.readyState === 'live') {
        if (perfNow - this.lastTimestampMs < 32) {
          return false;
        }
        if (!this.loggedStaticCurrentTime) {
          this.loggedStaticCurrentTime = true;
          addLog(
            'warn',
            'Camera',
            `video.currentTime remained static (${video.currentTime.toFixed(3)}); using live 30fps cadence.`,
          );
        }
      } else {
        return false;
      }
    } else {
      this.sameTimeTicks = 0;
      this.lastVideoTime = video.currentTime;
    }

    let rawSource: HTMLVideoElement | HTMLCanvasElement =
      hasSideCanvas && this.frameCanvas ? this.frameCanvas : video;

    if (
      !hasSideCanvas &&
      this.usingWebglFallback &&
      this.glFrameDraw &&
      this.glFrameCanvas &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      const scale = Math.min(1, 640 / video.videoWidth, 480 / video.videoHeight);
      const tw = Math.max(2, Math.round(video.videoWidth * scale));
      const th = Math.max(2, Math.round(video.videoHeight * scale));
      if (this.glFrameDraw(video, tw, th)) {
        rawSource = this.glFrameCanvas;
      }
    }

    const srcW = rawSource instanceof HTMLVideoElement ? rawSource.videoWidth : rawSource.width;
    const srcH = rawSource instanceof HTMLVideoElement ? rawSource.videoHeight : rawSource.height;

    // Copy to a compact working canvas (<=640x480) so MediaPipe doesn't rely on
    // WebKitGTK HTMLVideoElement -> WebGL texImage2D and runs fast even on 720p/1080p cams.
    let inspectSource: CanvasImageSource = rawSource;
    if (rawSource instanceof HTMLVideoElement && srcW > 0 && srcH > 0) {
      const scale = Math.min(1, 640 / srcW, 480 / srcH);
      const tw = Math.max(2, Math.round(srcW * scale));
      const th = Math.max(2, Math.round(srcH * scale));
      if (!this.workCanvas) {
        this.workCanvas = document.createElement('canvas');
      }
      if (this.workCanvas.width !== tw || this.workCanvas.height !== th) {
        this.workCanvas.width = tw;
        this.workCanvas.height = th;
      }
      const wCtx = this.workCanvas.getContext('2d');
      if (wCtx) {
        wCtx.clearRect(0, 0, tw, th);
        wCtx.drawImage(rawSource, 0, 0, tw, th);
        inspectSource = this.workCanvas;
      }
    }

    const frameIdx = this.frameIndex++;
    this.inspectVideoFrames(video, inspectSource, frameIdx);

    const frameSource: HTMLVideoElement | HTMLCanvasElement =
      this.frameReadbackOpaque && inspectSource instanceof HTMLCanvasElement
        ? inspectSource
        : rawSource;

    const tSec = perfNow / 1000;
    const tsMs = Math.max(this.lastTimestampMs + 1, Math.round(perfNow));
    this.lastTimestampMs = tsMs;
    outFrame.timestamp = perfNow;

    const smoothNorm = THREE.MathUtils.clamp(options.smoothing ?? 0.35, 0.05, 0.9);
    const minCutoff = THREE.MathUtils.lerp(2.6, 0.7, smoothNorm);
    const beta = THREE.MathUtils.lerp(0.14, 0.025, smoothNorm);

    const poseWanted = options.bodyEnabled || options.legsEnabled;
    const bothHandsAndPose = options.handsEnabled && poseWanted;
    const heavyDevice = this.avgDetectMs > 24;
    const moderateDevice = this.avgDetectMs > 12;

    // Run Face every frame for crisp blinks & lip sync; stagger Hands/Pose when stacked or heavy
    const runHandsThisFrame =
      options.handsEnabled &&
      Boolean(this.handLandmarker) &&
      (!bothHandsAndPose && !heavyDevice ? true : frameIdx % 2 === 0);
    const runPoseThisFrame =
      poseWanted &&
      Boolean(this.poseLandmarker) &&
      (heavyDevice
        ? frameIdx % 3 === 1
        : bothHandsAndPose || moderateDevice
          ? frameIdx % 2 === 1
          : true);

    const detectStartMs = performance.now();
    let anyDetectError = false;

    let faceResult = null;
    if (options.faceEnabled && this.faceLandmarker) {
      try {
        faceResult = this.faceLandmarker.detectForVideo(frameSource, tsMs);
      } catch (err) {
        anyDetectError = true;
        addLog(
          'error',
          'Tracker',
          'FaceLandmarker detection error',
          err instanceof Error ? err.message : String(err),
        );
      }
    } else {
      this.lastFaceLandmarks = null;
    }

    let handResult = null;
    if (runHandsThisFrame && this.handLandmarker) {
      try {
        handResult = this.handLandmarker.detectForVideo(frameSource, tsMs);
      } catch (err) {
        anyDetectError = true;
        addLog(
          'error',
          'Tracker',
          'HandLandmarker detection error',
          err instanceof Error ? err.message : String(err),
        );
      }
    } else if (!options.handsEnabled) {
      this.lastHandLandmarks = null;
    }

    let poseResult = null;
    if (runPoseThisFrame && this.poseLandmarker) {
      try {
        poseResult = this.poseLandmarker.detectForVideo(frameSource, tsMs);
      } catch (err) {
        anyDetectError = true;
        addLog(
          'error',
          'Tracker',
          'PoseLandmarker detection error',
          err instanceof Error ? err.message : String(err),
        );
      }
    } else if (!poseWanted) {
      this.lastPoseLandmarks = null;
    }

    const detectElapsed = performance.now() - detectStartMs;
    this.avgDetectMs =
      this.avgDetectMs === 0 ? detectElapsed : this.avgDetectMs * 0.85 + detectElapsed * 0.15;

    const gotAnyDetection = Boolean(
      faceResult?.faceLandmarks?.length ||
        handResult?.landmarks?.length ||
        poseResult?.landmarks?.length,
    );
    if (gotAnyDetection) {
      this.zeroDetectionFrames = 0;
    } else if (
      this.activeDelegate === 'GPU' &&
      !this.switchingDelegate &&
      (anyDetectError ||
        (this.liveFrameConfirmed &&
          !this.loggedFirstFace &&
          !this.loggedFirstHand &&
          !this.loggedFirstBody &&
          (options.faceEnabled || options.handsEnabled || poseWanted)))
    ) {
      this.zeroDetectionFrames++;
      if (anyDetectError || this.zeroDetectionFrames >= 45) {
        void this.fallbackToCpuDelegate();
      }
    }

    // 1. Face & Expressions
    if (faceResult && faceResult.faceLandmarks.length > 0) {
      outFrame.faceDetected = true;
      this.lastFaceDetectedAt = perfNow;
      const lm = faceResult.faceLandmarks[0];
      this.lastFaceLandmarks = lm;

      if (!this.loggedFirstFace) {
        this.loggedFirstFace = true;
        addLog(
          'success',
          'Tracker',
          `Face tracking locked (${lm.length} landmarks, ${
            faceResult.faceBlendshapes?.[0]?.categories?.length ?? 0
          } blendshapes).`,
        );
      }

      let rawPitch: number;
      let rawYaw: number;
      let rawRoll: number;

      if (faceResult.facialTransformationMatrixes?.[0]?.data?.length === 16) {
        const d = faceResult.facialTransformationMatrixes[0].data;
        if (Math.abs(d[11]) > Math.abs(d[14])) {
          _mat4.set(
            d[0], d[1], d[2], d[3],
            d[4], d[5], d[6], d[7],
            d[8], d[9], d[10], d[11],
            d[12], d[13], d[14], d[15],
          );
        } else {
          _mat4.fromArray(d);
        }
        _headX.setFromMatrixColumn(_mat4, 0).normalize();
        _headY.setFromMatrixColumn(_mat4, 1).normalize();
        _headZ.crossVectors(_headX, _headY).normalize();
        _headX.crossVectors(_headY, _headZ).normalize();
        _headMat.makeBasis(_headX, _headY, _headZ);
        _euler.setFromRotationMatrix(_headMat, 'YXZ');

        const mirrorSign = options.mirror ? -1 : 1;
        rawPitch = _euler.x;
        rawYaw = _euler.y * mirrorSign;
        rawRoll = _euler.z * mirrorSign;
      } else {
        const solved = solveHeadFromLandmarks(lm, options.mirror);
        rawPitch = solved.pitch;
        rawYaw = solved.yaw;
        rawRoll = solved.roll;
      }

      this.lastRawHead.pitch = rawPitch;
      this.lastRawHead.yaw = rawYaw;
      this.lastRawHead.roll = rawRoll;

      const targetPitch = THREE.MathUtils.clamp(rawPitch - this.headOffset.pitch, -0.75, 0.75);
      const targetYaw = THREE.MathUtils.clamp(rawYaw - this.headOffset.yaw, -0.95, 0.95);
      const targetRoll = THREE.MathUtils.clamp(rawRoll - this.headOffset.roll, -0.65, 0.65);

      outFrame.headRotation.pitch = this.headPitchFilter.filter(targetPitch, tSec, minCutoff, beta);
      outFrame.headRotation.yaw = this.headYawFilter.filter(targetYaw, tSec, minCutoff, beta);
      outFrame.headRotation.roll = this.headRollFilter.filter(targetRoll, tSec, minCutoff, beta);

      if (faceResult.faceBlendshapes?.length) {
        const cats = faceResult.faceBlendshapes[0].categories;
        const getScore = (name: string): number => {
          const cachedIdx = this.blendshapeIndexMap.get(name);
          if (cachedIdx !== undefined && cats[cachedIdx]?.categoryName === name) {
            return cats[cachedIdx].score;
          }
          for (let i = 0; i < cats.length; i++) {
            if (cats[i].categoryName === name) {
              this.blendshapeIndexMap.set(name, i);
              return cats[i].score;
            }
          }
          return 0;
        };

        const blinkL = getScore('eyeBlinkLeft');
        const blinkR = getScore('eyeBlinkRight');
        outFrame.blinkLeft = this.blinkLFilter.filter(
          options.mirror ? blinkR : blinkL,
          tSec,
          minCutoff * 2.2,
          beta * 1.6,
        );
        outFrame.blinkRight = this.blinkRFilter.filter(
          options.mirror ? blinkL : blinkR,
          tSec,
          minCutoff * 2.2,
          beta * 1.6,
        );

        const lookInL = getScore('eyeLookInLeft');
        const lookOutL = getScore('eyeLookOutLeft');
        const lookUp = (getScore('eyeLookUpLeft') + getScore('eyeLookUpRight')) * 0.5;
        const lookDown = (getScore('eyeLookDownLeft') + getScore('eyeLookDownRight')) * 0.5;
        outFrame.eyeLook.x = (lookOutL - lookInL) * (options.mirror ? -1 : 1);
        outFrame.eyeLook.y = lookUp - lookDown;

        const rawJaw = getScore('jawOpen');
        const jaw = rawJaw < 0.035 ? 0 : (rawJaw - 0.035) / 0.965;
        const funnel = getScore('mouthFunnel');
        const pucker = getScore('mouthPucker');
        const smile = (getScore('mouthSmileLeft') + getScore('mouthSmileRight')) * 0.5;
        const frown = (getScore('mouthFrownLeft') + getScore('mouthFrownRight')) * 0.5;
        const browDown = (getScore('browDownLeft') + getScore('browDownRight')) * 0.5;
        const browUp = getScore('browInnerUp');

        outFrame.mouth.aa = this.mouthAaFilter.filter(
          THREE.MathUtils.clamp(jaw * 1.45 - funnel * 0.25, 0, 1),
          tSec,
          minCutoff * 2.0,
          beta * 1.4,
        );
        outFrame.mouth.oh = this.mouthOhFilter.filter(
          THREE.MathUtils.clamp(funnel * 1.15 * Math.min(1, jaw * 2.2), 0, 1),
          tSec,
          minCutoff * 1.8,
          beta,
        );
        outFrame.mouth.ou = this.mouthOuFilter.filter(
          THREE.MathUtils.clamp(pucker * 1.2, 0, 1),
          tSec,
          minCutoff * 1.8,
          beta,
        );
        outFrame.mouth.ee = this.mouthEeFilter.filter(
          THREE.MathUtils.clamp(smile * 0.7 * (1 - jaw * 0.5), 0, 1),
          tSec,
          minCutoff * 1.6,
          beta,
        );
        outFrame.mouth.ih = THREE.MathUtils.clamp(smile * 0.45 * jaw * 1.3, 0, 1);

        outFrame.faceExpressions.happy = THREE.MathUtils.clamp(smile * 1.2, 0, 1);
        outFrame.faceExpressions.angry = THREE.MathUtils.clamp(browDown * 1.15, 0, 1);
        outFrame.faceExpressions.sad = THREE.MathUtils.clamp(frown * 1.25, 0, 1);
        outFrame.faceExpressions.surprised = THREE.MathUtils.clamp(browUp * 1.15, 0, 1);
      } else {
        const upperLip = lm[13];
        const lowerLip = lm[14];
        const topHead = lm[10];
        const chin = lm[152];
        if (upperLip && lowerLip && topHead && chin) {
          const faceH = Math.max(0.05, Math.hypot(topHead.x - chin.x, topHead.y - chin.y));
          const mouthGap = Math.hypot(upperLip.x - lowerLip.x, upperLip.y - lowerLip.y);
          outFrame.mouth.aa = THREE.MathUtils.clamp((mouthGap / faceH - 0.02) * 8, 0, 1);
        }
      }
    } else if (!options.faceEnabled || perfNow - this.lastFaceDetectedAt > FACE_HOLD_MS) {
      outFrame.faceDetected = false;
      this.lastFaceLandmarks = null;
    }

    // 2. Hands & Fingers
    if (runHandsThisFrame) {
      let sawLeft = false;
      let sawRight = false;

      if (handResult && handResult.landmarks.length > 0) {
        this.lastHandLandmarks = handResult.landmarks;
        if (!this.loggedFirstHand) {
          this.loggedFirstHand = true;
          addLog(
            'success',
            'Tracker',
            `Hand tracking active (${handResult.landmarks.length} hand(s)).`,
          );
        }

        for (let idx = 0; idx < handResult.landmarks.length; idx++) {
          const normLm = handResult.landmarks[idx];
          const worldLm = handResult.worldLandmarks?.[idx] ?? normLm;
          const rawSide = handResult.handednesses?.[idx]?.[0]?.categoryName ?? 'Right';
          const targetLeft = options.mirror ? rawSide === 'Left' : rawSide === 'Right';
          const rawSolved = solveHandPose(normLm, worldLm, targetLeft, options.mirror);

          if (targetLeft) {
            sawLeft = true;
            this.lastLeftHandAt = perfNow;
            this.leftHandFilters.filterPoseInto(
              rawSolved,
              outFrame.leftHand,
              tSec,
              minCutoff * 1.15,
              beta,
            );
          } else {
            sawRight = true;
            this.lastRightHandAt = perfNow;
            this.rightHandFilters.filterPoseInto(
              rawSolved,
              outFrame.rightHand,
              tSec,
              minCutoff * 1.15,
              beta,
            );
          }
        }
      } else {
        this.lastHandLandmarks = null;
      }

      if (!sawLeft && perfNow - this.lastLeftHandAt > HAND_HOLD_MS) {
        outFrame.leftHand.detected = false;
        this.leftHandFilters.reset();
      }
      if (!sawRight && perfNow - this.lastRightHandAt > HAND_HOLD_MS) {
        outFrame.rightHand.detected = false;
        this.rightHandFilters.reset();
      }
    } else if (!options.handsEnabled) {
      outFrame.leftHand.detected = false;
      outFrame.rightHand.detected = false;
      this.leftHandFilters.reset();
      this.rightHandFilters.reset();
    }

    // 3. Body, Torso, Pose Arms & Legs/Feet
    if (runPoseThisFrame && poseResult && poseResult.landmarks.length > 0) {
      const pNorm = poseResult.landmarks[0];
      const pWorld = poseResult.worldLandmarks?.[0] ?? pNorm;
      this.lastPoseLandmarks = pNorm;
      const shouldersVisible =
        isPoseLandmarkVisible(pNorm[11], 0.5) && isPoseLandmarkVisible(pNorm[12], 0.5);

      if (shouldersVisible) {
        outFrame.body.detected = true;
        this.lastBodyDetectedAt = perfNow;

        if (!this.loggedFirstBody) {
          this.loggedFirstBody = true;
          addLog('success', 'Tracker', `Body & pose tracking active (${pNorm.length} landmarks).`);
        }

        const lShW = pWorld[11];
        const rShW = pWorld[12];
        const sDx = lShW.x - rShW.x;
        const sDy = -(lShW.y - rShW.y);
        const sDz = -(lShW.z - rShW.z);

        const rawRoll = Math.atan2(sDy, Math.max(0.08, Math.hypot(sDx, sDz)));
        const rawYaw = Math.atan2(sDz, Math.max(0.08, Math.hypot(sDx, sDy)));

        const torsoRoll = THREE.MathUtils.clamp(
          rawRoll * (options.mirror ? -1 : 1),
          -0.45,
          0.45,
        );
        const torsoYaw = THREE.MathUtils.clamp(
          rawYaw * (options.mirror ? 1 : -1) * 0.85,
          -0.65,
          0.65,
        );

        let torsoPitch = 0;
        let hipOffX = 0;
        let hipOffY = 0;

        const hipsVisible =
          isPoseLandmarkVisible(pNorm[23], 0.5) && isPoseLandmarkVisible(pNorm[24], 0.5);
        if (hipsVisible) {
          const midHipW_y = -((pWorld[23].y + pWorld[24].y) * 0.5);
          const midHipW_z = -((pWorld[23].z + pWorld[24].z) * 0.5);
          const midShW_y = -((lShW.y + rShW.y) * 0.5);
          const midShW_z = -((lShW.z + rShW.z) * 0.5);
          torsoPitch = THREE.MathUtils.clamp(
            Math.atan2(midShW_z - midHipW_z, Math.max(0.15, midShW_y - midHipW_y)),
            -0.45,
            0.55,
          );

          const midHipNormX = (pNorm[23].x + pNorm[24].x) * 0.5;
          const mappedHipX = options.mirror ? 1 - midHipNormX : midHipNormX;
          hipOffX = THREE.MathUtils.clamp((mappedHipX - 0.5) * 0.45, -0.22, 0.22);

          if (options.legsEnabled && isPoseLandmarkVisible(pNorm[25], 0.55)) {
            const hipYNorm = (pNorm[23].y + pNorm[24].y) * 0.5;
            hipOffY = THREE.MathUtils.clamp((0.55 - hipYNorm) * 0.35, -0.22, 0.08);
          }
        }

        const fPitch = this.bodyFilters.spinePitch.filter(torsoPitch, tSec, minCutoff * 0.9, beta);
        const fYaw = this.bodyFilters.spineYaw.filter(torsoYaw, tSec, minCutoff * 0.9, beta);
        const fRoll = this.bodyFilters.spineRoll.filter(torsoRoll, tSec, minCutoff * 0.9, beta);

        outFrame.body.hipOffset.x = this.bodyFilters.hipX.filter(hipOffX, tSec, minCutoff * 0.8, beta);
        outFrame.body.hipOffset.y = this.bodyFilters.hipY.filter(hipOffY, tSec, minCutoff * 0.8, beta);
        outFrame.body.spine.pitch = fPitch * 0.45;
        outFrame.body.spine.yaw = fYaw * 0.42;
        outFrame.body.spine.roll = fRoll * 0.45;
        outFrame.body.chest.pitch = fPitch * 0.55;
        outFrame.body.chest.yaw = fYaw * 0.58;
        outFrame.body.chest.roll = fRoll * 0.55;

        if (options.bodyEnabled) {
          const leftRaw = options.mirror
            ? solvePoseArm(pNorm, pWorld, 12, 14, 16, true, true)
            : solvePoseArm(pNorm, pWorld, 11, 13, 15, true, false);
          const rightRaw = options.mirror
            ? solvePoseArm(pNorm, pWorld, 11, 13, 15, false, true)
            : solvePoseArm(pNorm, pWorld, 12, 14, 16, false, false);

          const outLeftArm = outFrame.body.leftArm;
          if (leftRaw.detected) {
            outLeftArm.detected = true;
            outLeftArm.shoulderLift = leftRaw.shoulderLift;
            outLeftArm.upperPitch = this.bodyFilters.lUpperPitch.filter(leftRaw.upperPitch, tSec, minCutoff, beta);
            outLeftArm.upperYaw = this.bodyFilters.lUpperYaw.filter(leftRaw.upperYaw, tSec, minCutoff, beta);
            outLeftArm.upperRoll = this.bodyFilters.lUpperRoll.filter(leftRaw.upperRoll, tSec, minCutoff, beta);
            outLeftArm.lowerYaw = this.bodyFilters.lLowerYaw.filter(leftRaw.lowerYaw, tSec, minCutoff, beta);
            outLeftArm.lowerRoll = this.bodyFilters.lLowerRoll.filter(leftRaw.lowerRoll, tSec, minCutoff, beta);
          } else {
            outLeftArm.detected = false;
          }

          const outRightArm = outFrame.body.rightArm;
          if (rightRaw.detected) {
            outRightArm.detected = true;
            outRightArm.shoulderLift = rightRaw.shoulderLift;
            outRightArm.upperPitch = this.bodyFilters.rUpperPitch.filter(rightRaw.upperPitch, tSec, minCutoff, beta);
            outRightArm.upperYaw = this.bodyFilters.rUpperYaw.filter(rightRaw.upperYaw, tSec, minCutoff, beta);
            outRightArm.upperRoll = this.bodyFilters.rUpperRoll.filter(rightRaw.upperRoll, tSec, minCutoff, beta);
            outRightArm.lowerYaw = this.bodyFilters.rLowerYaw.filter(rightRaw.lowerYaw, tSec, minCutoff, beta);
            outRightArm.lowerRoll = this.bodyFilters.rLowerRoll.filter(rightRaw.lowerRoll, tSec, minCutoff, beta);
          } else {
            outRightArm.detected = false;
          }
        } else {
          outFrame.body.leftArm.detected = false;
          outFrame.body.rightArm.detected = false;
        }

        if (options.legsEnabled) {
          const leftLegRaw = options.mirror
            ? solvePoseLeg(pNorm, pWorld, 24, 26, 28, 30, 32, true)
            : solvePoseLeg(pNorm, pWorld, 23, 25, 27, 29, 31, false);
          const rightLegRaw = options.mirror
            ? solvePoseLeg(pNorm, pWorld, 23, 25, 27, 29, 31, true)
            : solvePoseLeg(pNorm, pWorld, 24, 26, 28, 30, 32, false);

          const outLeftLeg = outFrame.body.leftLeg;
          if (leftLegRaw.detected) {
            outLeftLeg.detected = true;
            outLeftLeg.upperPitch = this.bodyFilters.lLegPitch.filter(leftLegRaw.upperPitch, tSec, minCutoff, beta);
            outLeftLeg.upperYaw = this.bodyFilters.lLegYaw.filter(leftLegRaw.upperYaw, tSec, minCutoff, beta);
            outLeftLeg.upperRoll = this.bodyFilters.lLegRoll.filter(leftLegRaw.upperRoll, tSec, minCutoff, beta);
            outLeftLeg.kneeBend = this.bodyFilters.lKnee.filter(leftLegRaw.kneeBend, tSec, minCutoff, beta);
            outLeftLeg.footPitch = this.bodyFilters.lFootPitch.filter(leftLegRaw.footPitch, tSec, minCutoff, beta);
            outLeftLeg.footRoll = this.bodyFilters.lFootRoll.filter(leftLegRaw.footRoll, tSec, minCutoff, beta);
          } else {
            outLeftLeg.detected = false;
          }

          const outRightLeg = outFrame.body.rightLeg;
          if (rightLegRaw.detected) {
            outRightLeg.detected = true;
            outRightLeg.upperPitch = this.bodyFilters.rLegPitch.filter(rightLegRaw.upperPitch, tSec, minCutoff, beta);
            outRightLeg.upperYaw = this.bodyFilters.rLegYaw.filter(rightLegRaw.upperYaw, tSec, minCutoff, beta);
            outRightLeg.upperRoll = this.bodyFilters.rLegRoll.filter(rightLegRaw.upperRoll, tSec, minCutoff, beta);
            outRightLeg.kneeBend = this.bodyFilters.rKnee.filter(rightLegRaw.kneeBend, tSec, minCutoff, beta);
            outRightLeg.footPitch = this.bodyFilters.rFootPitch.filter(rightLegRaw.footPitch, tSec, minCutoff, beta);
            outRightLeg.footRoll = this.bodyFilters.rFootRoll.filter(rightLegRaw.footRoll, tSec, minCutoff, beta);
          } else {
            outRightLeg.detected = false;
          }
        } else {
          outFrame.body.leftLeg.detected = false;
          outFrame.body.rightLeg.detected = false;
        }
      }
    } else if (runPoseThisFrame) {
      this.lastPoseLandmarks = null;
    }

    if (!poseWanted || perfNow - this.lastBodyDetectedAt > BODY_HOLD_MS) {
      outFrame.body.detected = false;
      outFrame.body.leftArm.detected = false;
      outFrame.body.rightArm.detected = false;
      outFrame.body.leftLeg.detected = false;
      outFrame.body.rightLeg.detected = false;
      this.bodyFilters.reset();
    }

    // Hard block: never draw video frames onto previewCanvas when cameraDisplayBlocked is true
    if (previewCanvas && !options.cameraDisplayBlocked) {
      if (srcW > 0 && srcH > 0) {
        const targetH = Math.max(1, Math.round((previewCanvas.width * srcH) / srcW));
        if (previewCanvas.height !== targetH) {
          previewCanvas.height = targetH;
        }
      }
      const ctx = previewCanvas.getContext('2d');
      if (ctx) {
        const w = previewCanvas.width;
        const h = previewCanvas.height;
        ctx.save();
        ctx.clearRect(0, 0, w, h);
        if (options.mirror) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        if (this.frameReadbackOpaque) {
          ctx.drawImage(frameSource, 0, 0, w, h);
        }

        if (this.lastPoseLandmarks) {
          const pLm = this.lastPoseLandmarks;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (const [a, b] of POSE_PREVIEW_CONNECTIONS) {
            if (isPoseLandmarkVisible(pLm[a], 0.45) && isPoseLandmarkVisible(pLm[b], 0.45)) {
              ctx.moveTo(pLm[a].x * w, pLm[a].y * h);
              ctx.lineTo(pLm[b].x * w, pLm[b].y * h);
            }
          }
          ctx.stroke();
        }

        if (this.lastFaceLandmarks) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          const fLm = this.lastFaceLandmarks;
          for (let i = 0; i < fLm.length; i += 4) {
            ctx.fillRect(fLm[i].x * w - 1, fLm[i].y * h - 1, 2, 2);
          }
        }

        if (this.lastHandLandmarks) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          for (const hLm of this.lastHandLandmarks) {
            ctx.beginPath();
            for (const [a, b] of HAND_CONNECTIONS) {
              ctx.moveTo(hLm[a].x * w, hLm[a].y * h);
              ctx.lineTo(hLm[b].x * w, hLm[b].y * h);
            }
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            for (const pt of hLm) {
              ctx.beginPath();
              ctx.arc(pt.x * w, pt.y * h, 2.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }
    } else if (previewCanvas && options.cameraDisplayBlocked) {
      const ctx = previewCanvas.getContext('2d');
      ctx?.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    }

    return true;
  }

  dispose(): void {
    this.stopCamera();
    this.faceLandmarker?.close();
    this.handLandmarker?.close();
    this.poseLandmarker?.close();
    this.faceLandmarker = null;
    this.handLandmarker = null;
    this.poseLandmarker = null;
    this.initialized = false;
  }
}
