import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Cast,
  Eye,
  EyeOff,
  Keyboard,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  ShieldOff,
} from 'lucide-react';
import { Button, IconButton } from './components/ui/Primitives';
import { VrmStageCanvas } from './components/VrmStageCanvas';
import { Vtuber2dStageCanvas } from './components/Vtuber2dStageCanvas';
import { PngTuberStageCanvas } from './components/PngTuberStageCanvas';
import { StudioSidebar } from './components/StudioSidebar';
import { ModeSelector } from './components/ModeSelector';
import { KeybindsModal } from './components/KeybindsModal';
import { TauriTitleBar } from './components/TauriTitleBar';
import { ObsOutputView } from './components/ObsOutputView';
import {
  AdvancedSection,
  BridgeState,
  CameraPreset,
  createEmptyTrackingFrame,
  DockTab,
  LoadedAvatarEntry,
  PngTuberSettings,
  PngTuberSlotKey,
  PngTuberSprites,
  StageSettings,
  StudioMode,
  TrackingFrame,
  TrackingSettings,
  TrackingSourceMode,
  Vtuber2dLayerKey,
  Vtuber2dLayers,
  Vtuber2dSettings,
} from './types/vtuber';
import { VrmRigAdapter } from './vrm/VrmRigAdapter';
import { loadVrmFromFile } from './vrm/loadVrmModel';
import { WebcamTracker } from './tracking/webcamTracker';
import { MicLipSyncTracker } from './tracking/micLipSync';
import { sampleDemoTrackingFrame } from './tracking/demoTracker';
import { applyBridgePacket, BridgePacket } from './tracking/wsBridgeClient';
import { addLog } from './lib/logger';
import {
  delete2dLayerAsset,
  deletePngSpriteAsset,
  deleteVrmAsset,
  loadAll2dLayerAssets,
  loadAllPngSpriteAssets,
  loadAllVrmAssets,
  loadStudioPrefs,
  save2dLayerAsset,
  savePngSpriteAsset,
  saveStudioPrefs,
  saveVrmAsset,
} from './lib/storage';
import {
  closeObsOutputWindow,
  isObsOutputWindowOpen,
  isTauriRuntime,
  openObsOutputWindow,
  pickFilesNative,
  readFileFromPath,
  subscribeDragDrop,
} from './lib/tauri';
import {
  createObsBroadcastChannel,
  ObsStateSnapshot,
  ObsSyncMessage,
} from './lib/obsSync';
import {
  GlobalHotkeyActionId,
  GlobalHotkeysConfig,
  GlobalHotkeyStatus,
  loadGlobalHotkeysConfig,
  saveGlobalHotkeysConfig,
  syncGlobalHotkeys,
  unregisterAllGlobalHotkeys,
} from './lib/globalHotkeys';

function match2dLayerKey(fileName: string): Vtuber2dLayerKey {
  const n = fileName.toLowerCase();
  if (/back.?hair|hair.?back/.test(n)) return 'backHair';
  if (/front.?hair|hair.?front|bang/.test(n)) return 'frontHair';
  if (/body|torso|outfit|shirt/.test(n)) return 'body';
  if (/(eye|blink).*(clos|shut)|^blink/.test(n)) return 'eyesClosed';
  if (/eye/.test(n)) return 'eyesOpen';
  if (/mouth.*(open|talk|speak)|talk/.test(n)) return 'mouthOpen';
  if (/mouth/.test(n)) return 'mouthClosed';
  return 'head';
}

function matchPngSlotKey(fileName: string): PngTuberSlotKey {
  const n = fileName.toLowerCase();
  if (/(talk|speak|open).*(blink|clos)|(blink|clos).*(talk|speak|open)/.test(n)) {
    return 'talkingBlink';
  }
  if (/talk|speak|open|mouth/.test(n)) return 'talking';
  if (/blink|clos/.test(n)) return 'blink';
  return 'idle';
}

function readInitialZoom(): number {
  try {
    const raw = localStorage.getItem('veil_app_zoom');
    const parsed = raw ? parseFloat(raw) : 1;
    if (!Number.isNaN(parsed) && parsed >= 0.7 && parsed <= 1.8) return parsed;
  } catch {
    // Ignore storage errors
  }
  return 1;
}

function readInitialObsTransparent(): boolean {
  try {
    return localStorage.getItem('veil_obs_transparent') !== 'false';
  } catch {
    return true;
  }
}

