import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VrmRigAdapter, wrapPixivVrm } from './VrmRigAdapter';
import { addLog } from '../lib/logger';

export async function loadVrmFromFile(file: File, existingId?: string): Promise<VrmRigAdapter> {
  addLog('info', 'VRM', `Loading "${file.name}" (${(file.size / 1024 / 1024).toFixed(2)} MB)...`);
  const objectUrl = URL.createObjectURL(file);

  const loader = new GLTFLoader();
  loader.crossOrigin = 'anonymous';
  loader.register((parser) => new VRMLoaderPlugin(parser));

  try {
    const gltf = await loader.loadAsync(objectUrl);
    const vrm = gltf.userData.vrm;

    if (!vrm) {
      URL.revokeObjectURL(objectUrl);
      throw new Error('The selected file does not contain valid VRM humanoid metadata.');
    }

    if (vrm.meta?.metaVersion === '0') {
      VRMUtils.rotateVRM0(vrm);
      addLog('info', 'VRM', 'Applied VRM 0.x 180° orientation alignment.');
    }

    // Ensure normalized bones propagate to raw skeleton every frame
    if (vrm.humanoid) {
      vrm.humanoid.autoUpdateHumanBones = true;
    }

    const id = existingId || `vrm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const rig = wrapPixivVrm(vrm, id, file.name, objectUrl);

    addLog(
      'success',
      'VRM',
      `Loaded "${rig.meta.name}" (${rig.meta.version})`,
      `${rig.meta.boneCount} humanoid bones · ${rig.meta.expressionNames.length} expressions`,
    );

    return rig;
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    const msg = err instanceof Error ? err.message : 'Failed to parse VRM model.';
    addLog('error', 'VRM', `Failed to load "${file.name}"`, msg);
    throw err instanceof Error ? err : new Error(msg);
  }
}
