import * as THREE from 'three';
import { VRMExpressionPresetName, VRMHumanBoneName } from '@pixiv/three-vrm';
import { VrmRigAdapter } from './VrmRigAdapter';
import {
  ArmPoseAngles,
  HandTrackingPose,
  LegPoseAngles,
  TrackingFrame,
  TrackingSettings,
} from '../types/vtuber';

const _targetQuat = new THREE.Quaternion();
const _targetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _targetHipPos = new THREE.Vector3();

type FingerKey = 'index' | 'middle' | 'ring' | 'little';
interface StaticFingerConfig {
  key: FingerKey;
  spreadScale: number;
  bones: readonly [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName];
}

const LEFT_THUMB_BONES: readonly [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName] = [
  VRMHumanBoneName.LeftThumbMetacarpal,
  VRMHumanBoneName.LeftThumbProximal,
  VRMHumanBoneName.LeftThumbDistal,
];

const RIGHT_THUMB_BONES: readonly [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName] = [
  VRMHumanBoneName.RightThumbMetacarpal,
  VRMHumanBoneName.RightThumbProximal,
  VRMHumanBoneName.RightThumbDistal,
];

const LEFT_FINGER_CONFIGS: readonly StaticFingerConfig[] = [
  {
    key: 'index',
    spreadScale: 0.22,
    bones: [
      VRMHumanBoneName.LeftIndexProximal,
      VRMHumanBoneName.LeftIndexIntermediate,
      VRMHumanBoneName.LeftIndexDistal,
    ],
  },
  {
    key: 'middle',
    spreadScale: 0.04,
    bones: [
      VRMHumanBoneName.LeftMiddleProximal,
      VRMHumanBoneName.LeftMiddleIntermediate,
      VRMHumanBoneName.LeftMiddleDistal,
    ],
  },
  {
    key: 'ring',
    spreadScale: -0.1,
    bones: [
      VRMHumanBoneName.LeftRingProximal,
      VRMHumanBoneName.LeftRingIntermediate,
      VRMHumanBoneName.LeftRingDistal,
    ],
  },
  {
    key: 'little',
    spreadScale: -0.24,
    bones: [
      VRMHumanBoneName.LeftLittleProximal,
      VRMHumanBoneName.LeftLittleIntermediate,
      VRMHumanBoneName.LeftLittleDistal,
    ],
  },
];

const RIGHT_FINGER_CONFIGS: readonly StaticFingerConfig[] = [
  {
    key: 'index',
    spreadScale: -0.22,
    bones: [
      VRMHumanBoneName.RightIndexProximal,
      VRMHumanBoneName.RightIndexIntermediate,
      VRMHumanBoneName.RightIndexDistal,
    ],
  },
  {
    key: 'middle',
    spreadScale: -0.04,
    bones: [
      VRMHumanBoneName.RightMiddleProximal,
      VRMHumanBoneName.RightMiddleIntermediate,
      VRMHumanBoneName.RightMiddleDistal,
    ],
  },
  {
    key: 'ring',
    spreadScale: 0.1,
    bones: [
      VRMHumanBoneName.RightRingProximal,
      VRMHumanBoneName.RightRingIntermediate,
      VRMHumanBoneName.RightRingDistal,
    ],
  },
  {
    key: 'little',
    spreadScale: 0.24,
    bones: [
      VRMHumanBoneName.RightLittleProximal,
      VRMHumanBoneName.RightLittleIntermediate,
      VRMHumanBoneName.RightLittleDistal,
    ],
  },
];

const DEFAULT_CURLS = { thumb: 0.14, index: 0.12, middle: 0.15, ring: 0.18, little: 0.22 };

const TRACKED_EXPRESSION_KEYS = new Set<string>([
  'blink',
  'blinkLeft',
  'blinkRight',
  'aa',
  'ih',
  'ou',
  'ee',
  'oh',
  'happy',
  'angry',
  'sad',
  'surprised',
]);

/**
 * Applies a rotation specified in viewer-facing VRM 1.0 coordinates
 * (+X character left, +Y up, +Z toward viewer) onto normalized VRM bones.
 * For VRM 0.x models (rotated 180° around Y by rotateVRM0), X and Z axes invert.
 */
