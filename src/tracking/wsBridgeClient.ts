import { BodyTrackingPose, TrackingFrame } from '../types/vtuber';

export interface BridgePacket {
  head?: { pitch?: number; yaw?: number; roll?: number };
  eyeLook?: { x?: number; y?: number };
  blinkLeft?: number;
  blinkRight?: number;
  blink?: number;
  mouth?: Partial<TrackingFrame['mouth']>;
  expressions?: Partial<TrackingFrame['faceExpressions']>;
  blendshapes?: Record<string, number>;
  leftHand?: Partial<TrackingFrame['leftHand']>;
  rightHand?: Partial<TrackingFrame['rightHand']>;
  body?: Partial<Omit<BodyTrackingPose, 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'>> & {
    leftArm?: Partial<BodyTrackingPose['leftArm']>;
    rightArm?: Partial<BodyTrackingPose['rightArm']>;
    leftLeg?: Partial<BodyTrackingPose['leftLeg']>;
    rightLeg?: Partial<BodyTrackingPose['rightLeg']>;
  };
}

export function applyBridgePacket(pkt: BridgePacket, target: TrackingFrame): void {
  target.timestamp = performance.now();

  if (pkt.head) {
    target.faceDetected = true;
    if (typeof pkt.head.pitch === 'number') target.headRotation.pitch = pkt.head.pitch;
    if (typeof pkt.head.yaw === 'number') target.headRotation.yaw = pkt.head.yaw;
    if (typeof pkt.head.roll === 'number') target.headRotation.roll = pkt.head.roll;
  }

  if (pkt.eyeLook) {
    if (typeof pkt.eyeLook.x === 'number') target.eyeLook.x = pkt.eyeLook.x;
    if (typeof pkt.eyeLook.y === 'number') target.eyeLook.y = pkt.eyeLook.y;
  }

  if (typeof pkt.blink === 'number') {
    target.blinkLeft = pkt.blink;
    target.blinkRight = pkt.blink;
  }
  if (typeof pkt.blinkLeft === 'number') target.blinkLeft = pkt.blinkLeft;
  if (typeof pkt.blinkRight === 'number') target.blinkRight = pkt.blinkRight;

  if (pkt.mouth) {
    Object.assign(target.mouth, pkt.mouth);
  }
  if (pkt.expressions) {
    Object.assign(target.faceExpressions, pkt.expressions);
  }

  if (pkt.blendshapes) {
    target.faceDetected = true;
    const b = pkt.blendshapes;
    if (typeof b.eyeBlinkLeft === 'number') target.blinkLeft = b.eyeBlinkLeft;
    if (typeof b.eyeBlinkRight === 'number') target.blinkRight = b.eyeBlinkRight;
    if (typeof b.jawOpen === 'number') target.mouth.aa = Math.min(1, b.jawOpen * 1.25);
    if (typeof b.mouthFunnel === 'number') target.mouth.oh = b.mouthFunnel;
    if (typeof b.mouthPucker === 'number') target.mouth.ou = b.mouthPucker;
    const smile = ((b.mouthSmileLeft ?? 0) + (b.mouthSmileRight ?? 0)) * 0.5;
    if (smile > 0) target.faceExpressions.happy = Math.min(1, smile * 1.2);
  }

  if (pkt.leftHand) {
    target.leftHand = {
      ...target.leftHand,
      ...pkt.leftHand,
      detected: pkt.leftHand.detected ?? true,
      wristPosition: {
        ...target.leftHand.wristPosition,
        ...(pkt.leftHand.wristPosition ?? {}),
      },
      wristRotation: {
        ...target.leftHand.wristRotation,
        ...(pkt.leftHand.wristRotation ?? {}),
      },
      curls: {
        ...target.leftHand.curls,
        ...(pkt.leftHand.curls ?? {}),
      },
    };
  }

  if (pkt.rightHand) {
    target.rightHand = {
      ...target.rightHand,
      ...pkt.rightHand,
      detected: pkt.rightHand.detected ?? true,
      wristPosition: {
        ...target.rightHand.wristPosition,
        ...(pkt.rightHand.wristPosition ?? {}),
      },
      wristRotation: {
        ...target.rightHand.wristRotation,
        ...(pkt.rightHand.wristRotation ?? {}),
      },
      curls: {
        ...target.rightHand.curls,
        ...(pkt.rightHand.curls ?? {}),
      },
    };
  }

  if (pkt.body) {
    target.body.detected = pkt.body.detected ?? true;
    if (pkt.body.hipOffset) Object.assign(target.body.hipOffset, pkt.body.hipOffset);
    if (pkt.body.spine) Object.assign(target.body.spine, pkt.body.spine);
    if (pkt.body.chest) Object.assign(target.body.chest, pkt.body.chest);
    if (pkt.body.leftArm) {
      target.body.leftArm = {
        ...target.body.leftArm,
        ...pkt.body.leftArm,
        detected: pkt.body.leftArm.detected ?? true,
      };
    }
    if (pkt.body.rightArm) {
      target.body.rightArm = {
        ...target.body.rightArm,
        ...pkt.body.rightArm,
        detected: pkt.body.rightArm.detected ?? true,
      };
    }
    if (pkt.body.leftLeg) {
      target.body.leftLeg = {
        ...target.body.leftLeg,
        ...pkt.body.leftLeg,
        detected: pkt.body.leftLeg.detected ?? true,
      };
    }
    if (pkt.body.rightLeg) {
      target.body.rightLeg = {
        ...target.body.rightLeg,
        ...pkt.body.rightLeg,
        detected: pkt.body.rightLeg.detected ?? true,
      };
    }
  }
}
