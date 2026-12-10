import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, FolderOpen, Upload } from 'lucide-react';
import { Button } from './ui/Primitives';
import {
  CameraPreset,
  StageSettings,
  TrackingFrame,
  TrackingSettings,
} from '../types/vtuber';
import { VrmRigAdapter } from '../vrm/VrmRigAdapter';
import { applyTrackingToVrm } from '../vrm/applyTrackingToVrm';
import { addLog } from '../lib/logger';

interface VrmStageCanvasProps {
  rig: VrmRigAdapter | null;
  trackingFrameRef: React.MutableRefObject<TrackingFrame>;
  trackingSettings: TrackingSettings;
  stageSettings: StageSettings;
  manualExpressions: Record<string, number>;
  cameraPresetRequest: { preset: CameraPreset; nonce: number } | null;
  onDropVrmFile: (file: File) => void;
  vrmLoading?: boolean;
  onImportClick?: () => void;
  externalDraggingFile?: boolean;
  isObsOutput?: boolean;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function computeCameraTarget(
  rigScene: THREE.Group | null,
  preset: CameraPreset,
): { pos: THREE.Vector3; target: THREE.Vector3 } {
  if (!rigScene) {
    return {
      pos: new THREE.Vector3(0, 1.35, 1.65),
      target: new THREE.Vector3(0, 1.18, 0),
    };
  }
  rigScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rigScene);
  if (box.isEmpty()) {
    return {
      pos: new THREE.Vector3(0, 1.38, 1.45),
      target: new THREE.Vector3(0, 1.25, 0),
    };
  }
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const minY = box.min.y;
  const h = Math.max(0.5, size.y);

  if (preset === 'face') {
    const y = minY + h * 0.87;
    return {
      pos: new THREE.Vector3(0, y + 0.02, Math.max(0.65, h * 0.45)),
      target: new THREE.Vector3(0, y, 0),
    };
  }
  if (preset === 'bust') {
    const y = minY + h * 0.74;
    return {
      pos: new THREE.Vector3(0, y + 0.05, Math.max(1.05, h * 0.8)),
      target: new THREE.Vector3(0, y, 0),
    };
  }
  return {
    pos: new THREE.Vector3(0, center.y + h * 0.08, Math.max(1.9, h * 1.48)),
    target: new THREE.Vector3(0, center.y, 0),
  };
}

