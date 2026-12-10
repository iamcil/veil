import { TrackingFrame } from '../types/vtuber';

export function sampleDemoTrackingFrame(t: number, target: TrackingFrame): void {
  target.timestamp = performance.now();
  target.faceDetected = true;

  target.headRotation.pitch = Math.sin(t * 1.1) * 0.14 + Math.sin(t * 2.7) * 0.04;
  target.headRotation.yaw = Math.sin(t * 0.75) * 0.26;
  target.headRotation.roll = Math.cos(t * 0.9) * 0.11;

  target.eyeLook.x = Math.sin(t * 0.65) * 0.35;
  target.eyeLook.y = Math.cos(t * 0.85) * 0.15;

  const blinkPhase = t % 3.6;
  const blink = blinkPhase > 3.44 ? Math.sin(((blinkPhase - 3.44) / 0.16) * Math.PI) : 0;
  target.blinkLeft = blink;
  target.blinkRight = blink;

  const speakGate = Math.max(0, Math.sin(t * 1.3));
  target.mouth.aa = speakGate * (0.35 + 0.35 * Math.sin(t * 7.2));
  target.mouth.oh = speakGate * Math.max(0, Math.cos(t * 4.9)) * 0.45;
  target.mouth.ee = speakGate * Math.max(0, Math.sin(t * 3.1)) * 0.3;
  target.mouth.ih = 0;
  target.mouth.ou = 0;

  target.faceExpressions.happy = 0.25 + Math.max(0, Math.sin(t * 0.45)) * 0.35;
  target.faceExpressions.angry = 0;
  target.faceExpressions.sad = 0;
  target.faceExpressions.surprised = Math.max(0, Math.sin(t * 0.5 - 1.5)) * 0.2;

  // Body weight shift + gentle torso sway
  const sway = Math.sin(t * 0.85);
  target.body.detected = true;
  target.body.hipOffset = { x: sway * 0.035, y: -Math.abs(sway) * 0.015 };
  target.body.spine = { pitch: 0.03, yaw: sway * 0.07, roll: -sway * 0.05 };
  target.body.chest = { pitch: 0.04, yaw: sway * 0.09, roll: -sway * 0.06 };
  target.body.leftArm.detected = false;
  target.body.rightArm.detected = false;

  // Natural leg weight shift & subtle knee flex
  const leftKnee = Math.max(0, sway) * 0.18;
  const rightKnee = Math.max(0, -sway) * 0.18;
  target.body.leftLeg = {
    detected: true,
    upperPitch: -leftKnee * 0.5,
    upperYaw: 0.04,
    upperRoll: 0.05,
    kneeBend: leftKnee,
    footPitch: leftKnee * 0.35,
    footRoll: -sway * 0.04,
  };
  target.body.rightLeg = {
    detected: true,
    upperPitch: -rightKnee * 0.5,
    upperYaw: -0.04,
    upperRoll: -0.05,
    kneeBend: rightKnee,
    footPitch: rightKnee * 0.35,
    footRoll: -sway * 0.04,
  };

  // Expressive right-hand wave + open/close fingers
  const wave = Math.sin(t * 2.8);
  target.rightHand.detected = true;
  target.rightHand.wristPosition = {
    x: -0.45 + wave * 0.14,
    y: 0.42 + Math.cos(t * 1.4) * 0.1,
    z: 0.2,
  };
  target.rightHand.wristRotation = {
    x: 0.15,
    y: 0.2,
    z: wave * 0.35,
  };
  const openWave = (Math.sin(t * 1.5) + 1) * 0.5;
  target.rightHand.curls = {
    thumb: 0.1 + openWave * 0.15,
    index: 0.05 + openWave * 0.12,
    middle: 0.06 + openWave * 0.12,
    ring: 0.08 + openWave * 0.25,
    little: 0.1 + openWave * 0.3,
  };
  target.rightHand.spread = 0.35;

  // Left hand gentle gesture
  target.leftHand.detected = true;
  target.leftHand.wristPosition = {
    x: 0.48,
    y: -0.08 + Math.sin(t * 1.2) * 0.14,
    z: 0.15,
  };
  target.leftHand.wristRotation = {
    x: 0.08,
    y: -0.15,
    z: Math.sin(t * 1.2) * 0.15,
  };
  const fistCycle = (Math.sin(t * 1.1) + 1) * 0.5;
  target.leftHand.curls = {
    thumb: 0.25 + fistCycle * 0.4,
    index: 0.15 + fistCycle * 0.65,
    middle: 0.2 + fistCycle * 0.7,
    ring: 0.25 + fistCycle * 0.72,
    little: 0.3 + fistCycle * 0.75,
  };
  target.leftHand.spread = 0.2 * (1 - fistCycle);
}