function StudioApp() {
  const [initialPrefs] = useState(() => loadStudioPrefs());
  const [assetsHydrated, setAssetsHydrated] = useState(false);
  const [isTauri] = useState(() => isTauriRuntime());

  const [studioMode, setStudioMode] = useState<StudioMode>(initialPrefs.studioMode);
  const [uiZoom, setUiZoom] = useState<number>(readInitialZoom);
  const [sidebarOpen, setSidebarOpen] = useState(initialPrefs.sidebarOpen);
  const [activeTab, setActiveTab] = useState<DockTab>(initialPrefs.activeTab);
  const [advancedSection, setAdvancedSection] = useState<AdvancedSection>(
    initialPrefs.advancedSection,
  );
  const [keybindsOpen, setKeybindsOpen] = useState(false);
  const [globalHotkeys, setGlobalHotkeys] = useState<GlobalHotkeysConfig>(() =>
    loadGlobalHotkeysConfig(),
  );
  const [hotkeyStatuses, setHotkeyStatuses] = useState<
    Partial<Record<GlobalHotkeyActionId, GlobalHotkeyStatus>>
  >({});
  const [hotkeyRecording, setHotkeyRecording] = useState(false);
  const hotkeyRecordingRef = useRef(false);
  useEffect(() => {
    hotkeyRecordingRef.current = hotkeyRecording;
  }, [hotkeyRecording]);
  const [tauriDraggingFile, setTauriDraggingFile] = useState(false);
  const [obsWindowOpen, setObsWindowOpen] = useState(false);
  const [obsCleanStage, setObsCleanStage] = useState(false);
  const [obsTransparent, setObsTransparent] = useState<boolean>(readInitialObsTransparent);
  const [assetsVersion, setAssetsVersion] = useState(0);
  const obsChannelRef = useRef<BroadcastChannel | null>(null);
  const studioModeRef = useRef<StudioMode>(studioMode);
  useEffect(() => {
    studioModeRef.current = studioMode;
  }, [studioMode]);

  // Stage-level hidden inputs for empty-state Import buttons
  const stageVrmInputRef = useRef<HTMLInputElement | null>(null);
  const stage2dInputRef = useRef<HTMLInputElement | null>(null);
  const stagePngInputRef = useRef<HTMLInputElement | null>(null);

  // Avatars registry (starts empty — user imports .vrm file)
  const rigsMapRef = useRef<Map<string, VrmRigAdapter>>(new Map());
  const [avatars, setAvatars] = useState<LoadedAvatarEntry[]>([]);
  const [activeAvatarId, setActiveAvatarId] = useState<string | null>(null);
  const [activeRig, setActiveRig] = useState<VrmRigAdapter | null>(null);
  const [vrmLoading, setVrmLoading] = useState(false);
  const [vrmError, setVrmError] = useState<string | null>(null);

  // 2D VTuber & PNGTuber state
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const [vtuber2dLayers, setVtuber2dLayers] = useState<Vtuber2dLayers>({
    backHair: null,
    body: null,
    head: null,
    eyesOpen: null,
    eyesClosed: null,
    mouthClosed: null,
    mouthOpen: null,
    frontHair: null,
  });
  const [vtuber2dSettings, setVtuber2dSettings] = useState<Vtuber2dSettings>(
    initialPrefs.vtuber2dSettings,
  );
  const [pngSprites, setPngSprites] = useState<PngTuberSprites>({
    idle: null,
    talking: null,
    blink: null,
    talkingBlink: null,
  });
  const [pngSettings, setPngSettings] = useState<PngTuberSettings>(initialPrefs.pngSettings);

  // Tracking & Mic Lip-Sync state
  const trackingFrameRef = useRef<TrackingFrame>(createEmptyTrackingFrame());
  const [trackingMode, setTrackingMode] = useState<TrackingSourceMode>('idle');
  const [trackingSettings, setTrackingSettings] = useState<TrackingSettings>(
    initialPrefs.trackingSettings,
  );
  const trackingSettingsRef = useRef<TrackingSettings>(trackingSettings);
  useEffect(() => {
    trackingSettingsRef.current = trackingSettings;
  }, [trackingSettings]);

  const [stageSettings, setStageSettings] = useState<StageSettings>(initialPrefs.stageSettings);
  const [manualExpressions, setManualExpressions] = useState<Record<string, number>>({});
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: CameraPreset;
    nonce: number;
  } | null>(null);

  // Webcam & MediaPipe refs
  const webcamTrackerRef = useRef<WebcamTracker | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamStatus, setWebcamStatus] = useState<string | null>(null);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraSwitchNonce, setCameraSwitchNonce] = useState(0);
  const [cameraFullscreen, setCameraFullscreen] = useState(false);
  const selectedCameraIdRef = useRef<string>('');

  const bindPreviewVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el) return;
      if (webcamStream && el.srcObject !== webcamStream) {
        el.srcObject = webcamStream;
        void el.play().catch(() => {});
      } else if (!webcamStream && el.srcObject) {
        el.srcObject = null;
      }
    },
    [webcamStream],
  );

  // Microphone Lip-Sync refs
  const micTrackerRef = useRef<MicLipSyncTracker | null>(null);
  const micLevelRef = useRef<number>(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  // External WebSocket bridge
  const wsRef = useRef<WebSocket | null>(null);
  const [bridgeState, setBridgeState] = useState<BridgeState>({
    url: initialPrefs.bridgeUrl,
    status: 'disconnected',
    lastError: null,
    packetsReceived: 0,
    lastPacketAt: null,
  });

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('veil_app_zoom', String(uiZoom));
    } catch {
      // Ignore storage errors
    }
  }, [uiZoom]);

  useEffect(() => {
    try {
      localStorage.setItem('veil_obs_transparent', String(obsTransparent));
    } catch {
      // Ignore storage errors
    }
  }, [obsTransparent]);

  // Hydrate stored VRM avatars, 2D layers, and PNG sprites from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const [vrmRecords, layerRecords, pngRecords] = await Promise.all([
          loadAllVrmAssets(),
          loadAll2dLayerAssets(),
          loadAllPngSpriteAssets(),
        ]);
        if (cancelled) return;

        // 1. Restore 2D layers
        if (layerRecords.length > 0) {
          setVtuber2dLayers((prev) => {
            const next = { ...prev };
            for (const rec of layerRecords) {
              if (!next[rec.key]) {
                const url = URL.createObjectURL(rec.blob);
                objectUrlsRef.current.add(url);
                next[rec.key] = { name: rec.name, url };
              }
            }
            return next;
          });
        }

        // 2. Restore PNG sprites
        if (pngRecords.length > 0) {
          setPngSprites((prev) => {
            const next = { ...prev };
            for (const rec of pngRecords) {
              if (!next[rec.key]) {
                const url = URL.createObjectURL(rec.blob);
                objectUrlsRef.current.add(url);
                next[rec.key] = { name: rec.name, url };
              }
            }
            return next;
          });
        }

        // 3. Restore VRM avatars
        const loadedRigs: VrmRigAdapter[] = [];
        for (const rec of vrmRecords) {
          if (cancelled) break;
          if (rigsMapRef.current.has(rec.id)) continue;
          try {
            const file = new File([rec.blob], rec.fileName, { type: rec.blob.type });
            const rig = await loadVrmFromFile(file, rec.id);
            if (cancelled) {
              rig.dispose();
              break;
            }
            rigsMapRef.current.set(rig.id, rig);
            loadedRigs.push(rig);
          } catch {
            // Skip unreadable cached VRM
          }
        }

        if (!cancelled && loadedRigs.length > 0) {
          setAvatars((prev) => {
            const existingIds = new Set(prev.map((a) => a.id));
            const appended = loadedRigs.map((r) => r.meta).filter((m) => !existingIds.has(m.id));
            return [...prev, ...appended];
          });
          const preferred =
            initialPrefs.activeAvatarId && rigsMapRef.current.get(initialPrefs.activeAvatarId)
              ? rigsMapRef.current.get(initialPrefs.activeAvatarId)!
              : loadedRigs[0];
          setActiveAvatarId((curr) => curr ?? preferred.id);
          setActiveRig((curr) => curr ?? preferred);
        }
      } finally {
        if (!cancelled) {
          setAssetsHydrated(true);
        }
      }
    };

    hydrate();

    return () => {
      cancelled = true;
    };
  }, [initialPrefs]);

  // Persist user preferences to localStorage
  useEffect(() => {
    saveStudioPrefs({
      studioMode,
      activeTab,
      advancedSection,
      sidebarOpen,
      trackingSettings,
      stageSettings,
      vtuber2dSettings,
      pngSettings,
      bridgeUrl: bridgeState.url,
      activeAvatarId: assetsHydrated ? activeAvatarId : initialPrefs.activeAvatarId,
    });
  }, [
    assetsHydrated,
    initialPrefs.activeAvatarId,
    studioMode,
    activeTab,
    advancedSection,
    sidebarOpen,
    trackingSettings,
    stageSettings,
    vtuber2dSettings,
    pngSettings,
    bridgeState.url,
    activeAvatarId,
  ]);

  useEffect(() => {
    const rigsMap = rigsMapRef.current;
    const objectUrls = objectUrlsRef.current;
    return () => {
      webcamTrackerRef.current?.dispose();
      micTrackerRef.current?.dispose();
      wsRef.current?.close();
      for (const r of rigsMap.values()) {
        r.dispose();
      }
      rigsMap.clear();
      for (const url of objectUrls) {
        URL.revokeObjectURL(url);
      }
      objectUrls.clear();
    };
  }, []);

  // Microphone Lip-Sync Loop (works independently of camera)
  useEffect(() => {
    if (!trackingSettings.micLipSyncEnabled) {
      micTrackerRef.current?.stop();
      trackingFrameRef.current.micActive = false;
      trackingFrameRef.current.micMouth = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
      micLevelRef.current = 0;
      return;
    }

    let cancelled = false;
    let raf = 0;

    const startMic = async () => {
      setMicError(null);
      try {
        if (!micTrackerRef.current) {
          micTrackerRef.current = new MicLipSyncTracker();
        }
        const mic = micTrackerRef.current;
        await mic.start();
        if (cancelled) {
          mic.stop();
          return;
        }

        const loop = () => {
          if (cancelled) return;
          const sample = mic.sample(trackingSettingsRef.current.micGain);
          trackingFrameRef.current.micActive = sample.active;
          trackingFrameRef.current.micMouth.aa = sample.aa;
          trackingFrameRef.current.micMouth.ih = sample.ih;
          trackingFrameRef.current.micMouth.ou = sample.ou;
          trackingFrameRef.current.micMouth.ee = sample.ee;
          trackingFrameRef.current.micMouth.oh = sample.oh;
          micLevelRef.current = sample.level;
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : 'Unable to access microphone.';
          addLog('error', 'Tracker', 'Microphone lip-sync failed', message);
          setMicError(message);
          setTrackingSettings((prev) => ({ ...prev, micLipSyncEnabled: false }));
        }
      }
    };

    startMic();

    const meterTimer = window.setInterval(() => {
      setMicLevel(micLevelRef.current);
    }, 85);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearInterval(meterTimer);
      micTrackerRef.current?.stop();
      trackingFrameRef.current.micActive = false;
      trackingFrameRef.current.micMouth = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
      micLevelRef.current = 0;
      setMicLevel(0);
    };
  }, [trackingSettings.micLipSyncEnabled]);

  // Camera / Demo / Bridge driver loop
  useEffect(() => {
    if (trackingMode === 'idle') {
      webcamTrackerRef.current?.stopCamera();
      const prevMicActive = trackingFrameRef.current.micActive;
      const prevMicMouth = { ...trackingFrameRef.current.micMouth };
      const fresh = createEmptyTrackingFrame();
      fresh.micActive = prevMicActive;
      fresh.micMouth = prevMicMouth;
      trackingFrameRef.current = fresh;
      return;
    }

    if (trackingMode === 'demo') {
      webcamTrackerRef.current?.stopCamera();
      addLog('info', 'Tracker', 'Started Demo Motion playback.');
      let raf = 0;
      const start = performance.now();
      const loop = () => {
        const t = (performance.now() - start) / 1000;
        sampleDemoTrackingFrame(t, trackingFrameRef.current);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(raf);
    }

    if (trackingMode === 'bridge') {
      webcamTrackerRef.current?.stopCamera();
      return;
    }

    // Refuse camera startup if cameraHardBlocked is enabled
    if (trackingSettingsRef.current.cameraHardBlocked) {
      webcamTrackerRef.current?.stopCamera();
      return;
    }

    let cancelled = false;
    let raf = 0;

    const startWebcam = async () => {
      setWebcamError(null);
      try {
        if (trackingSettingsRef.current.cameraHardBlocked) {
          throw new Error('Camera usage is currently blocked.');
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera capture is unavailable in this browser context.');
        }

        const videoEl = videoElRef.current;
        if (!videoEl) throw new Error('Video element is not mounted.');

        if (!webcamTrackerRef.current) {
          webcamTrackerRef.current = new WebcamTracker();
        }
        const tracker = webcamTrackerRef.current;

        setWebcamStatus('Requesting camera...');
        await tracker.startCamera(videoEl, selectedCameraIdRef.current || undefined);
        if (cancelled || trackingSettingsRef.current.cameraHardBlocked) {
          tracker.stopCamera();
          setWebcamStream(null);
          return;
        }
        setWebcamStream(tracker.getStream());

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setCameras(videoInputs);
          if (!selectedCameraIdRef.current && videoInputs[0]?.deviceId) {
            selectedCameraIdRef.current = videoInputs[0].deviceId;
            setSelectedCameraId(videoInputs[0].deviceId);
          }
        } catch {
          // Device enumeration optional
        }

        await tracker.init((msg) => {
          if (!cancelled) setWebcamStatus(msg);
        });
        if (cancelled || trackingSettingsRef.current.cameraHardBlocked) {
          tracker.stopCamera();
          setWebcamStream(null);
          return;
        }

        setWebcamStatus('Live');

        const loop = () => {
          if (cancelled || trackingSettingsRef.current.cameraHardBlocked) return;
          const ts = trackingSettingsRef.current;
          tracker.processFrame(
            trackingFrameRef.current,
            {
              faceEnabled: ts.faceEnabled,
              handsEnabled: ts.handsEnabled,
              bodyEnabled: ts.bodyEnabled,
              legsEnabled: ts.legsEnabled,
              mirror: ts.mirror,
              cameraDisplayBlocked: ts.cameraDisplayBlocked,
              smoothing: ts.smoothing,
            },
            ts.cameraDisplayBlocked ? null : previewCanvasRef.current,
          );
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : 'Unable to start webcam tracking.';
          addLog('error', 'Camera', 'Webcam tracking failed to start', message);
          setWebcamError(message);
          setWebcamStream(null);
          setWebcamStatus(null);
          setTrackingMode('idle');
        }
      }
    };

    startWebcam();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      setWebcamStream(null);
      webcamTrackerRef.current?.stopCamera();
    };
  }, [trackingMode, cameraSwitchNonce]);

  const handleToggleCameraDisplayBlocked = useCallback(() => {
    const nextBlocked = !trackingSettingsRef.current.cameraDisplayBlocked;
    trackingSettingsRef.current = {
      ...trackingSettingsRef.current,
      cameraDisplayBlocked: nextBlocked,
    };
    setTrackingSettings((prev) => ({ ...prev, cameraDisplayBlocked: nextBlocked }));
    if (nextBlocked) {
      setCameraFullscreen(false);
    }
    addLog(
      'info',
      'Camera',
      nextBlocked ? 'Camera display blocked.' : 'Camera display unblocked.',
    );
  }, []);

  const handleToggleCameraHardBlocked = useCallback(() => {
    const nextHardBlocked = !trackingSettingsRef.current.cameraHardBlocked;
    trackingSettingsRef.current = {
      ...trackingSettingsRef.current,
      cameraHardBlocked: nextHardBlocked,
    };
    setTrackingSettings((prev) => ({ ...prev, cameraHardBlocked: nextHardBlocked }));
    if (nextHardBlocked) {
      webcamTrackerRef.current?.stopCamera();
      setCameraFullscreen(false);
      setWebcamStatus(null);
      setWebcamError(null);
      setTrackingMode((m) => (m === 'webcam' ? 'idle' : m));
      addLog('info', 'Camera', 'Camera completely blocked from being used.');
    } else {
      addLog('info', 'Camera', 'Camera usage unblocked.');
    }
  }, []);

  const handleSelectCameraId = useCallback(
    (id: string) => {
      selectedCameraIdRef.current = id;
      setSelectedCameraId(id);
      if (trackingMode === 'webcam' && !trackingSettingsRef.current.cameraHardBlocked) {
        setCameraSwitchNonce((n) => n + 1);
      }
    },
    [trackingMode],
  );

  const handleImportVrmFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.vrm')) {
      const msg = `"${file.name}" is not a .vrm file.`;
      setVrmError(msg);
      addLog('warn', 'VRM', 'Rejected non-VRM file drop', msg);
      setActiveTab('studio');
      setSidebarOpen(true);
      return;
    }

    setVrmError(null);
    setVrmLoading(true);
    try {
      const rig = await loadVrmFromFile(file);
      rigsMapRef.current.set(rig.id, rig);
      void saveVrmAsset(rig.id, file.name, file).then(() => {
        setAssetsVersion((v) => v + 1);
      });
      setAvatars((prev) => [...prev, rig.meta]);
      setActiveAvatarId(rig.id);
      setActiveRig(rig);
      setManualExpressions({});
      setActiveTab('studio');
      setSidebarOpen(true);
    } catch (err) {
      setVrmError(err instanceof Error ? err.message : 'Failed to import VRM file.');
      setActiveTab('studio');
      setSidebarOpen(true);
    } finally {
      setVrmLoading(false);
    }
  }, []);

  const handleRemoveAvatar = useCallback(
    (id: string) => {
      const rig = rigsMapRef.current.get(id);
      if (rig) {
        rig.dispose();
        rigsMapRef.current.delete(id);
        addLog('info', 'VRM', `Removed "${rig.meta.name}" from stage.`);
      }
      void deleteVrmAsset(id).then(() => {
        setAssetsVersion((v) => v + 1);
      });
      setAvatars((prev) => {
        const next = prev.filter((a) => a.id !== id);
        if (activeAvatarId === id) {
          const nextId = next[0]?.id ?? null;
          setActiveAvatarId(nextId);
          setActiveRig(nextId ? rigsMapRef.current.get(nextId) ?? null : null);
          setManualExpressions({});
        }
        return next;
      });
    },
    [activeAvatarId],
  );

  const handleUpload2dLayer = useCallback((key: Vtuber2dLayerKey, file: File) => {
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    void save2dLayerAsset(key, file.name, file).then(() => {
      setAssetsVersion((v) => v + 1);
    });
    setVtuber2dLayers((prev) => {
      const old = prev[key];
      if (old?.url && objectUrlsRef.current.has(old.url)) {
        URL.revokeObjectURL(old.url);
        objectUrlsRef.current.delete(old.url);
      }
      return { ...prev, [key]: { name: file.name, url } };
    });
  }, []);

  const handleImport2dFiles = useCallback(
    (files: File[]) => {
      if (files.length === 1) {
        const key = match2dLayerKey(files[0].name);
        handleUpload2dLayer(key, files[0]);
        return;
      }
      for (const file of files) {
        const key = match2dLayerKey(file.name);
        handleUpload2dLayer(key, file);
      }
    },
    [handleUpload2dLayer],
  );

  const handleClear2dLayer = useCallback((key: Vtuber2dLayerKey) => {
    void delete2dLayerAsset(key).then(() => {
      setAssetsVersion((v) => v + 1);
    });
    setVtuber2dLayers((prev) => {
      const old = prev[key];
      if (old?.url && objectUrlsRef.current.has(old.url)) {
        URL.revokeObjectURL(old.url);
        objectUrlsRef.current.delete(old.url);
      }
      return { ...prev, [key]: null };
    });
  }, []);

  const handleUploadPngSprite = useCallback((key: PngTuberSlotKey, file: File) => {
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    void savePngSpriteAsset(key, file.name, file).then(() => {
      setAssetsVersion((v) => v + 1);
    });
    setPngSprites((prev) => {
      const old = prev[key];
      if (old?.url && objectUrlsRef.current.has(old.url)) {
        URL.revokeObjectURL(old.url);
        objectUrlsRef.current.delete(old.url);
      }
      return { ...prev, [key]: { name: file.name, url } };
    });
  }, []);

  const handleImportPngFiles = useCallback(
    (files: File[]) => {
      for (const file of files) {
        const key = matchPngSlotKey(file.name);
        handleUploadPngSprite(key, file);
      }
    },
    [handleUploadPngSprite],
  );

  const handleClearPngSprite = useCallback((key: PngTuberSlotKey) => {
    void deletePngSpriteAsset(key).then(() => {
      setAssetsVersion((v) => v + 1);
    });
    setPngSprites((prev) => {
      const old = prev[key];
      if (old?.url && objectUrlsRef.current.has(old.url)) {
        URL.revokeObjectURL(old.url);
        objectUrlsRef.current.delete(old.url);
      }
      return { ...prev, [key]: null };
    });
  }, []);

  const handleStageImportVrm = useCallback(async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import VRM Model',
        multiple: false,
        filters: [{ name: 'VRM Avatar', extensions: ['vrm'] }],
      });
      if (files === null) {
        stageVrmInputRef.current?.click();
      } else if (files[0]) {
        void handleImportVrmFile(files[0]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open VRM file.';
      setVrmError(msg);
      addLog('error', 'VRM', 'Failed to import VRM file', msg);
    }
  }, [handleImportVrmFile]);

  const handleStageImport2d = useCallback(async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import 2D Avatar Layers',
        multiple: true,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        stage2dInputRef.current?.click();
      } else if (files.length > 0) {
        handleImport2dFiles(files);
      }
    } catch (err) {
      addLog('error', 'System', 'Failed to import 2D layers', err instanceof Error ? err.message : String(err));
    }
  }, [handleImport2dFiles]);

  const handleStageImportPng = useCallback(async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import PNGTuber Sprites',
        multiple: true,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        stagePngInputRef.current?.click();
      } else if (files.length > 0) {
        handleImportPngFiles(files);
      }
    } catch (err) {
      addLog('error', 'System', 'Failed to import PNG sprites', err instanceof Error ? err.message : String(err));
    }
  }, [handleImportPngFiles]);

  // Cross-platform Tauri native drag-and-drop (Linux, Windows, macOS)
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void subscribeDragDrop({
      onDragChange: (dragging) => {
        if (!disposed) setTauriDraggingFile(dragging);
      },
      onDropPaths: async (paths) => {
        if (disposed || paths.length === 0) return;
        try {
          const vrmPaths = paths.filter((p) => /\.vrm$/i.test(p));
          const imagePaths = paths.filter((p) => /\.(png|webp|gif|svg|jpe?g)$/i.test(p));

          if (vrmPaths.length > 0) {
            const file = await readFileFromPath(vrmPaths[0]);
            if (studioModeRef.current !== '3d') {
              setStudioMode('3d');
            }
            void handleImportVrmFile(file);
            return;
          }

          if (imagePaths.length > 0) {
            const files = await Promise.all(imagePaths.map((p) => readFileFromPath(p)));
            if (studioModeRef.current === 'png') {
              handleImportPngFiles(files);
            } else {
              if (studioModeRef.current !== '2d') {
                setStudioMode('2d');
              }
              handleImport2dFiles(files);
            }
            return;
          }

          const fallbackFile = await readFileFromPath(paths[0]);
          if (studioModeRef.current === '3d') {
            void handleImportVrmFile(fallbackFile);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read dropped file.';
          setVrmError(msg);
          addLog('error', 'System', 'Drag-and-drop import failed', msg);
        }
      },
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [handleImport2dFiles, handleImportPngFiles, handleImportVrmFile]);

  const handleResetPose = useCallback(() => {
    if (studioMode === '3d') {
      activeRig?.resetPose();
    } else if (studioMode === '2d') {
      setVtuber2dSettings((prev) => ({ ...prev, zoom: 1, offsetX: 0, offsetY: 0 }));
    } else {
      setPngSettings((prev) => ({ ...prev, zoom: 1, offsetX: 0, offsetY: 0 }));
    }
    setManualExpressions({});
    if (trackingMode === 'idle') {
      const prevMicActive = trackingFrameRef.current.micActive;
      const prevMicMouth = { ...trackingFrameRef.current.micMouth };
      const fresh = createEmptyTrackingFrame();
      fresh.micActive = prevMicActive;
      fresh.micMouth = prevMicMouth;
      trackingFrameRef.current = fresh;
    }
    addLog('info', 'VRM', 'Reset avatar pose and expressions.');
  }, [activeRig, studioMode, trackingMode]);

  const handleConnectBridge = useCallback((url: string) => {
    wsRef.current?.close();
    addLog('info', 'Bridge', `Connecting to external tracking bridge at ${url}...`);
    setBridgeState({
      url,
      status: 'connecting',
      lastError: null,
      packetsReceived: 0,
      lastPacketAt: null,
    });

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        addLog('success', 'Bridge', `Connected to ${url}`);
        setTrackingMode('bridge');
        setBridgeState((prev) => ({
          ...prev,
          status: 'connected',
          lastError: null,
        }));
      };

      ws.onmessage = (event) => {
        try {
          const pkt = JSON.parse(String(event.data)) as BridgePacket;
          applyBridgePacket(pkt, trackingFrameRef.current);
          setBridgeState((prev) => ({
            ...prev,
            packetsReceived: prev.packetsReceived + 1,
            lastPacketAt: Date.now(),
          }));
        } catch {
          // Ignore malformed JSON packet
        }
      };

      ws.onerror = () => {
        addLog('error', 'Bridge', `WebSocket connection failed (${url}).`);
        setBridgeState((prev) => ({
          ...prev,
          status: 'error',
          lastError: 'WebSocket connection failed. Verify external bridge is running.',
        }));
      };

      ws.onclose = () => {
        addLog('info', 'Bridge', 'WebSocket bridge disconnected.');
        setBridgeState((prev) =>
          prev.status === 'error' ? prev : { ...prev, status: 'disconnected' },
        );
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid WebSocket URL.';
      addLog('error', 'Bridge', 'Invalid WebSocket URL', msg);
      setBridgeState((prev) => ({
        ...prev,
        status: 'error',
        lastError: msg,
      }));
    }
  }, []);

  const handleDisconnectBridge = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setBridgeState((prev) => ({ ...prev, status: 'disconnected', lastError: null }));
    if (trackingMode === 'bridge') {
      setTrackingMode('idle');
    }
  }, [trackingMode]);

  const handleSendTestBridgePacket = useCallback(() => {
    setTrackingMode('bridge');
    const pkt: BridgePacket = {
      head: { pitch: -0.08, yaw: 0.24, roll: -0.1 },
      mouth: { aa: 0.55 },
      expressions: { happy: 0.7 },
      rightHand: {
        detected: true,
        wristPosition: { x: -0.45, y: 0.45, z: 0.15 },
        wristRotation: { x: 0.1, y: 0.15, z: 0.25 },
        curls: { thumb: 0.1, index: 0.05, middle: 0.05, ring: 0.9, little: 0.92 },
      },
    };
    applyBridgePacket(pkt, trackingFrameRef.current);
    addLog('info', 'Bridge', 'Injected test tracking packet.');
    setBridgeState((prev) => ({
      ...prev,
      packetsReceived: prev.packetsReceived + 1,
      lastPacketAt: Date.now(),
    }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hotkeyRecordingRef.current) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setUiZoom((z) => Math.min(1.8, +(z + 0.1).toFixed(1)));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '-') {
        e.preventDefault();
        setUiZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(1)));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setUiZoom(1);
        return;
      }

      if (e.key === 'Escape') {
        setCameraFullscreen(false);
        setObsCleanStage(false);
        return;
      }

      if (inInput) return;

      if (e.key === 'r' || e.key === 'R') {
        setCameraPresetRequest({ preset: 'bust', nonce: Date.now() });
      } else if (e.key === '?') {
        setKeybindsOpen((v) => !v);
      } else if (e.key === '0') {
        setManualExpressions({});
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        const map: Record<string, string> = {
          '1': 'happy',
          '2': 'angry',
          '3': 'sad',
          '4': 'surprised',
          '5': 'relaxed',
        };
        const chosen = map[e.key];
        setManualExpressions((prev) => {
          const nextActive = (prev[chosen] ?? 0) < 0.5;
          return nextActive ? { [chosen]: 1 } : {};
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build current OBS state snapshot for BroadcastChannel sync
  const obsSnapshotRef = useRef<ObsStateSnapshot>({
    studioMode,
    activeAvatarId,
    trackingMode,
    trackingSettings,
    stageSettings,
    vtuber2dSettings,
    pngSettings,
    manualExpressions,
    obsTransparent,
    assetsVersion,
  });

  useEffect(() => {
    const snapshot: ObsStateSnapshot = {
      studioMode,
      activeAvatarId,
      trackingMode,
      trackingSettings,
      stageSettings,
      vtuber2dSettings,
      pngSettings,
      manualExpressions,
      obsTransparent,
      assetsVersion,
    };
    obsSnapshotRef.current = snapshot;
    obsChannelRef.current?.postMessage({
      type: 'state',
      payload: snapshot,
    } satisfies ObsSyncMessage);
  }, [
    studioMode,
    activeAvatarId,
    trackingMode,
    trackingSettings,
    stageSettings,
    vtuber2dSettings,
    pngSettings,
    manualExpressions,
    obsTransparent,
    assetsVersion,
  ]);

  useEffect(() => {
    if (!cameraPresetRequest) return;
    obsChannelRef.current?.postMessage({
      type: 'camera-preset',
      payload: cameraPresetRequest,
    } satisfies ObsSyncMessage);
  }, [cameraPresetRequest]);

  // Manage BroadcastChannel and detect existing OBS window on mount
  useEffect(() => {
    const channel = createObsBroadcastChannel();
    obsChannelRef.current = channel;

    if (channel) {
      channel.onmessage = (event: MessageEvent<ObsSyncMessage>) => {
        const msg = event.data;
        if (msg?.type === 'obs-hello') {
          channel.postMessage({
            type: 'state',
            payload: obsSnapshotRef.current,
          } satisfies ObsSyncMessage);
          if (isTauri) {
            setObsWindowOpen(true);
          }
        }
      };
    }

    if (isTauri) {
      void isObsOutputWindowOpen().then((open) => {
        setObsWindowOpen(open);
      });
    }

    return () => {
      channel?.close();
      obsChannelRef.current = null;
    };
  }, [isTauri]);

  // Poll OBS window status while open and stream live tracking frames at ~60fps
  useEffect(() => {
    if (!isTauri || !obsWindowOpen) return;

    let cancelled = false;
    let raf = 0;

    const sendFrame = () => {
      if (cancelled) return;
      obsChannelRef.current?.postMessage({
        type: 'frame',
        payload: trackingFrameRef.current,
      } satisfies ObsSyncMessage);
      raf = requestAnimationFrame(sendFrame);
    };
    raf = requestAnimationFrame(sendFrame);

    const statusTimer = window.setInterval(() => {
      void isObsOutputWindowOpen().then((open) => {
        if (!cancelled && !open) {
          setObsWindowOpen(false);
        }
      });
    }, 1200);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearInterval(statusTimer);
    };
  }, [isTauri, obsWindowOpen]);

  // Sync browser clean-stage transparent document styling
  useEffect(() => {
    if (!isTauri && obsCleanStage && obsTransparent) {
      document.documentElement.classList.add('obs-mode');
      return () => {
        document.documentElement.classList.remove('obs-mode');
      };
    }
    return undefined;
  }, [isTauri, obsCleanStage, obsTransparent]);

  const handleToggleObsOutput = useCallback(async () => {
    if (isTauri) {
      try {
        if (obsWindowOpen) {
          await closeObsOutputWindow();
          setObsWindowOpen(false);
          addLog('info', 'System', 'Closed OBS Studio output window.');
        } else {
          await openObsOutputWindow();
          setObsWindowOpen(true);
          addLog('success', 'System', 'Opened transparent OBS Studio output window.');
        }
      } catch (err) {
        addLog(
          'error',
          'System',
          'OBS output window failed',
          err instanceof Error ? err.message : String(err),
        );
      }
    } else {
      setObsCleanStage((v) => !v);
    }
  }, [isTauri, obsWindowOpen]);

  // Persist global hotkey bindings
  useEffect(() => {
    saveGlobalHotkeysConfig(globalHotkeys);
  }, [globalHotkeys]);

  // Latest studio action handler for global OS hotkeys
  const handleGlobalHotkeyActionRef = useRef<(actionId: GlobalHotkeyActionId) => void>(() => {});
  useEffect(() => {
    handleGlobalHotkeyActionRef.current = (actionId: GlobalHotkeyActionId) => {
      const moodMap: Partial<Record<GlobalHotkeyActionId, string>> = {
        moodHappy: 'happy',
        moodAngry: 'angry',
        moodSad: 'sad',
        moodSurprised: 'surprised',
        moodRelaxed: 'relaxed',
      };
      const mood = moodMap[actionId];
      if (mood) {
        setManualExpressions((prev) => {
          const nextActive = (prev[mood] ?? 0) < 0.5;
          return nextActive ? { [mood]: 1 } : {};
        });
        return;
      }

      switch (actionId) {
        case 'clearMoods':
          setManualExpressions({});
          break;
        case 'resetCamera':
          setCameraPresetRequest({ preset: 'bust', nonce: Date.now() });
          break;
        case 'toggleCameraBlock':
          handleToggleCameraHardBlocked();
          break;
        case 'toggleMicLipSync':
          setTrackingSettings((prev) => ({
            ...prev,
            micLipSyncEnabled: !prev.micLipSyncEnabled,
          }));
          break;
        case 'toggleObsOutput':
          void handleToggleObsOutput();
          break;
      }
    };
  }, [handleToggleCameraHardBlocked, handleToggleObsOutput]);

  // Register global hotkeys in Tauri desktop runtime
  useEffect(() => {
    if (!isTauri) return undefined;

    let cancelled = false;

    const applyHotkeys = async () => {
      if (hotkeyRecording) {
        await unregisterAllGlobalHotkeys();
        return;
      }
      const statuses = await syncGlobalHotkeys(globalHotkeys, (actionId) => {
        handleGlobalHotkeyActionRef.current(actionId);
      });
      if (!cancelled) {
        setHotkeyStatuses(statuses);
      }
    };

    void applyHotkeys();

    return () => {
      cancelled = true;
      void unregisterAllGlobalHotkeys();
    };
  }, [isTauri, globalHotkeys, hotkeyRecording]);

  const obsOutputActive = isTauri ? obsWindowOpen : obsCleanStage;
  const cleanStageMode = !isTauri && obsCleanStage;
  const stageSettingsForRender: StageSettings =
    cleanStageMode && obsTransparent
      ? { ...stageSettings, backdrop: 'transparent', showFloorGrid: false }
      : stageSettings;

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex flex-col ${
        cleanStageMode && obsTransparent ? 'bg-transparent' : 'bg-canvas'
      }`}
      style={uiZoom !== 1 ? { zoom: uiZoom } : undefined}
    >
      {/* Keep video element inside viewport so WebKitGTK/browsers actively decode frames */}
      <video
        ref={videoElRef}
        autoPlay
        playsInline
        muted
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 right-0 w-16 h-12 opacity-[0.02]"
      />

      {/* Desktop Window Title Bar (active only inside Tauri runtime) */}
      {!cleanStageMode && <TauriTitleBar />}

      {/* Top Bar with Always-Visible Privacy & Mic Toggles */}
      {!cleanStageMode && (
      <header className="h-12 px-4 sm:px-5 bg-sidebar border-b border-line flex items-center justify-between gap-3 shrink-0 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display text-base font-bold tracking-tight text-ink-strong whitespace-nowrap">
            Veil
          </span>
          <ModeSelector mode={studioMode} onChangeMode={setStudioMode} />
          {studioMode === '3d' && activeRig && (
            <>
              <span className="hidden sm:inline text-ink-dim" aria-hidden="true">
                /
              </span>
              <span className="hidden sm:inline font-mono text-xs text-ink-subtle truncate">
                {activeRig.meta.name}
              </span>
            </>
          )}
        </div>

        {/* Always-visible icon-only privacy toggles + shortcuts + full sidebar toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <IconButton
            label={
              trackingSettings.cameraDisplayBlocked
                ? 'Camera display blocked (click to show)'
                : 'Block camera display'
            }
            variant={trackingSettings.cameraDisplayBlocked ? 'solid' : 'outline'}
            size="md"
            onClick={handleToggleCameraDisplayBlocked}
          >
            {trackingSettings.cameraDisplayBlocked ? (
              <EyeOff size={14} strokeWidth={1.75} />
            ) : (
              <Eye size={14} strokeWidth={1.75} />
            )}
          </IconButton>

          <IconButton
            label={
              trackingSettings.cameraHardBlocked
                ? 'Camera blocked (click to allow)'
                : 'Block camera completely'
            }
            variant={trackingSettings.cameraHardBlocked ? 'danger' : 'outline'}
            size="md"
            onClick={handleToggleCameraHardBlocked}
          >
            {trackingSettings.cameraHardBlocked ? (
              <CameraOff size={14} strokeWidth={1.75} />
            ) : (
              <Camera size={14} strokeWidth={1.75} />
            )}
          </IconButton>

          <IconButton
            label={
              isTauri
                ? obsWindowOpen
                  ? 'Close OBS output window'
                  : 'Open OBS output window'
                : obsCleanStage
                  ? 'Exit OBS clean stage'
                  : 'Enter OBS clean stage'
            }
            variant={obsOutputActive ? 'solid' : 'outline'}
            size="md"
            onClick={() => void handleToggleObsOutput()}
          >
            <Cast size={14} strokeWidth={1.75} />
          </IconButton>

          <div className="w-px h-5 bg-line mx-0.5" />

          <IconButton
            label="Keyboard shortcuts"
            variant="outline"
            size="md"
            onClick={() => setKeybindsOpen(true)}
          >
            <Keyboard size={14} strokeWidth={1.75} />
          </IconButton>

          <IconButton
            label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            variant="outline"
            size="md"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            {sidebarOpen ? (
              <PanelRightClose size={14} strokeWidth={1.75} />
            ) : (
              <PanelRightOpen size={14} strokeWidth={1.75} />
            )}
          </IconButton>
        </div>
      </header>
      )}

      <input
        ref={stageVrmInputRef}
        type="file"
        accept=".vrm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportVrmFile(file);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={stage2dInputRef}
        type="file"
        multiple
        accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) handleImport2dFiles(files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={stagePngInputRef}
        type="file"
        multiple
        accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) handleImportPngFiles(files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Workspace Row: 3D Stage + Collapsible Right Sidebar */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <main
          className={`group relative flex-1 min-w-0 h-full overflow-hidden ${
            cleanStageMode && obsTransparent ? 'bg-transparent' : 'bg-canvas'
          }`}
        >
          {cleanStageMode && (
            <button
              type="button"
              onClick={() => setObsCleanStage(false)}
              className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute top-3 right-3 z-50 h-8 px-3 rounded-lg border border-line bg-surface-glass backdrop-blur-md font-mono text-2xs text-ink-secondary hover:text-ink-strong cursor-pointer"
            >
              Exit OBS Stage (Esc)
            </button>
          )}

          {studioMode === '3d' && (
            <VrmStageCanvas
              rig={activeRig}
              trackingFrameRef={trackingFrameRef}
              trackingSettings={trackingSettings}
              stageSettings={stageSettingsForRender}
              manualExpressions={manualExpressions}
              cameraPresetRequest={cameraPresetRequest}
              onDropVrmFile={handleImportVrmFile}
              vrmLoading={vrmLoading}
              onImportClick={() => void handleStageImportVrm()}
              externalDraggingFile={tauriDraggingFile}
              isObsOutput={cleanStageMode}
            />
          )}

          {studioMode === '2d' && (
            <Vtuber2dStageCanvas
              trackingFrameRef={trackingFrameRef}
              trackingSettings={trackingSettings}
              trackingMode={trackingMode}
              stageSettings={stageSettingsForRender}
              manualExpressions={manualExpressions}
              vtuber2dLayers={vtuber2dLayers}
              vtuber2dSettings={vtuber2dSettings}
              onChangeVtuber2dSettings={setVtuber2dSettings}
              cameraPresetRequest={cameraPresetRequest}
              onDropImageFiles={handleImport2dFiles}
              onImportClick={() => void handleStageImport2d()}
              externalDraggingFile={tauriDraggingFile}
              isObsOutput={cleanStageMode}
            />
          )}

          {studioMode === 'png' && (
            <PngTuberStageCanvas
              trackingFrameRef={trackingFrameRef}
              trackingSettings={trackingSettings}
              trackingMode={trackingMode}
              micLevelRef={micLevelRef}
              stageSettings={stageSettingsForRender}
              manualExpressions={manualExpressions}
              pngSprites={pngSprites}
              pngSettings={pngSettings}
              onChangePngSettings={setPngSettings}
              cameraPresetRequest={cameraPresetRequest}
              onDropSpriteFiles={handleImportPngFiles}
              onImportClick={() => void handleStageImportPng()}
              externalDraggingFile={tauriDraggingFile}
              isObsOutput={cleanStageMode}
            />
          )}

          {/* Minimal Framing Shortcuts when avatar/rig/sprite is on stage */}
          {!cleanStageMode &&
            ((studioMode === '3d' && activeRig) ||
              (studioMode === '2d' && Object.values(vtuber2dLayers).some(Boolean)) ||
              (studioMode === 'png' && Object.values(pngSprites).some(Boolean))) && (
            <div className="pointer-events-auto absolute top-4 left-4 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-line bg-surface">
              {(['face', 'bust', 'full'] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setCameraPresetRequest({ preset, nonce: Date.now() })
                  }
                  className="px-2 py-0.5 rounded-sm font-mono text-2xs uppercase text-ink-muted hover:bg-hover hover:text-ink-strong transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          {/* Webcam PiP Monitor: ONLY rendered when display is explicitly unblocked AND camera allowed */}
          {!cleanStageMode &&
            trackingMode === 'webcam' &&
            !trackingSettings.cameraHardBlocked &&
            !trackingSettings.cameraDisplayBlocked &&
            !cameraFullscreen && (
              <div className="absolute top-4 right-4 z-10 w-52 rounded-lg border border-line bg-surface overflow-hidden">
                <div className="px-2.5 py-1.5 border-b border-line bg-sidebar flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs text-ink-subtle truncate">
                    Camera Feed
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton
                      label="Block camera display"
                      variant="ghost"
                      size="xs"
                      onClick={handleToggleCameraDisplayBlocked}
                    >
                      <ShieldOff size={12} strokeWidth={1.75} />
                    </IconButton>
                    <IconButton
                      label="Fullscreen camera feed"
                      variant="ghost"
                      size="xs"
                      onClick={() => setCameraFullscreen(true)}
                    >
                      <Maximize2 size={12} strokeWidth={1.75} />
                    </IconButton>
                  </div>
                </div>
                <div className="relative w-full min-h-[117px] bg-subtle overflow-hidden">
                  <video
                    ref={bindPreviewVideo}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-auto block object-cover grayscale contrast-[1.08] ${
                      trackingSettings.mirror ? '-scale-x-100' : ''
                    }`}
                  />
                  <canvas
                    ref={previewCanvasRef}
                    width={320}
                    height={180}
                    className="pointer-events-none absolute inset-0 w-full h-full block grayscale contrast-[1.08]"
                  />
                </div>
              </div>
            )}

          {/* Fullscreen Camera Feed Overlay */}
          {trackingMode === 'webcam' &&
            !trackingSettings.cameraHardBlocked &&
            !trackingSettings.cameraDisplayBlocked &&
            cameraFullscreen && (
              <div className="fixed inset-0 z-40 bg-canvas flex flex-col">
                <div className="h-12 px-4 sm:px-6 bg-sidebar border-b border-line flex items-center justify-between gap-4 shrink-0">
                  <span className="font-display text-sm font-semibold text-ink-strong">
                    Camera Tracking View
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => webcamTrackerRef.current?.calibrateNeutralHead()}
                    >
                      <span>Center Head</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleToggleCameraDisplayBlocked}
                    >
                      <ShieldOff size={13} strokeWidth={1.75} />
                      <span>Block Display</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setCameraFullscreen(false)}
                    >
                      <Minimize2 size={13} strokeWidth={1.75} />
                      <span>Exit Fullscreen</span>
                    </Button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 bg-canvas">
                  <div className="relative max-w-full max-h-full rounded-xl border border-line bg-subtle overflow-hidden">
                    <video
                      ref={bindPreviewVideo}
                      autoPlay
                      playsInline
                      muted
                      className={`max-w-full max-h-[calc(100vh-7rem)] w-auto h-auto block object-contain grayscale contrast-[1.08] ${
                        trackingSettings.mirror ? '-scale-x-100' : ''
                      }`}
                    />
                    <canvas
                      ref={previewCanvasRef}
                      width={960}
                      height={540}
                      className="pointer-events-none absolute inset-0 w-full h-full block object-contain grayscale contrast-[1.08]"
                    />
                  </div>
                </div>
              </div>
            )}
        </main>

        {!cleanStageMode && (
        <StudioSidebar
          open={sidebarOpen}
          studioMode={studioMode}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          advancedSection={advancedSection}
          onChangeAdvancedSection={setAdvancedSection}
          avatars={avatars}
          activeAvatarId={activeAvatarId}
          onSelectAvatar={(id) => {
            setActiveAvatarId(id);
            setActiveRig(rigsMapRef.current.get(id) ?? null);
            setManualExpressions({});
          }}
          onRemoveAvatar={handleRemoveAvatar}
          onImportVrmFile={handleImportVrmFile}
          vrmLoading={vrmLoading}
          vrmError={vrmError}
          onClearVrmError={() => setVrmError(null)}
          onResetPose={handleResetPose}
          trackingMode={trackingMode}
          onSetTrackingMode={(nextMode) => {
            if (nextMode === 'webcam' && trackingSettingsRef.current.cameraHardBlocked) {
              addLog('warn', 'Camera', 'Blocked attempt to start camera while Camera Block is ON.');
              return;
            }
            if (nextMode !== 'webcam') setWebcamStatus(null);
            setTrackingMode(nextMode);
          }}
          trackingSettings={trackingSettings}
          onChangeTrackingSettings={setTrackingSettings}
          webcamStatus={webcamStatus}
          webcamError={webcamError}
          onClearWebcamError={() => setWebcamError(null)}
          micError={micError}
          onClearMicError={() => setMicError(null)}
          micLevel={micLevel}
          cameras={cameras}
          selectedCameraId={selectedCameraId}
          onSelectCameraId={handleSelectCameraId}
          onCalibrateHead={() => webcamTrackerRef.current?.calibrateNeutralHead()}
          onOpenCameraFullscreen={() => {
            if (!trackingSettings.cameraDisplayBlocked && !trackingSettings.cameraHardBlocked) {
              setCameraFullscreen(true);
            }
          }}
          expressionNames={
            studioMode === '3d'
              ? activeRig
                ? activeRig.getExpressionNames()
                : []
              : ['happy', 'angry', 'sad', 'surprised', 'relaxed']
          }
          manualExpressions={manualExpressions}
          onChangeExpression={(name, val) =>
            setManualExpressions((prev) => ({ ...prev, [name]: val }))
          }
          onClearExpressions={() => setManualExpressions({})}
          stageSettings={stageSettings}
          onChangeStageSettings={setStageSettings}
          onSelectCameraPreset={(preset) =>
            setCameraPresetRequest({ preset, nonce: Date.now() })
          }
          bridgeState={bridgeState}
          onConnectBridge={handleConnectBridge}
          onDisconnectBridge={handleDisconnectBridge}
          onSendTestBridgePacket={handleSendTestBridgePacket}
          vtuber2dLayers={vtuber2dLayers}
          vtuber2dSettings={vtuber2dSettings}
          onChangeVtuber2dSettings={setVtuber2dSettings}
          onUpload2dLayer={handleUpload2dLayer}
          onImport2dFiles={handleImport2dFiles}
          onClear2dLayer={handleClear2dLayer}
          pngSprites={pngSprites}
          pngSettings={pngSettings}
          onChangePngSettings={setPngSettings}
          onUploadPngSprite={handleUploadPngSprite}
          onImportPngFiles={handleImportPngFiles}
          onClearPngSprite={handleClearPngSprite}
          isTauri={isTauri}
          obsOutputOpen={obsOutputActive}
          obsTransparent={obsTransparent}
          onToggleObsOutput={() => void handleToggleObsOutput()}
          onChangeObsTransparent={setObsTransparent}
        />
        )}
      </div>

      <KeybindsModal
        open={keybindsOpen}
        onClose={() => setKeybindsOpen(false)}
        zoom={uiZoom}
        onZoomChange={setUiZoom}
        isTauri={isTauri}
        globalHotkeys={globalHotkeys}
        hotkeyStatuses={hotkeyStatuses}
        onChangeGlobalHotkeys={setGlobalHotkeys}
        onRecordingChange={setHotkeyRecording}
      />
    </div>
  );
}

export function App() {
  const [isObsRoute] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('obs') === '1',
  );
  return isObsRoute ? <ObsOutputView /> : <StudioApp />;
}

export default App;