function dampWorldEuler(
  node: THREE.Object3D | null,
  isVrm0: boolean,
  rx: number,
  ry: number,
  rz: number,
  lambda: number,
  delta: number,
) {
  if (!node) return;
  if (isVrm0) {
    _targetEuler.set(-rx, ry, -rz, 'YXZ');
  } else {
    _targetEuler.set(rx, ry, rz, 'YXZ');
  }
  _targetQuat.setFromEuler(_targetEuler);
  const alpha = 1 - Math.exp(-lambda * delta);
  node.quaternion.slerp(_targetQuat, alpha);
}

function applyHandAndArm(
  rig: VrmRigAdapter,
  isLeft: boolean,
  handPose: HandTrackingPose,
  poseArm: ArmPoseAngles,
  settings: TrackingSettings,
  lambda: number,
  delta: number,
  idleSway: number,
) {
  const isVrm0 = rig.isVrm0;
  const sign = isLeft ? 1 : -1;

  const shoulder = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftShoulder : VRMHumanBoneName.RightShoulder,
  );
  const upperArm = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftUpperArm : VRMHumanBoneName.RightUpperArm,
  );
  const lowerArm = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftLowerArm : VRMHumanBoneName.RightLowerArm,
  );
  const hand = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftHand : VRMHumanBoneName.RightHand,
  );

  const handActive = settings.handsEnabled && handPose.detected;
  const poseArmActive = settings.bodyEnabled && poseArm.detected;

  if (poseArmActive) {
    // Full upper/lower arm pose from MediaPipe Pose
    dampWorldEuler(shoulder, isVrm0, 0, 0, sign * poseArm.shoulderLift, lambda * 0.75, delta);
    dampWorldEuler(
      upperArm,
      isVrm0,
      poseArm.upperPitch,
      poseArm.upperYaw,
      poseArm.upperRoll,
      lambda,
      delta,
    );
    dampWorldEuler(
      lowerArm,
      isVrm0,
      0,
      poseArm.lowerYaw,
      poseArm.lowerRoll,
      lambda * 1.1,
      delta,
    );

    if (handActive) {
      dampWorldEuler(
        hand,
        isVrm0,
        THREE.MathUtils.clamp(-0.45 + handPose.wristRotation.x * 0.85, -1.2, 0.55),
        THREE.MathUtils.clamp(handPose.wristRotation.y * 0.75, -0.75, 0.75),
        THREE.MathUtils.clamp(handPose.wristRotation.z * 0.75, -0.85, 0.85),
        lambda * 1.25,
        delta,
      );
    } else {
      dampWorldEuler(hand, isVrm0, 0, 0, 0, lambda * 0.7, delta);
    }
  } else if (handActive) {
    // Arm approximation driven by tracked wrist height & horizontal reach
    const lift = THREE.MathUtils.clamp((handPose.wristPosition.y + 0.65) / 1.35, 0, 1);
    const reachOut = THREE.MathUtils.clamp(handPose.wristPosition.x * sign, -0.55, 0.9);

    const shoulderZ = sign * Math.max(0, lift - 0.35) * 0.24;
    dampWorldEuler(shoulder, isVrm0, 0, 0, shoulderZ, lambda * 0.7, delta);

    const upperZ = sign * THREE.MathUtils.lerp(-settings.armRestAngle * 0.72, 0.22, lift);
    const forwardBias = THREE.MathUtils.clamp(0.58 - reachOut * 0.45, 0.12, 0.88);
    const upperY = -sign * forwardBias;
    const upperX = THREE.MathUtils.lerp(0.1, -0.14, lift);
    dampWorldEuler(upperArm, isVrm0, upperX, upperY, upperZ, lambda, delta);

    const elbowBend = THREE.MathUtils.lerp(0.85, 1.45, Math.sin(lift * Math.PI * 0.72));
    const lowerY = -sign * elbowBend;
    const lowerZ = sign * THREE.MathUtils.lerp(0.08, 0.62, lift);
    dampWorldEuler(lowerArm, isVrm0, 0, lowerY, lowerZ, lambda * 1.1, delta);

    const basePalmForward = -THREE.MathUtils.lerp(0.35, 0.95, lift);
    dampWorldEuler(
      hand,
      isVrm0,
      THREE.MathUtils.clamp(basePalmForward + handPose.wristRotation.x * 0.85, -1.35, 0.45),
      THREE.MathUtils.clamp(handPose.wristRotation.y * 0.75, -0.75, 0.75),
      THREE.MathUtils.clamp(handPose.wristRotation.z * 0.75, -0.85, 0.85),
      lambda * 1.25,
      delta,
    );
  } else if (settings.tPoseIdle) {
    dampWorldEuler(shoulder, isVrm0, 0, 0, 0, lambda * 0.55, delta);
    dampWorldEuler(upperArm, isVrm0, 0, 0, 0, lambda * 0.55, delta);
    dampWorldEuler(lowerArm, isVrm0, 0, 0, 0, lambda * 0.55, delta);
    dampWorldEuler(hand, isVrm0, 0, 0, 0, lambda * 0.55, delta);
  } else {
    dampWorldEuler(shoulder, isVrm0, 0, 0, 0, lambda * 0.45, delta);
    dampWorldEuler(
      upperArm,
      isVrm0,
      0.04,
      -sign * 0.06,
      sign * (-settings.armRestAngle + idleSway * 0.025),
      lambda * 0.45,
      delta,
    );
    dampWorldEuler(lowerArm, isVrm0, 0, -sign * 0.18, sign * -0.04, lambda * 0.45, delta);
    dampWorldEuler(hand, isVrm0, 0, 0, 0, lambda * 0.45, delta);
  }

  // 5-Finger Articulation
  const c = handActive ? handPose.curls : DEFAULT_CURLS;
  const spread = handActive ? handPose.spread : 0.06;
  const thumbBones = isLeft ? LEFT_THUMB_BONES : RIGHT_THUMB_BONES;

  dampWorldEuler(
    rig.getBoneNode(thumbBones[0]),
    isVrm0,
    0.15,
    sign * (0.35 + c.thumb * 0.35),
    sign * (-0.18 * c.thumb),
    lambda * 1.5,
    delta,
  );
  dampWorldEuler(
    rig.getBoneNode(thumbBones[1]),
    isVrm0,
    0,
    sign * (c.thumb * 0.65),
    sign * (-0.15 * c.thumb),
    lambda * 1.5,
    delta,
  );
  dampWorldEuler(
    rig.getBoneNode(thumbBones[2]),
    isVrm0,
    0,
    sign * (c.thumb * 0.85),
    0,
    lambda * 1.5,
    delta,
  );

  const fingerSets = isLeft ? LEFT_FINGER_CONFIGS : RIGHT_FINGER_CONFIGS;
  for (let i = 0; i < fingerSets.length; i++) {
    const f = fingerSets[i];
    const curl = c[f.key];
    const proxAngle = sign * (-curl * 1.28);
    const midAngle = sign * (-curl * 1.48);
    const distAngle = sign * (-curl * 1.12);
    dampWorldEuler(
      rig.getBoneNode(f.bones[0]),
      isVrm0,
      0,
      spread * f.spreadScale,
      proxAngle,
      lambda * 1.6,
      delta,
    );
    dampWorldEuler(rig.getBoneNode(f.bones[1]), isVrm0, 0, 0, midAngle, lambda * 1.6, delta);
    dampWorldEuler(rig.getBoneNode(f.bones[2]), isVrm0, 0, 0, distAngle, lambda * 1.6, delta);
  }
}

