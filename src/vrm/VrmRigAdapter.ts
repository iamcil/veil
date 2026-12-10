import * as THREE from 'three';
import { VRM, VRMHumanBoneName, VRMUtils } from '@pixiv/three-vrm';
import { LoadedAvatarEntry } from '../types/vtuber';

export interface VrmRigAdapter {
  readonly id: string;
  readonly isVrm0: boolean;
  readonly scene: THREE.Group;
  readonly meta: LoadedAvatarEntry;
  readonly restHipPosition: THREE.Vector3;
  readonly hasSeparateBlinks: boolean;
  getBoneNode(name: VRMHumanBoneName): THREE.Object3D | null;
  setExpression(name: string, weight: number): void;
  getExpressionNames(): string[];
  update(delta: number): void;
  resetPose(): void;
  dispose(): void;
}

const ALL_BONES: VRMHumanBoneName[] = [
  VRMHumanBoneName.Hips,
  VRMHumanBoneName.Spine,
  VRMHumanBoneName.Chest,
  VRMHumanBoneName.UpperChest,
  VRMHumanBoneName.Neck,
  VRMHumanBoneName.Head,
  VRMHumanBoneName.LeftEye,
  VRMHumanBoneName.RightEye,
  VRMHumanBoneName.LeftShoulder,
  VRMHumanBoneName.LeftUpperArm,
  VRMHumanBoneName.LeftLowerArm,
  VRMHumanBoneName.LeftHand,
  VRMHumanBoneName.RightShoulder,
  VRMHumanBoneName.RightUpperArm,
  VRMHumanBoneName.RightLowerArm,
  VRMHumanBoneName.RightHand,
  VRMHumanBoneName.LeftUpperLeg,
  VRMHumanBoneName.LeftLowerLeg,
  VRMHumanBoneName.LeftFoot,
  VRMHumanBoneName.LeftToes,
  VRMHumanBoneName.RightUpperLeg,
  VRMHumanBoneName.RightLowerLeg,
  VRMHumanBoneName.RightFoot,
  VRMHumanBoneName.RightToes,
  VRMHumanBoneName.LeftThumbMetacarpal,
  VRMHumanBoneName.LeftThumbProximal,
  VRMHumanBoneName.LeftThumbDistal,
  VRMHumanBoneName.LeftIndexProximal,
  VRMHumanBoneName.LeftIndexIntermediate,
  VRMHumanBoneName.LeftIndexDistal,
  VRMHumanBoneName.LeftMiddleProximal,
  VRMHumanBoneName.LeftMiddleIntermediate,
  VRMHumanBoneName.LeftMiddleDistal,
  VRMHumanBoneName.LeftRingProximal,
  VRMHumanBoneName.LeftRingIntermediate,
  VRMHumanBoneName.LeftRingDistal,
  VRMHumanBoneName.LeftLittleProximal,
  VRMHumanBoneName.LeftLittleIntermediate,
  VRMHumanBoneName.LeftLittleDistal,
  VRMHumanBoneName.RightThumbMetacarpal,
  VRMHumanBoneName.RightThumbProximal,
  VRMHumanBoneName.RightThumbDistal,
  VRMHumanBoneName.RightIndexProximal,
  VRMHumanBoneName.RightIndexIntermediate,
  VRMHumanBoneName.RightIndexDistal,
  VRMHumanBoneName.RightMiddleProximal,
  VRMHumanBoneName.RightMiddleIntermediate,
  VRMHumanBoneName.RightMiddleDistal,
  VRMHumanBoneName.RightRingProximal,
  VRMHumanBoneName.RightRingIntermediate,
  VRMHumanBoneName.RightRingDistal,
  VRMHumanBoneName.RightLittleProximal,
  VRMHumanBoneName.RightLittleIntermediate,
  VRMHumanBoneName.RightLittleDistal,
];

export function wrapPixivVrm(
  vrm: VRM,
  id: string,
  fileName: string,
  objectUrl?: string,
): VrmRigAdapter {
  const isVrm0 = vrm.meta?.metaVersion === '0';
  const name =
    vrm.meta?.metaVersion === '1'
      ? vrm.meta.name || fileName.replace(/\.vrm$/i, '')
      : vrm.meta?.title || fileName.replace(/\.vrm$/i, '');
  const author =
    vrm.meta?.metaVersion === '1'
      ? (vrm.meta.authors && vrm.meta.authors.length > 0 ? vrm.meta.authors.join(', ') : 'Unknown Author')
      : vrm.meta?.author || 'Unknown Author';

  const expressionNames = vrm.expressionManager
    ? Object.keys(vrm.expressionManager.expressionMap)
    : [];

  const boneCache = new Map<VRMHumanBoneName, THREE.Object3D | null>();
  let boneCount = 0;
  for (const boneName of ALL_BONES) {
    const node = vrm.humanoid?.getNormalizedBoneNode(boneName) ?? null;
    boneCache.set(boneName, node);
    if (node) {
      boneCount++;
    }
  }

  vrm.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.frustumCulled = false;
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const meta: LoadedAvatarEntry = {
    id,
    name,
    author,
    version: isVrm0 ? 'VRM 0.x' : 'VRM 1.0',
    kind: 'vrm',
    fileName,
    boneCount,
    expressionNames,
    objectUrl,
  };

  const hasSeparateBlinks =
    expressionNames.includes('blinkLeft') && expressionNames.includes('blinkRight');
  const hipsNode = boneCache.get(VRMHumanBoneName.Hips) ?? null;
  const restHipPosition = hipsNode ? hipsNode.position.clone() : new THREE.Vector3(0, 0.9, 0);

  return {
    id,
    isVrm0,
    scene: vrm.scene,
    meta,
    restHipPosition,
    hasSeparateBlinks,
    getBoneNode(boneName: VRMHumanBoneName) {
      if (boneCache.has(boneName)) {
        return boneCache.get(boneName) ?? null;
      }
      const node = vrm.humanoid?.getNormalizedBoneNode(boneName) ?? null;
      boneCache.set(boneName, node);
      return node;
    },
    setExpression(exprName: string, weight: number) {
      if (!vrm.expressionManager) return;
      vrm.expressionManager.setValue(exprName, THREE.MathUtils.clamp(weight, 0, 1));
    },
    getExpressionNames() {
      return expressionNames;
    },
    update(delta: number) {
      vrm.update(delta);
    },
    resetPose() {
      vrm.humanoid?.resetNormalizedPose();
      if (hipsNode) {
        hipsNode.position.copy(restHipPosition);
      }
      if (vrm.expressionManager) {
        for (const expr of expressionNames) {
          vrm.expressionManager.setValue(expr, 0);
        }
      }
    },
    dispose() {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}