export const VrmStageCanvas: React.FC<VrmStageCanvasProps> = ({
  rig,
  trackingFrameRef,
  trackingSettings,
  stageSettings,
  manualExpressions,
  cameraPresetRequest,
  onDropVrmFile,
  vrmLoading = false,
  onImportClick,
  externalDraggingFile = false,
  isObsOutput = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const isDragging = draggingFile || externalDraggingFile;

  const rigRef = useRef<VrmRigAdapter | null>(rig);
  const trackingSettingsRef = useRef<TrackingSettings>(trackingSettings);
  const stageSettingsRef = useRef<StageSettings>(stageSettings);
  const manualExpressionsRef = useRef<Record<string, number>>(manualExpressions);

  useEffect(() => {
    trackingSettingsRef.current = trackingSettings;
    stageSettingsRef.current = stageSettings;
    manualExpressionsRef.current = manualExpressions;
  }, [trackingSettings, stageSettings, manualExpressions]);

  const sceneRefs = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    avatarAnchor: THREE.Group;
    shadowPlane: THREE.Mesh;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    gridHelper: THREE.GridHelper | null;
    camTransition: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    };
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let rendererLabel = 'Unknown GPU';
    const isSoftwareGl = (() => {
      const cached = (window as unknown as { __veilSoftwareWebgl?: boolean }).__veilSoftwareWebgl;
      if (typeof cached === 'boolean') return cached;
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) {
        (window as unknown as { __veilSoftwareWebgl?: boolean }).__veilSoftwareWebgl = true;
        return true;
      }
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      rendererLabel = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      const sw = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererLabel);
      (window as unknown as { __veilSoftwareWebgl?: boolean }).__veilSoftwareWebgl = sw;
      return sw;
    })();

    addLog(
      'info',
      'System',
      `3D Stage initialized (${isSoftwareGl ? 'Software WebGL' : 'Hardware WebGL'})`,
      rendererLabel,
    );

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
      addLog('error', 'System', 'WebGL rendering context lost.');
    };
    const onContextRestored = () => {
      setContextLost(false);
      addLog('success', 'System', 'WebGL rendering context restored.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.08, 40);
    camera.position.set(0, 1.35, 1.65);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.45;
    controls.maxDistance = 6.0;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.target.set(0, 1.18, 0);

    const camTransition = {
      active: false,
      goalPos: new THREE.Vector3(),
      goalTarget: new THREE.Vector3(),
    };

    controls.addEventListener('start', () => {
      camTransition.active = false;
    });

    const hemiLight = new THREE.HemisphereLight(0xeef2ff, 0x27272a, 0.65);
    hemiLight.position.set(0, 6, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.35);
    keyLight.position.set(1.8, 3.2, 2.6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -1.8;
    keyLight.shadow.camera.right = 1.8;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0e7ff, 0.85);
    rimLight.position.set(-1.6, 2.4, -2.2);
    scene.add(rimLight);

    const contactShadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    shadowPlane.visible = Boolean(rigRef.current);
    scene.add(shadowPlane);

    const gridHelper = new THREE.GridHelper(10, 24, 0x3f3f46, 0x1f1f23);
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.65;
    scene.add(gridHelper);

    const avatarAnchor = new THREE.Group();
    scene.add(avatarAnchor);
    if (rigRef.current) {
      avatarAnchor.add(rigRef.current.scene);
      const initCam = computeCameraTarget(rigRef.current.scene, 'bust');
      camera.position.copy(initCam.pos);
      controls.target.copy(initCam.target);
      controls.update();
    }

    sceneRefs.current = {
      renderer,
      scene,
      camera,
      controls,
      avatarAnchor,
      shadowPlane,
      keyLight,
      hemiLight,
      rimLight,
      gridHelper,
      camTransition,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const applyStageStyle = (st: StageSettings) => {
      if (st.backdrop === 'transparent') {
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
      } else {
        let bgHex = 0x0a0a0a;
        if (st.backdrop === 'chroma-green') bgHex = 0x00b140;
        else if (st.backdrop === 'chroma-blue') bgHex = 0x0047bb;

        renderer.setClearColor(bgHex, 1);
        if (!(scene.background instanceof THREE.Color)) {
          scene.background = new THREE.Color(bgHex);
        } else {
          scene.background.setHex(bgHex);
        }

        if (st.backdrop === 'grid' || st.backdrop === 'canvas') {
          if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
            scene.fog = new THREE.FogExp2(bgHex, 0.09);
          } else {
            scene.fog.color.setHex(bgHex);
            scene.fog.density = 0.09;
          }
        } else {
          scene.fog = null;
        }
      }

      if (sceneRefs.current?.gridHelper) {
        const showGrid =
          st.showFloorGrid && (st.backdrop === 'grid' || st.backdrop === 'canvas');
        sceneRefs.current.gridHelper.visible = showGrid;
      }

      let keyColor = 0xfffaf2;
      let fillSky = 0xeef2ff;
      const fillGround = 0x18181b;
      let rimColor = 0xe0e7ff;
      let keyScale = 1;
      let fillScale = 1;
      let rimScale = 1;

      if (st.lighting === 'high-contrast') {
        keyColor = 0xffffff;
        keyScale = 1.3;
        fillScale = 0.35;
        rimScale = 1.35;
      } else if (st.lighting === 'editorial') {
        keyColor = 0xffeedd;
        fillSky = 0xdbeafe;
        rimColor = 0xfef3c7;
        keyScale = 1.1;
        fillScale = 0.85;
      } else if (st.lighting === 'flat') {
        keyScale = 0.65;
        fillScale = 1.5;
        rimScale = 0.25;
      }

      keyLight.color.setHex(keyColor);
      keyLight.intensity = st.keyIntensity * keyScale;
      hemiLight.color.setHex(fillSky);
      hemiLight.groundColor.setHex(fillGround);
      hemiLight.intensity = st.fillIntensity * fillScale;
      rimLight.color.setHex(rimColor);
      rimLight.intensity = st.rimIntensity * rimScale;
    };

    applyStageStyle(stageSettingsRef.current);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.elapsedTime;

      const activeRig = rigRef.current;
      if (activeRig) {
        applyTrackingToVrm(
          activeRig,
          trackingFrameRef.current,
          trackingSettingsRef.current,
          manualExpressionsRef.current,
          elapsed,
          delta,
        );
        activeRig.update(delta);
      }

      if (camTransition.active) {
        const alpha = 1 - Math.exp(-8 * delta);
        camera.position.lerp(camTransition.goalPos, alpha);
        controls.target.lerp(camTransition.goalTarget, alpha);
        if (
          camera.position.distanceTo(camTransition.goalPos) < 0.004 &&
          controls.target.distanceTo(camTransition.goalTarget) < 0.004
        ) {
          camera.position.copy(camTransition.goalPos);
          controls.target.copy(camTransition.goalTarget);
          camTransition.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      envTexture.dispose();
      contactShadowTex.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      gridHelper.geometry.dispose();
      (gridHelper.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, [trackingFrameRef]);

  useEffect(() => {
    const prev = rigRef.current;
    rigRef.current = rig;
    const refs = sceneRefs.current;
    if (!refs) return;

    if (prev && prev !== rig) {
      refs.avatarAnchor.remove(prev.scene);
    }
    if (rig && !refs.avatarAnchor.children.includes(rig.scene)) {
      refs.avatarAnchor.add(rig.scene);
    }
    refs.shadowPlane.visible = Boolean(rig);

    const { pos, target } = computeCameraTarget(rig ? rig.scene : null, 'bust');
    refs.camTransition.goalPos.copy(pos);
    refs.camTransition.goalTarget.copy(target);
    refs.camTransition.active = true;
  }, [rig]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const { renderer, scene, gridHelper, keyLight, hemiLight, rimLight } = refs;

    if (stageSettings.backdrop === 'transparent') {
      scene.background = null;
      scene.fog = null;
      renderer.setClearColor(0x000000, 0);
    } else {
      let bgHex = 0x0a0a0a;
      if (stageSettings.backdrop === 'chroma-green') bgHex = 0x00b140;
      else if (stageSettings.backdrop === 'chroma-blue') bgHex = 0x0047bb;

      renderer.setClearColor(bgHex, 1);
      if (!(scene.background instanceof THREE.Color)) {
        scene.background = new THREE.Color(bgHex);
      } else {
        scene.background.setHex(bgHex);
      }

      if (stageSettings.backdrop === 'grid' || stageSettings.backdrop === 'canvas') {
        if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
          scene.fog = new THREE.FogExp2(bgHex, 0.09);
        } else {
          scene.fog.color.setHex(bgHex);
          scene.fog.density = 0.09;
        }
      } else {
        scene.fog = null;
      }
    }

    if (gridHelper) {
      gridHelper.visible =
        stageSettings.showFloorGrid &&
        (stageSettings.backdrop === 'grid' || stageSettings.backdrop === 'canvas');
    }

    let keyColor = 0xfffaf2;
    let fillSky = 0xeef2ff;
    let rimColor = 0xe0e7ff;
    let keyScale = 1;
    let fillScale = 1;
    let rimScale = 1;

    if (stageSettings.lighting === 'high-contrast') {
      keyColor = 0xffffff;
      keyScale = 1.3;
      fillScale = 0.35;
      rimScale = 1.35;
    } else if (stageSettings.lighting === 'editorial') {
      keyColor = 0xffeedd;
      fillSky = 0xdbeafe;
      rimColor = 0xfef3c7;
      keyScale = 1.1;
      fillScale = 0.85;
    } else if (stageSettings.lighting === 'flat') {
      keyScale = 0.65;
      fillScale = 1.5;
      rimScale = 0.25;
    }

    keyLight.color.setHex(keyColor);
    keyLight.intensity = stageSettings.keyIntensity * keyScale;
    hemiLight.color.setHex(fillSky);
    hemiLight.groundColor.setHex(0x18181b);
    hemiLight.intensity = stageSettings.fillIntensity * fillScale;
    rimLight.color.setHex(rimColor);
    rimLight.intensity = stageSettings.rimIntensity * rimScale;
  }, [stageSettings]);

  useEffect(() => {
    if (!cameraPresetRequest) return;
    const refs = sceneRefs.current;
    if (!refs) return;
    const { pos, target } = computeCameraTarget(
      rigRef.current ? rigRef.current.scene : null,
      cameraPresetRequest.preset,
    );
    refs.camTransition.goalPos.copy(pos);
    refs.camTransition.goalTarget.copy(target);
    refs.camTransition.active = true;
  }, [cameraPresetRequest]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!draggingFile) setDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onDropVrmFile(file);
    }
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${
        !isObsOutput && stageSettings.backdrop === 'transparent' ? 'stage-transparent-checker' : ''
      }`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div ref={mountRef} className="absolute inset-0" />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas p-6">
          <div className="max-w-sm rounded-xl border border-line bg-surface p-6 text-center space-y-2">
            <div className="font-display text-base font-semibold text-ink-strong">
              WebGL Context Suspended
            </div>
            <p className="text-xs text-ink-subtle">
              The 3D graphics context was interrupted by your browser. Reload or restore GPU
              acceleration to resume rendering.
            </p>
          </div>
        </div>
      )}

      {!isObsOutput && !rig && !isDragging && !contextLost && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto w-full max-w-64 rounded-xl border border-line bg-surface-glass backdrop-blur-md p-5 flex flex-col items-center text-center gap-3">
            <div className="h-9 w-9 rounded-lg border border-line bg-subtle flex items-center justify-center text-ink-strong">
              <Box size={16} strokeWidth={1.75} />
            </div>
            <div className="space-y-0.5">
              <div className="font-display text-sm font-semibold text-ink-strong">
                {vrmLoading ? 'Loading Avatar...' : 'No 3D Avatar'}
              </div>
              <div className="font-mono text-2xs text-ink-faint">Drop .vrm file</div>
            </div>
            {onImportClick && (
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                loading={vrmLoading}
                onClick={onImportClick}
              >
                <FolderOpen size={13} strokeWidth={1.75} />
                <span>Import .vrm</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {isDragging && (
        <div className="pointer-events-none absolute inset-4 z-30 rounded-xl border border-dashed border-line-focus bg-surface/95 flex flex-col items-center justify-center gap-2">
          <div className="h-10 w-10 rounded-lg border border-line bg-subtle flex items-center justify-center text-ink-strong">
            <Upload size={18} strokeWidth={1.75} />
          </div>
          <div className="font-display text-sm font-semibold text-ink-strong">
            Drop .vrm model
          </div>
        </div>
      )}
    </div>
  );
};