function applyLegAndFoot(
  rig: VrmRigAdapter,
  isLeft: boolean,
  legPose: LegPoseAngles,
  settings: TrackingSettings,
  lambda: number,
  delta: number,
) {
  const isVrm0 = rig.isVrm0;
  const upperLeg = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftUpperLeg : VRMHumanBoneName.RightUpperLeg,
  );
  const lowerLeg = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftLowerLeg : VRMHumanBoneName.RightLowerLeg,
  );
  const foot = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftFoot : VRMHumanBoneName.RightFoot,
  );
  const toes = rig.getBoneNode(
    isLeft ? VRMHumanBoneName.LeftToes : VRMHumanBoneName.RightToes,
  );

  if (settings.legsEnabled && legPose.detected) {
    dampWorldEuler(
      upperLeg,
      isVrm0,
      legPose.upperPitch,
      legPose.upperYaw,
      legPose.upperRoll,
      lambda * 0.9,
      delta,
    );
    dampWorldEuler(lowerLeg, isVrm0, legPose.kneeBend, 0, 0, lambda * 0.95, delta);
    dampWorldEuler(foot, isVrm0, legPose.footPitch, 0, legPose.footRoll, lambda * 0.95, delta);
    dampWorldEuler(toes, isVrm0, Math.max(0, -legPose.footPitch * 0.35), 0, 0, lambda * 0.9, delta);
  } else {
    dampWorldEuler(upperLeg, isVrm0, 0, 0, 0, lambda * 0.45, delta);
    dampWorldEuler(lowerLeg, isVrm0, 0, 0, 0, lambda * 0.45, delta);
    dampWorldEuler(foot, isVrm0, 0, 0, 0, lambda * 0.45, delta);
    dampWorldEuler(toes, isVrm0, 0, 0, 0, lambda * 0.45, delta);
  }
}

