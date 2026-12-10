import React, { useEffect, useRef, useState } from 'react';
import { Move, X } from 'lucide-react';
import { VrmStageCanvas } from './VrmStageCanvas';
import { Vtuber2dStageCanvas } from './Vtuber2dStageCanvas';
import { PngTuberStageCanvas } from './PngTuberStageCanvas';
import {
  CameraPreset,
  createEmptyTrackingFrame,
  DEFAULT_PNGTUBER_SETTINGS,
  DEFAULT_PNGTUBER_SPRITES,
  DEFAULT_STAGE_SETTINGS,
  DEFAULT_TRACKING_SETTINGS,
  DEFAULT_VTUBER_2D_LAYERS,
  DEFAULT_VTUBER_2D_SETTINGS,
  PngTuberSettings,
  PngTuberSprites,
  StageSettings,
  StudioMode,
  TrackingFrame,
  TrackingSettings,
  TrackingSourceMode,
  Vtuber2dLayers,
  Vtuber2dSettings,
} from '../types/vtuber';
import { VrmRigAdapter } from '../vrm/VrmRigAdapter';
import { loadVrmFromFile } from '../vrm/loadVrmModel';
import {
  loadAll2dLayerAssets,
  loadAllPngSpriteAssets,
  loadAllVrmAssets,
  loadStudioPrefs,
} from '../lib/storage';
import { createObsBroadcastChannel, ObsSyncMessage } from '../lib/obsSync';
import { closeWindow, startWindowDragging } from '../lib/tauri';