export function applyTrackingToVrm(
  rig: VrmRigAdapter,
  frame: TrackingFrame,
  settings: TrackingSettings,
  manualExpressions: Record<string, number>,
  elapsedTime: number,
  delta: number,
) {
  const isVrm0 = rig.isVrm0;
  const lambda = THREE.MathUtils.lerp(28, 7, THREE.MathUtils.clamp(settings.smoothing, 0, 0.95));
  const breath = settings.breathing ? Math.sin(elapsedTime * 1.7) : 0;

  const hips = rig.getBoneNode(VRMHumanBoneName.Hips);
  const spine = rig.getBoneNode(VRMHumanBoneName.Spine);
  const chest = rig.getBoneNode(VRMHumanBoneName.Chest);
  const neck = rig.getBoneNode(VRMHumanBoneName.Neck);
  const head = rig.getBoneNode(VRMHumanBoneName.Head);

  const bodyOn = settings.bodyEnabled && frame.body.detected;
  const faceOn = settings.faceEnabled && frame.faceDetected;

  // Hips lateral & crouch offset
  if (hips) {
    if (bodyOn) {
      const hipSignX = isVrm0 ? -1 : 1;
      _targetHipPos.set(
        rig.restHipPosition.x + frame.body.hipOffset.x * hipSignX,
        rig.restHipPosition.y + frame.body.hipOffset.y,
        rig.restHipPosition.z,
      );
    } else {
      _targetHipPos.copy(rig.restHipPosition);
    }
    const posAlpha = 1 - Math.exp(-lambda * 0.6 * delta);
    hips.position.lerp(_targetHipPos, posAlpha);

    // Subtle hip counter-twist/tilt with body
    dampWorldEuler(
      hips,
      isVrm0,
      bodyOn ? frame.body.spine.pitch * 0.25 : 0,
      bodyOn ? frame.body.spine.yaw * 0.35 : 0,
      bodyOn ? frame.body.spine.roll * 0.2 : 0,
      lambda * 0.55,
      delta,
    );
  }

  const sens = settings.headSensitivity;
  const headPitch = faceOn ? THREE.MathUtils.clamp(frame.headRotation.pitch * sens, -0.7, 0.7) : 0;
  const headYaw = faceOn ? THREE.MathUtils.clamp(frame.headRotation.yaw * sens, -0.9, 0.9) : 0;
  const headRoll = faceOn ? THREE.MathUtils.clamp(frame.headRotation.roll * sens, -0.6, 0.6) : 0;

  const spinePitch = (bodyOn ? frame.body.spine.pitch : 0) + breath * 0.015;
  const spineYaw = (bodyOn ? frame.body.spine.yaw : faceOn ? headYaw * 0.12 : 0);
  const spineRoll = (bodyOn ? frame.body.spine.roll : faceOn ? headRoll * 0.08 : 0);

  const chestPitch = (bodyOn ? frame.body.chest.pitch : 0) + breath * 0.022;
  const chestYaw = (bodyOn ? frame.body.chest.yaw : faceOn ? headYaw * 0.15 : 0);
  const chestRoll = (bodyOn ? frame.body.chest.roll : faceOn ? headRoll * 0.12 : 0);

  dampWorldEuler(spine, isVrm0, spinePitch, spineYaw, spineRoll, lambda * 0.6, delta);
  dampWorldEuler(chest, isVrm0, chestPitch, chestYaw, chestRoll, lambda * 0.65, delta);

  // Subtract torso contribution slightly so head stays stable in world when torso leans
  const compPitch = bodyOn ? headPitch - (spinePitch + chestPitch) * 0.35 : headPitch;
  const compYaw = bodyOn ? headYaw - (spineYaw + chestYaw) * 0.4 : headYaw;
  const compRoll = bodyOn ? headRoll - (spineRoll + chestRoll) * 0.35 : headRoll;

  if (faceOn) {
    dampWorldEuler(neck, isVrm0, compPitch * 0.35, compYaw * 0.33, compRoll * 0.32, lambda * 1.15, delta);
    dampWorldEuler(head, isVrm0, compPitch * 0.65, compYaw * 0.68, compRoll * 0.68, lambda * 1.3, delta);
  } else {
    dampWorldEuler(neck, isVrm0, breath * 0.012, 0, 0, lambda * 0.45, delta);
    dampWorldEuler(head, isVrm0, breath * 0.008, 0, 0, lambda * 0.45, delta);
  }

  const leftEye = rig.getBoneNode(VRMHumanBoneName.LeftEye);
  const rightEye = rig.getBoneNode(VRMHumanBoneName.RightEye);
  if (faceOn) {
    const gx = THREE.MathUtils.clamp(frame.eyeLook.y * 0.24, -0.24, 0.24);
    const gy = THREE.MathUtils.clamp(frame.eyeLook.x * 0.28, -0.28, 0.28);
    dampWorldEuler(leftEye, isVrm0, gx, gy, 0, lambda * 1.6, delta);
    dampWorldEuler(rightEye, isVrm0, gx, gy, 0, lambda * 1.6, delta);
  } else {
    dampWorldEuler(leftEye, isVrm0, 0, 0, 0, lambda * 0.6, delta);
    dampWorldEuler(rightEye, isVrm0, 0, 0, 0, lambda * 0.6, delta);
  }

  applyHandAndArm(rig, true, frame.leftHand, frame.body.leftArm, settings, lambda, delta, breath);
  applyHandAndArm(rig, false, frame.rightHand, frame.body.rightArm, settings, lambda, delta, breath);

  applyLegAndFoot(rig, true, frame.body.leftLeg, settings, lambda, delta);
  applyLegAndFoot(rig, false, frame.body.rightLeg, settings, lambda, delta);

  // Blinking
  const blinkCycle = elapsedTime % 4.2;
  const autoBlinkWeight =
    settings.autoBlink && blinkCycle > 4.02
      ? Math.sin(((blinkCycle - 4.02) / 0.18) * Math.PI)
      : 0;

  const rawBlinkL = faceOn ? THREE.MathUtils.smoothstep(frame.blinkLeft, 0.15, 0.62) : autoBlinkWeight;
  const rawBlinkR = faceOn ? THREE.MathUtils.smoothstep(frame.blinkRight, 0.15, 0.62) : autoBlinkWeight;

  const mergeExpr = (name: string, trackedVal: number) => {
    const manualVal = manualExpressions[name] ?? 0;
    rig.setExpression(name, Math.max(trackedVal, manualVal));
  };

  if (rig.hasSeparateBlinks) {
    mergeExpr(VRMExpressionPresetName.BlinkLeft, rawBlinkL);
    mergeExpr(VRMExpressionPresetName.BlinkRight, rawBlinkR);
    mergeExpr(VRMExpressionPresetName.Blink, 0);
  } else {
    mergeExpr(VRMExpressionPresetName.Blink, (rawBlinkL + rawBlinkR) * 0.5);
  }

  const micOn = settings.micLipSyncEnabled && frame.micActive;
  const mouthVal = (key: keyof TrackingFrame['mouth']) =>
    Math.max(faceOn ? frame.mouth[key] : 0, micOn ? frame.micMouth[key] : 0);

  mergeExpr(VRMExpressionPresetName.Aa, mouthVal('aa'));
  mergeExpr(VRMExpressionPresetName.Ih, mouthVal('ih'));
  mergeExpr(VRMExpressionPresetName.Ou, mouthVal('ou'));
  mergeExpr(VRMExpressionPresetName.Ee, mouthVal('ee'));
  mergeExpr(VRMExpressionPresetName.Oh, mouthVal('oh'));

  mergeExpr(VRMExpressionPresetName.Happy, faceOn ? frame.faceExpressions.happy : 0);
  mergeExpr(VRMExpressionPresetName.Angry, faceOn ? frame.faceExpressions.angry : 0);
  mergeExpr(VRMExpressionPresetName.Sad, faceOn ? frame.faceExpressions.sad : 0);
  mergeExpr(VRMExpressionPresetName.Surprised, faceOn ? frame.faceExpressions.surprised : 0);

  for (const customKey in manualExpressions) {
    if (!TRACKED_EXPRESSION_KEYS.has(customKey)) {
      rig.setExpression(customKey, manualExpressions[customKey]);
    }
  }
}