export const ObsOutputView: React.FC = () => {
  const [initialPrefs] = useState(() => loadStudioPrefs());

  const [studioMode, setStudioMode] = useState<StudioMode>(initialPrefs.studioMode);
  const [activeAvatarId, setActiveAvatarId] = useState<string | null>(initialPrefs.activeAvatarId);
  const [trackingMode, setTrackingMode] = useState<TrackingSourceMode>('idle');
  const [trackingSettings, setTrackingSettings] = useState<TrackingSettings>(
    initialPrefs.trackingSettings ?? DEFAULT_TRACKING_SETTINGS,
  );
  const [stageSettings, setStageSettings] = useState<StageSettings>({
    ...(initialPrefs.stageSettings ?? DEFAULT_STAGE_SETTINGS),
    backdrop: 'transparent',
    showFloorGrid: false,
  });
  const [vtuber2dSettings, setVtuber2dSettings] = useState<Vtuber2dSettings>(
    initialPrefs.vtuber2dSettings ?? DEFAULT_VTUBER_2D_SETTINGS,
  );
  const [pngSettings, setPngSettings] = useState<PngTuberSettings>(
    initialPrefs.pngSettings ?? DEFAULT_PNGTUBER_SETTINGS,
  );
  const [manualExpressions, setManualExpressions] = useState<Record<string, number>>({});
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: CameraPreset;
    nonce: number;
  } | null>(null);
  const [obsTransparent, setObsTransparent] = useState(true);
  const [assetsVersion, setAssetsVersion] = useState(0);

  const [activeRig, setActiveRig] = useState<VrmRigAdapter | null>(null);
  const rigsMapRef = useRef<Map<string, VrmRigAdapter>>(new Map());
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const [vtuber2dLayers, setVtuber2dLayers] = useState<Vtuber2dLayers>(DEFAULT_VTUBER_2D_LAYERS);
  const [pngSprites, setPngSprites] = useState<PngTuberSprites>(DEFAULT_PNGTUBER_SPRITES);

  const trackingFrameRef = useRef<TrackingFrame>(createEmptyTrackingFrame());
  const micLevelRef = useRef<number>(0);

  // Mark document as transparent OBS mode
  useEffect(() => {
    document.documentElement.classList.add('obs-mode');
    document.title = 'Veil — OBS Output';
    return () => {
      document.documentElement.classList.remove('obs-mode');
    };
  }, []);

  // Hydrate VRM, 2D layers, and PNG sprites from IndexedDB
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      const [vrmRecords, layerRecords, pngRecords] = await Promise.all([
        loadAllVrmAssets(),
        loadAll2dLayerAssets(),
        loadAllPngSpriteAssets(),
      ]);
      if (cancelled) return;

      const next2d: Vtuber2dLayers = { ...DEFAULT_VTUBER_2D_LAYERS };
      for (const rec of layerRecords) {
        const url = URL.createObjectURL(rec.blob);
        objectUrlsRef.current.add(url);
        next2d[rec.key] = { name: rec.name, url };
      }
      setVtuber2dLayers(next2d);

      const nextPng: PngTuberSprites = { ...DEFAULT_PNGTUBER_SPRITES };
      for (const rec of pngRecords) {
        const url = URL.createObjectURL(rec.blob);
        objectUrlsRef.current.add(url);
        nextPng[rec.key] = { name: rec.name, url };
      }
      setPngSprites(nextPng);

      const validIds = new Set(vrmRecords.map((r) => r.id));
      for (const [id, rig] of rigsMapRef.current.entries()) {
        if (!validIds.has(id)) {
          rig.dispose();
          rigsMapRef.current.delete(id);
        }
      }

      for (const rec of vrmRecords) {
        if (cancelled) break;
        if (!rigsMapRef.current.has(rec.id)) {
          try {
            const file = new File([rec.blob], rec.fileName, { type: rec.blob.type });
            const rig = await loadVrmFromFile(file, rec.id);
            if (cancelled) {
              rig.dispose();
              break;
            }
            rigsMapRef.current.set(rig.id, rig);
          } catch {
            // Ignore unreadable cached VRM
          }
        }
      }

      if (!cancelled) {
        const chosen = activeAvatarId
          ? rigsMapRef.current.get(activeAvatarId) ?? null
          : null;
        setActiveRig(chosen);
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [assetsVersion, activeAvatarId]);

  useEffect(() => {
    const rigsMap = rigsMapRef.current;
    const objectUrls = objectUrlsRef.current;
    return () => {
      for (const r of rigsMap.values()) {
        r.dispose();
      }
      rigsMap.clear();
      for (const u of objectUrls) {
        URL.revokeObjectURL(u);
      }
      objectUrls.clear();
    };
  }, []);

  // Listen for live state and 60fps tracking frames from main studio window
  useEffect(() => {
    const channel = createObsBroadcastChannel();
    if (!channel) return;

    channel.onmessage = (event: MessageEvent<ObsSyncMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'frame') {
        Object.assign(trackingFrameRef.current, msg.payload);
        micLevelRef.current = Math.max(
          msg.payload.micMouth.aa,
          msg.payload.micMouth.oh,
        );
      } else if (msg.type === 'camera-preset') {
        setCameraPresetRequest(msg.payload);
      } else if (msg.type === 'state') {
        const s = msg.payload;
        setStudioMode(s.studioMode);
        setActiveAvatarId(s.activeAvatarId);
        setTrackingMode(s.trackingMode);
        setTrackingSettings(s.trackingSettings);
        setObsTransparent(s.obsTransparent);
        setStageSettings({
          ...s.stageSettings,
          backdrop: s.obsTransparent ? 'transparent' : s.stageSettings.backdrop,
          showFloorGrid: s.obsTransparent ? false : s.stageSettings.showFloorGrid,
        });
        setVtuber2dSettings(s.vtuber2dSettings);
        setPngSettings(s.pngSettings);
        setManualExpressions(s.manualExpressions);
        setAssetsVersion(s.assetsVersion);

        if (s.activeAvatarId && rigsMapRef.current.has(s.activeAvatarId)) {
          setActiveRig(rigsMapRef.current.get(s.activeAvatarId) ?? null);
        }
      }
    };

    channel.postMessage({ type: 'obs-hello' } satisfies ObsSyncMessage);

    return () => {
      channel.close();
    };
  }, []);

  const effectiveStage: StageSettings = obsTransparent
    ? { ...stageSettings, backdrop: 'transparent', showFloorGrid: false }
    : stageSettings;

  return (
    <div className="group relative h-screen w-screen overflow-hidden bg-transparent select-none">
      {/* Subtle hover-only drag & close controls so OBS capture remains clean */}
      <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-3 right-3 z-50 flex items-center gap-1 rounded-lg border border-line bg-surface-glass backdrop-blur-md p-1">
        <button
          type="button"
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button === 0) void startWindowDragging();
          }}
          title="Drag OBS output window"
          className="h-7 px-2 rounded-md inline-flex items-center gap-1.5 text-2xs font-mono text-ink-secondary hover:bg-hover hover:text-ink-strong cursor-grab active:cursor-grabbing"
        >
          <Move size={12} strokeWidth={1.75} />
          <span>OBS Output</span>
        </button>
        <button
          type="button"
          onClick={() => void closeWindow()}
          title="Close OBS output window"
          aria-label="Close OBS output window"
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:bg-danger-hover hover:text-danger-ink cursor-pointer"
        >
          <X size={13} strokeWidth={1.75} />
        </button>
      </div>

      {studioMode === '3d' && (
        <VrmStageCanvas
          rig={activeRig}
          trackingFrameRef={trackingFrameRef}
          trackingSettings={trackingSettings}
          stageSettings={effectiveStage}
          manualExpressions={manualExpressions}
          cameraPresetRequest={cameraPresetRequest}
          onDropVrmFile={() => {}}
          isObsOutput
        />
      )}

      {studioMode === '2d' && (
        <Vtuber2dStageCanvas
          trackingFrameRef={trackingFrameRef}
          trackingSettings={trackingSettings}
          trackingMode={trackingMode}
          stageSettings={effectiveStage}
          manualExpressions={manualExpressions}
          vtuber2dLayers={vtuber2dLayers}
          vtuber2dSettings={vtuber2dSettings}
          onChangeVtuber2dSettings={() => {}}
          cameraPresetRequest={cameraPresetRequest}
          onDropImageFiles={() => {}}
          isObsOutput
        />
      )}

      {studioMode === 'png' && (
        <PngTuberStageCanvas
          trackingFrameRef={trackingFrameRef}
          trackingSettings={trackingSettings}
          trackingMode={trackingMode}
          micLevelRef={micLevelRef}
          stageSettings={effectiveStage}
          manualExpressions={manualExpressions}
          pngSprites={pngSprites}
          pngSettings={pngSettings}
          onChangePngSettings={() => {}}
          cameraPresetRequest={cameraPresetRequest}
          onDropSpriteFiles={() => {}}
          isObsOutput
        />
      )}
    </div>
  );
};
