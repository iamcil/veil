import React, { useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Cast,
  Check,
  Copy,
  FolderOpen,
  Mic,
  Palette,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Trash2,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AlertBanner,
  Button,
  IconButton,
  RangeSlider,
  StatusBadge,
  ToggleSwitch,
} from './ui/Primitives';
import {
  AdvancedSection,
  BridgeState,
  CameraPreset,
  DockTab,
  LightingPreset,
  LoadedAvatarEntry,
  PngTuberSettings,
  PngTuberSlotKey,
  PngTuberSprites,
  StageBackdrop,
  StageSettings,
  StudioMode,
  TrackingSettings,
  TrackingSourceMode,
  Vtuber2dLayerKey,
  Vtuber2dLayers,
  Vtuber2dSettings,
} from '../types/vtuber';
import { pickFilesNative } from '../lib/tauri';
import { addLog } from '../lib/logger';

interface StudioSidebarProps {
  open: boolean;
  studioMode: StudioMode;
  activeTab: DockTab;
  onChangeTab: (tab: DockTab) => void;
  advancedSection: AdvancedSection;
  onChangeAdvancedSection: (section: AdvancedSection) => void;
  // Avatar
  avatars: LoadedAvatarEntry[];
  activeAvatarId: string | null;
  onSelectAvatar: (id: string) => void;
  onRemoveAvatar: (id: string) => void;
  onImportVrmFile: (file: File) => void;
  vrmLoading: boolean;
  vrmError: string | null;
  onClearVrmError: () => void;
  onResetPose: () => void;
  // Tracking & Mic
  trackingMode: TrackingSourceMode;
  onSetTrackingMode: (mode: TrackingSourceMode) => void;
  trackingSettings: TrackingSettings;
  onChangeTrackingSettings: (next: TrackingSettings) => void;
  webcamStatus: string | null;
  webcamError: string | null;
  onClearWebcamError: () => void;
  micError: string | null;
  onClearMicError: () => void;
  micLevel: number;
  cameras: MediaDeviceInfo[];
  selectedCameraId: string;
  onSelectCameraId: (id: string) => void;
  onCalibrateHead: () => void;
  onOpenCameraFullscreen: () => void;
  // Expressions
  expressionNames: string[];
  manualExpressions: Record<string, number>;
  onChangeExpression: (name: string, val: number) => void;
  onClearExpressions: () => void;
  // Stage
  stageSettings: StageSettings;
  onChangeStageSettings: (next: StageSettings) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  // Bridge
  bridgeState: BridgeState;
  onConnectBridge: (url: string) => void;
  onDisconnectBridge: () => void;
  onSendTestBridgePacket: () => void;
  // 2D VTuber
  vtuber2dLayers: Vtuber2dLayers;
  vtuber2dSettings: Vtuber2dSettings;
  onChangeVtuber2dSettings: (next: Vtuber2dSettings) => void;
  onUpload2dLayer: (key: Vtuber2dLayerKey, file: File) => void;
  onImport2dFiles: (files: File[]) => void;
  onClear2dLayer: (key: Vtuber2dLayerKey) => void;
  // PNGTuber
  pngSprites: PngTuberSprites;
  pngSettings: PngTuberSettings;
  onChangePngSettings: (next: PngTuberSettings) => void;
  onUploadPngSprite: (key: PngTuberSlotKey, file: File) => void;
  onImportPngFiles: (files: File[]) => void;
  onClearPngSprite: (key: PngTuberSlotKey) => void;
  // OBS Studio Output
  isTauri: boolean;
  obsOutputOpen: boolean;
  obsTransparent: boolean;
  onToggleObsOutput: () => void;
  onChangeObsTransparent: (transparent: boolean) => void;
}

const VTUBER_2D_LAYER_LABELS: Array<{ key: Vtuber2dLayerKey; label: string }> = [
  { key: 'head', label: 'Head' },
  { key: 'body', label: 'Body' },
  { key: 'eyesOpen', label: 'Eyes Open' },
  { key: 'eyesClosed', label: 'Eyes Closed' },
  { key: 'mouthClosed', label: 'Mouth Closed' },
  { key: 'mouthOpen', label: 'Mouth Open' },
  { key: 'frontHair', label: 'Front Hair' },
  { key: 'backHair', label: 'Back Hair' },
];

const PNG_SPRITE_SLOTS: Array<{ key: PngTuberSlotKey; label: string; hint: string }> = [
  { key: 'idle', label: 'Idle', hint: 'Silent, eyes open' },
  { key: 'talking', label: 'Talking', hint: 'Voice active' },
  { key: 'blink', label: 'Blink', hint: 'Optional eye blink' },
  { key: 'talkingBlink', label: 'Talk + Blink', hint: 'Optional both' },
];

const BRIDGE_SCHEMA_SAMPLE = `{
  "head": { "pitch": 0.05, "yaw": -0.18, "roll": 0.04 },
  "mouth": { "aa": 0.45, "oh": 0.1 },
  "body": {
    "spine": { "pitch": 0.04, "yaw": 0.08, "roll": -0.04 },
    "leftLeg": { "upperPitch": -0.3, "kneeBend": 0.5, "footPitch": 0.15 }
  },
  "rightHand": {
    "wristPosition": { "x": -0.4, "y": 0.35, "z": 0.1 },
    "curls": { "thumb": 0.1, "index": 0.05, "middle": 0.05, "ring": 0.85, "little": 0.9 }
  }
}`;

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  open,
  studioMode,
  activeTab,
  onChangeTab,
  advancedSection,
  onChangeAdvancedSection,
  avatars,
  activeAvatarId,
  onSelectAvatar,
  onRemoveAvatar,
  onImportVrmFile,
  vrmLoading,
  vrmError,
  onClearVrmError,
  onResetPose,
  trackingMode,
  onSetTrackingMode,
  trackingSettings,
  onChangeTrackingSettings,
  webcamStatus,
  webcamError,
  onClearWebcamError,
  micError,
  onClearMicError,
  micLevel,
  cameras,
  selectedCameraId,
  onSelectCameraId,
  onCalibrateHead,
  onOpenCameraFullscreen,
  expressionNames,
  manualExpressions,
  onChangeExpression,
  onClearExpressions,
  stageSettings,
  onChangeStageSettings,
  onSelectCameraPreset,
  bridgeState,
  onConnectBridge,
  onDisconnectBridge,
  onSendTestBridgePacket,
  vtuber2dLayers,
  vtuber2dSettings,
  onChangeVtuber2dSettings,
  onUpload2dLayer,
  onImport2dFiles,
  onClear2dLayer,
  pngSprites,
  pngSettings,
  onChangePngSettings,
  onUploadPngSprite,
  onImportPngFiles,
  onClearPngSprite,
  isTauri,
  obsOutputOpen,
  obsTransparent,
  onToggleObsOutput,
  onChangeObsTransparent,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const layer2dInputRef = useRef<HTMLInputElement | null>(null);
  const bulk2dInputRef = useRef<HTMLInputElement | null>(null);
  const pending2dLayerRef = useRef<Vtuber2dLayerKey>('head');
  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const bulkPngInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPngSlotRef = useRef<PngTuberSlotKey>('idle');
  const [bridgeUrlInput, setBridgeUrlInput] = useState(bridgeState.url);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [showAllExpressions, setShowAllExpressions] = useState(false);
  const [showLightTuning, setShowLightTuning] = useState(false);
  const [showSchema, setShowSchema] = useState(false);

  const activeAvatar = avatars.find((a) => a.id === activeAvatarId) ?? null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportVrmFile(file);
    e.target.value = '';
  };

  const handle2dLayerFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUpload2dLayer(pending2dLayerRef.current, file);
    e.target.value = '';
  };

  const handleBulk2dFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) onImport2dFiles(files);
    e.target.value = '';
  };

  const handlePngFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadPngSprite(pendingPngSlotRef.current, file);
    e.target.value = '';
  };

  const handleBulkPngFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) onImportPngFiles(files);
    e.target.value = '';
  };

  const handleChooseVrmClick = async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import VRM Model',
        multiple: false,
        filters: [{ name: 'VRM Avatar', extensions: ['vrm'] }],
      });
      if (files === null) {
        fileInputRef.current?.click();
      } else if (files[0]) {
        onImportVrmFile(files[0]);
      }
    } catch (err) {
      addLog('error', 'VRM', 'Native file picker failed', err instanceof Error ? err.message : String(err));
    }
  };

  const handleChooseBulk2dClick = async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import 2D Avatar Layers',
        multiple: true,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        bulk2dInputRef.current?.click();
      } else if (files.length > 0) {
        onImport2dFiles(files);
      }
    } catch (err) {
      addLog('error', 'System', 'Native 2D layer picker failed', err instanceof Error ? err.message : String(err));
    }
  };

  const handleChooseSingle2dClick = async (key: Vtuber2dLayerKey) => {
    try {
      const files = await pickFilesNative({
        title: 'Select 2D Layer Image',
        multiple: false,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        pending2dLayerRef.current = key;
        layer2dInputRef.current?.click();
      } else if (files[0]) {
        onUpload2dLayer(key, files[0]);
      }
    } catch (err) {
      addLog('error', 'System', 'Native 2D layer picker failed', err instanceof Error ? err.message : String(err));
    }
  };

  const handleChooseBulkPngClick = async () => {
    try {
      const files = await pickFilesNative({
        title: 'Import PNGTuber Sprites',
        multiple: true,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        bulkPngInputRef.current?.click();
      } else if (files.length > 0) {
        onImportPngFiles(files);
      }
    } catch (err) {
      addLog('error', 'System', 'Native PNG sprite picker failed', err instanceof Error ? err.message : String(err));
    }
  };

  const handleChooseSinglePngClick = async (key: PngTuberSlotKey) => {
    try {
      const files = await pickFilesNative({
        title: 'Select PNGTuber Sprite',
        multiple: false,
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'svg', 'jpg', 'jpeg'] }],
      });
      if (files === null) {
        pendingPngSlotRef.current = key;
        pngInputRef.current?.click();
      } else if (files[0]) {
        onUploadPngSprite(key, files[0]);
      }
    } catch (err) {
      addLog('error', 'System', 'Native PNG sprite picker failed', err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopySchema = async () => {
    try {
      await navigator.clipboard.writeText(BRIDGE_SCHEMA_SAMPLE);
      setCopiedSchema(true);
      window.setTimeout(() => setCopiedSchema(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const tabs: Array<{
    id: DockTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'studio', label: 'Studio', icon: <User size={14} strokeWidth={1.75} /> },
    { id: 'look', label: 'Look', icon: <Palette size={14} strokeWidth={1.75} /> },
    { id: 'advanced', label: 'Advanced', icon: <Sliders size={14} strokeWidth={1.75} /> },
  ];

  const presetExpressions = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];

  if (!open) {
    return null;
  }

  return (
    <aside className="w-76 sm:w-80 shrink-0 h-full bg-sidebar border-l border-line flex flex-col select-none">
      {/* Compact 3-Tab Header */}
      <div className="h-11 px-2.5 border-b border-line bg-surface flex items-center shrink-0">
        <div className="grid grid-cols-3 gap-1 w-full">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`h-7 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-accent text-accent-fg'
                    : 'text-ink-muted hover:bg-hover hover:text-ink-strong'
                }`}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Sidebar Body */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-line custom-scrollbar">
        {activeTab === 'studio' && (
          <>
            {/* Mode-Specific Avatar / Rig / Sprite Section */}
            {studioMode === '3d' && (
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                    Avatar
                  </span>
                  {activeAvatar && (
                    <button
                      type="button"
                      onClick={onResetPose}
                      className="inline-flex items-center gap-1 text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                    >
                      <RotateCcw size={11} strokeWidth={1.75} />
                      <span>Reset Pose</span>
                    </button>
                  )}
                </div>

                {vrmError && (
                  <AlertBanner
                    variant="danger"
                    title="Unable to load VRM"
                    description={vrmError}
                    onDismiss={onClearVrmError}
                  />
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".vrm"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <Button
                  variant={activeAvatar ? 'outline' : 'primary'}
                  size="sm"
                  className="w-full"
                  loading={vrmLoading}
                  onClick={() => void handleChooseVrmClick()}
                >
                  <FolderOpen size={13} strokeWidth={1.75} />
                  <span>{activeAvatar ? 'Import Another .vrm' : 'Choose .vrm File'}</span>
                </Button>

                {avatars.length > 0 && (
                  <div className="divide-y divide-line-subtle rounded-lg border border-line bg-surface overflow-hidden">
                    {avatars.map((item) => {
                      const isSelected = item.id === activeAvatarId;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 ${
                            isSelected ? 'bg-subtle' : 'hover:bg-hover'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectAvatar(item.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="text-xs font-medium text-ink-strong truncate">
                              {item.name}
                            </div>
                            <div className="text-2xs text-ink-faint truncate">
                              {item.version}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            {isSelected && <StatusBadge variant="plain">Active</StatusBadge>}
                            <IconButton
                              label={`Remove ${item.name}`}
                              variant="ghost"
                              size="xs"
                              onClick={() => onRemoveAvatar(item.id)}
                            >
                              <Trash2 size={12} strokeWidth={1.75} />
                            </IconButton>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {studioMode === '2d' && (
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                    2D Avatar Layers
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeVtuber2dSettings({
                        ...vtuber2dSettings,
                        zoom: 1,
                        offsetX: 0,
                        offsetY: 0,
                      })
                    }
                    className="inline-flex items-center gap-1 text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                  >
                    <RotateCcw size={11} strokeWidth={1.75} />
                    <span>Center</span>
                  </button>
                </div>

                <input
                  ref={layer2dInputRef}
                  type="file"
                  accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
                  onChange={handle2dLayerFileChange}
                  className="hidden"
                />
                <input
                  ref={bulk2dInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
                  onChange={handleBulk2dFilesChange}
                  className="hidden"
                />

                <Button
                  variant={Object.values(vtuber2dLayers).some(Boolean) ? 'outline' : 'primary'}
                  size="sm"
                  className="w-full"
                  onClick={() => void handleChooseBulk2dClick()}
                >
                  <FolderOpen size={13} strokeWidth={1.75} />
                  <span>Import 2D</span>
                </Button>

                <div className="divide-y divide-line-subtle rounded-lg border border-line bg-surface overflow-hidden">
                  {VTUBER_2D_LAYER_LABELS.map(({ key, label }) => {
                    const asset = vtuber2dLayers[key];
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {asset ? (
                            <img
                              src={asset.url}
                              alt={label}
                              className="h-6 w-6 rounded-xs border border-line bg-subtle object-contain shrink-0"
                            />
                          ) : (
                            <div className="h-6 w-6 rounded-xs border border-dashed border-line-strong bg-faint shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-ink-strong leading-tight">
                              {label}
                            </div>
                            <div className="text-2xs text-ink-faint truncate">
                              {asset ? asset.name : 'Empty'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant={key === 'head' && !asset ? 'primary' : 'outline'}
                            size="sm"
                            onClick={() => void handleChooseSingle2dClick(key)}
                            className="h-6 px-2 text-2xs"
                          >
                            {asset ? 'Swap' : 'Upload'}
                          </Button>
                          {asset && (
                            <IconButton
                              label={`Clear ${label}`}
                              variant="ghost"
                              size="xs"
                              onClick={() => onClear2dLayer(key)}
                            >
                              <Trash2 size={11} strokeWidth={1.75} />
                            </IconButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {studioMode === 'png' && (
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                    PNG Sprites
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangePngSettings({
                        ...pngSettings,
                        zoom: 1,
                        offsetX: 0,
                        offsetY: 0,
                      })
                    }
                    className="inline-flex items-center gap-1 text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                  >
                    <RotateCcw size={11} strokeWidth={1.75} />
                    <span>Center</span>
                  </button>
                </div>

                <input
                  ref={pngInputRef}
                  type="file"
                  accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
                  onChange={handlePngFileChange}
                  className="hidden"
                />
                <input
                  ref={bulkPngInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
                  onChange={handleBulkPngFilesChange}
                  className="hidden"
                />

                <Button
                  variant={Object.values(pngSprites).some(Boolean) ? 'outline' : 'primary'}
                  size="sm"
                  className="w-full"
                  onClick={() => void handleChooseBulkPngClick()}
                >
                  <FolderOpen size={13} strokeWidth={1.75} />
                  <span>Import PNG</span>
                </Button>

                <div className="divide-y divide-line-subtle rounded-lg border border-line bg-surface overflow-hidden">
                  {PNG_SPRITE_SLOTS.map(({ key, label, hint }) => {
                    const asset = pngSprites[key];
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2 px-2.5 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {asset ? (
                            <img
                              src={asset.url}
                              alt={label}
                              className="h-8 w-8 rounded-sm border border-line bg-subtle object-contain shrink-0"
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-sm border border-dashed border-line-strong bg-faint shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-ink-strong leading-tight">
                              {label}
                            </div>
                            <div className="text-2xs text-ink-faint truncate">
                              {asset ? asset.name : hint}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant={key === 'idle' && !asset ? 'primary' : 'outline'}
                            size="sm"
                            onClick={() => void handleChooseSinglePngClick(key)}
                            className="h-7 px-2.5 text-2xs"
                          >
                            {asset ? 'Swap' : 'Upload'}
                          </Button>
                          {asset && (
                            <IconButton
                              label={`Remove ${label} sprite`}
                              variant="ghost"
                              size="xs"
                              onClick={() => onClearPngSprite(key)}
                            >
                              <Trash2 size={12} strokeWidth={1.75} />
                            </IconButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Camera & Voice Lip-Sync Section */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                  {studioMode === 'png' ? 'Voice & Triggers' : 'Camera & Voice'}
                </span>
                {webcamStatus && trackingMode === 'webcam' && (
                  <StatusBadge variant="bordered">{webcamStatus}</StatusBadge>
                )}
              </div>

              {webcamError && (
                <AlertBanner
                  variant="danger"
                  title="Camera issue"
                  description={webcamError}
                  onDismiss={onClearWebcamError}
                />
              )}

              {micError && (
                <AlertBanner
                  variant="danger"
                  title="Microphone issue"
                  description={micError}
                  onDismiss={onClearMicError}
                />
              )}

              {studioMode === 'png' && (
                <div className="space-y-3">
                  <ToggleSwitch
                    label="Mic Lip-Sync"
                    description="Bounce and talk when speaking"
                    checked={trackingSettings.micLipSyncEnabled}
                    onChange={(micLipSyncEnabled) =>
                      onChangeTrackingSettings({ ...trackingSettings, micLipSyncEnabled })
                    }
                  />

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Mic size={12} strokeWidth={1.75} className="text-ink-subtle shrink-0" />
                      <div className="relative flex-1 h-2 rounded-full bg-subtle border border-line overflow-hidden">
                        <div
                          className="h-full bg-accent transition-[width] duration-75"
                          style={{ width: `${Math.min(100, Math.round(micLevel * 100))}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-danger-icon"
                          style={{ left: `${Math.min(100, Math.round(pngSettings.micThreshold * 100))}%` }}
                        />
                      </div>
                    </div>
                    <RangeSlider
                      label="Voice Threshold"
                      value={pngSettings.micThreshold}
                      min={0.04}
                      max={0.6}
                      step={0.01}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={(micThreshold) =>
                        onChangePngSettings({ ...pngSettings, micThreshold })
                      }
                    />
                  </div>

                  <ToggleSwitch
                    label="React to Cam Blink"
                    checked={pngSettings.reactToCamBlink}
                    onChange={(reactToCamBlink) =>
                      onChangePngSettings({ ...pngSettings, reactToCamBlink })
                    }
                  />
                  <ToggleSwitch
                    label="React to Cam Mouth"
                    checked={pngSettings.reactToCamMouth}
                    onChange={(reactToCamMouth) =>
                      onChangePngSettings({ ...pngSettings, reactToCamMouth })
                    }
                  />
                </div>
              )}

              {trackingSettings.cameraHardBlocked ? (
                <div className="rounded-lg border border-danger-line bg-danger-soft p-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-danger-ink">
                    <CameraOff size={13} strokeWidth={1.75} />
                    <span>Camera Completely Blocked</span>
                  </div>
                  <p className="text-2xs text-danger-muted">
                    Webcam access is disabled. Use Mic Lip-Sync or unblock the camera from the top
                    bar.
                  </p>
                </div>
              ) : trackingMode === 'webcam' ? (
                <div className="space-y-2">
                  <Button
                    variant="danger"
                    size="sm"
                    className="w-full"
                    onClick={() => onSetTrackingMode('idle')}
                  >
                    <Square size={12} strokeWidth={1.75} />
                    <span>Stop Camera</span>
                  </Button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button variant="outline" size="sm" onClick={onCalibrateHead}>
                      <span>Center Head</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={trackingSettings.cameraDisplayBlocked}
                      onClick={onOpenCameraFullscreen}
                    >
                      <span>Fullscreen Cam</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant={studioMode === 'png' ? 'outline' : 'primary'}
                  size="sm"
                  className="w-full"
                  onClick={() => onSetTrackingMode('webcam')}
                >
                  <Camera size={13} strokeWidth={1.75} />
                  <span>
                    {studioMode === 'png' ? 'Optional Camera Blink/Mouth' : 'Start Camera Tracking'}
                  </span>
                </Button>
              )}

              {studioMode !== 'png' && (
                <div className="pt-1 space-y-2">
                  <ToggleSwitch
                    label="Mic Lip-Sync"
                    description="Animate mouth from your voice"
                    checked={trackingSettings.micLipSyncEnabled}
                    onChange={(micLipSyncEnabled) =>
                      onChangeTrackingSettings({ ...trackingSettings, micLipSyncEnabled })
                    }
                  />
                  {trackingSettings.micLipSyncEnabled && (
                    <div className="flex items-center gap-2">
                      <Mic size={12} strokeWidth={1.75} className="text-ink-subtle shrink-0" />
                      <div className="flex-1 h-1.5 rounded-full bg-subtle border border-line overflow-hidden">
                        <div
                          className="h-full bg-accent transition-[width] duration-75"
                          style={{ width: `${Math.min(100, Math.round(micLevel * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Mode-Specific Motion / Physics Section */}
            {studioMode === '3d' && (
              <section className="p-4 space-y-3">
                <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                  Motion Tracking
                </span>
                <ToggleSwitch
                  label="Face & Eyes"
                  checked={trackingSettings.faceEnabled}
                  onChange={(faceEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, faceEnabled })
                  }
                />
                <ToggleSwitch
                  label="Hands & Fingers"
                  checked={trackingSettings.handsEnabled}
                  onChange={(handsEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, handsEnabled })
                  }
                />
                <ToggleSwitch
                  label="Body & Torso"
                  checked={trackingSettings.bodyEnabled}
                  onChange={(bodyEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, bodyEnabled })
                  }
                />
                <ToggleSwitch
                  label="Legs & Feet"
                  checked={trackingSettings.legsEnabled}
                  onChange={(legsEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, legsEnabled })
                  }
                />
                <ToggleSwitch
                  label="Mirror Movement"
                  checked={trackingSettings.mirror}
                  onChange={(mirror) =>
                    onChangeTrackingSettings({ ...trackingSettings, mirror })
                  }
                />
              </section>
            )}

            {studioMode === '2d' && (
              <section className="p-4 space-y-3">
                <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                  2D Tracking
                </span>
                <ToggleSwitch
                  label="Face & Eyes"
                  checked={trackingSettings.faceEnabled}
                  onChange={(faceEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, faceEnabled })
                  }
                />
                <ToggleSwitch
                  label="2D Hands"
                  checked={vtuber2dSettings.handTracking}
                  onChange={(handTracking) =>
                    onChangeVtuber2dSettings({ ...vtuber2dSettings, handTracking })
                  }
                />
                <ToggleSwitch
                  label="Body Lean"
                  checked={trackingSettings.bodyEnabled}
                  onChange={(bodyEnabled) =>
                    onChangeTrackingSettings({ ...trackingSettings, bodyEnabled })
                  }
                />
                <ToggleSwitch
                  label="Mirror Movement"
                  checked={trackingSettings.mirror}
                  onChange={(mirror) =>
                    onChangeTrackingSettings({ ...trackingSettings, mirror })
                  }
                />
              </section>
            )}

            {studioMode === 'png' && (
              <section className="p-4 space-y-3.5">
                <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                  Bounce Physics
                </span>
                <RangeSlider
                  label="Bounce Height"
                  value={pngSettings.bounceHeight}
                  min={0}
                  max={50}
                  step={1}
                  formatValue={(v) => `${Math.round(v)} px`}
                  onChange={(bounceHeight) =>
                    onChangePngSettings({ ...pngSettings, bounceHeight })
                  }
                />
                <RangeSlider
                  label="Squash & Stretch"
                  value={pngSettings.squashAmount}
                  min={0}
                  max={0.22}
                  step={0.01}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(squashAmount) =>
                    onChangePngSettings({ ...pngSettings, squashAmount })
                  }
                />
                <RangeSlider
                  label="Talking Scale"
                  value={pngSettings.talkScale}
                  min={1.0}
                  max={1.15}
                  step={0.01}
                  formatValue={(v) => `${v.toFixed(2)}×`}
                  onChange={(talkScale) =>
                    onChangePngSettings({ ...pngSettings, talkScale })
                  }
                />
                <ToggleSwitch
                  label="Dim When Silent"
                  checked={pngSettings.dimWhenSilent}
                  onChange={(dimWhenSilent) =>
                    onChangePngSettings({ ...pngSettings, dimWhenSilent })
                  }
                />
              </section>
            )}
          </>
        )}

        {activeTab === 'look' && (
          <>
            {/* Mood Expressions */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                  Moods
                </span>
                {(studioMode !== '3d' || activeAvatar) && (
                  <button
                    type="button"
                    onClick={onClearExpressions}
                    className="inline-flex items-center gap-1 text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                  >
                    <RotateCcw size={11} strokeWidth={1.75} />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {studioMode === '3d' && !activeAvatar ? (
                <p className="text-xs text-ink-subtle">
                  Import a <span className="font-mono">.vrm</span> model to trigger expressions.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    {presetExpressions.map((preset) => {
                      const active = (manualExpressions[preset] ?? 0) > 0.5;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            const nextVal = active ? 0 : 1;
                            presetExpressions.forEach((p) => {
                              if (p !== preset) onChangeExpression(p, 0);
                            });
                            onChangeExpression(preset, nextVal);
                          }}
                          className={`h-8 px-3 rounded-md border text-xs font-medium capitalize transition-colors duration-150 cursor-pointer ${
                            active
                              ? 'bg-accent text-accent-fg border-transparent'
                              : 'bg-surface text-ink-secondary border-line hover:bg-hover hover:text-ink-strong'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>

                  {expressionNames.length > 0 && (
                    <div className="pt-1 space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowAllExpressions((v) => !v)}
                        className="text-2xs font-medium text-ink-subtle hover:text-ink-strong cursor-pointer"
                      >
                        {showAllExpressions
                          ? 'Hide custom blendshapes'
                          : `Custom blendshapes (${expressionNames.length})`}
                      </button>

                      {showAllExpressions && (
                        <div className="space-y-3 pt-1">
                          {expressionNames.map((expr) => (
                            <RangeSlider
                              key={expr}
                              label={expr}
                              value={manualExpressions[expr] ?? 0}
                              min={0}
                              max={1}
                              step={0.02}
                              formatValue={(v) => `${Math.round(v * 100)}%`}
                              onChange={(val) => onChangeExpression(expr, val)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Camera Framing */}
            <section className="p-4 space-y-2.5">
              <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                Framing
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['face', 'bust', 'full'] as CameraPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onSelectCameraPreset(preset)}
                    className="h-8 px-2 rounded-md border border-line bg-surface text-xs font-medium capitalize text-ink-secondary hover:bg-hover hover:text-ink-strong transition-colors duration-150 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </section>

            {/* Stage Background & Lighting */}
            <section className="p-4 space-y-3">
              <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                Background
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'grid', label: 'Studio Grid' },
                    { id: 'canvas', label: 'Clean Canvas' },
                    { id: 'chroma-green', label: 'Chroma Green' },
                    { id: 'chroma-blue', label: 'Chroma Blue' },
                    { id: 'transparent', label: 'Transparent' },
                  ] as Array<{ id: StageBackdrop; label: string }>
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      onChangeStageSettings({ ...stageSettings, backdrop: b.id })
                    }
                    className={`h-8 px-2.5 rounded-md border text-xs font-medium text-left transition-colors duration-150 cursor-pointer ${
                      b.id === 'transparent' ? 'col-span-2' : ''
                    } ${
                      stageSettings.backdrop === b.id
                        ? 'bg-accent text-accent-fg border-transparent'
                        : 'bg-surface text-ink-secondary border-line hover:bg-hover'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {studioMode === '3d' ? (
                <>
                  <div className="pt-2 flex items-center justify-between">
                    <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
                      Lighting
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLightTuning((v) => !v)}
                      className="text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                    >
                      {showLightTuning ? 'Hide Sliders' : 'Fine-Tune'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'studio', label: 'Soft Studio' },
                        { id: 'editorial', label: 'Warm Key' },
                        { id: 'high-contrast', label: 'High Contrast' },
                        { id: 'flat', label: 'Flat Shaded' },
                      ] as Array<{ id: LightingPreset; label: string }>
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() =>
                          onChangeStageSettings({ ...stageSettings, lighting: l.id })
                        }
                        className={`h-8 px-2.5 rounded-md border text-xs font-medium text-left transition-colors duration-150 cursor-pointer ${
                          stageSettings.lighting === l.id
                            ? 'bg-accent text-accent-fg border-transparent'
                            : 'bg-surface text-ink-secondary border-line hover:bg-hover'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="pt-2">
                  <ToggleSwitch
                    label="Floor Grid"
                    checked={stageSettings.showFloorGrid}
                    onChange={(showFloorGrid) =>
                      onChangeStageSettings({ ...stageSettings, showFloorGrid })
                    }
                  />
                </div>
              )}

              {studioMode === '3d' && showLightTuning && (
                <div className="pt-3 border-t border-line-subtle space-y-3">
                  <ToggleSwitch
                    label="Floor Grid"
                    checked={stageSettings.showFloorGrid}
                    onChange={(showFloorGrid) =>
                      onChangeStageSettings({ ...stageSettings, showFloorGrid })
                    }
                  />
                  <RangeSlider
                    label="Main Light"
                    value={stageSettings.keyIntensity}
                    min={0}
                    max={2.5}
                    step={0.05}
                    onChange={(keyIntensity) =>
                      onChangeStageSettings({ ...stageSettings, keyIntensity })
                    }
                  />
                  <RangeSlider
                    label="Ambient Fill"
                    value={stageSettings.fillIntensity}
                    min={0}
                    max={2.0}
                    step={0.05}
                    onChange={(fillIntensity) =>
                      onChangeStageSettings({ ...stageSettings, fillIntensity })
                    }
                  />
                  <RangeSlider
                    label="Rim Light"
                    value={stageSettings.rimIntensity}
                    min={0}
                    max={2.5}
                    step={0.05}
                    onChange={(rimIntensity) =>
                      onChangeStageSettings({ ...stageSettings, rimIntensity })
                    }
                  />
                </div>
              )}
            </section>

            {/* OBS Studio Video Output */}
            <section className="p-4 space-y-3">
              <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
                OBS Studio Output
              </span>
              <ToggleSwitch
                label="Transparent Background"
                checked={obsTransparent}
                onChange={onChangeObsTransparent}
              />
              <Button
                variant={obsOutputOpen ? 'outline' : 'primary'}
                size="sm"
                className="w-full"
                onClick={onToggleObsOutput}
              >
                <Cast size={13} strokeWidth={1.75} />
                <span>
                  {isTauri
                    ? obsOutputOpen
                      ? 'Close OBS Output Window'
                      : 'Open OBS Output Window'
                    : obsOutputOpen
                      ? 'Exit OBS Clean Stage'
                      : 'Enter OBS Clean Stage'}
                </span>
              </Button>
              <p className="text-2xs text-ink-subtle leading-relaxed">
                {isTauri
                  ? 'Capture "Veil — OBS Output" in OBS Window Capture with Allow Transparency enabled.'
                  : 'Hides studio UI for clean window capture. Press Esc to exit.'}
              </p>
            </section>
          </>
        )}

        {activeTab === 'advanced' && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 p-1 rounded-lg bg-surface border border-line gap-1">
              {(
                [
                  { id: 'tuning', label: 'Tuning' },
                  { id: 'bridge', label: 'Bridge' },
                ] as Array<{ id: AdvancedSection; label: string }>
              ).map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onChangeAdvancedSection(sec.id)}
                  className={`h-7 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    advancedSection === sec.id
                      ? 'bg-accent text-accent-fg'
                      : 'text-ink-subtle hover:text-ink-strong'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {advancedSection === 'tuning' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-line-subtle">
                  <span className="text-xs font-medium text-ink-strong">
                    Demo Playback
                  </span>
                  <Button
                    variant={trackingMode === 'demo' ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() =>
                      onSetTrackingMode(trackingMode === 'demo' ? 'idle' : 'demo')
                    }
                  >
                    <Play size={12} strokeWidth={1.75} />
                    <span>{trackingMode === 'demo' ? 'Stop Demo' : 'Run Demo'}</span>
                  </Button>
                </div>

                <div className="space-y-3.5">
                  <RangeSlider
                    label="Movement Smoothing"
                    value={trackingSettings.smoothing}
                    min={0.05}
                    max={0.9}
                    step={0.05}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(smoothing) =>
                      onChangeTrackingSettings({ ...trackingSettings, smoothing })
                    }
                  />
                  <RangeSlider
                    label="Head Turn Gain"
                    value={trackingSettings.headSensitivity}
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    formatValue={(v) => `${v.toFixed(2)}×`}
                    onChange={(headSensitivity) =>
                      onChangeTrackingSettings({ ...trackingSettings, headSensitivity })
                    }
                  />
                  <RangeSlider
                    label="Mic Lip-Sync Gain"
                    value={trackingSettings.micGain}
                    min={0.5}
                    max={3.0}
                    step={0.1}
                    formatValue={(v) => `${v.toFixed(1)}×`}
                    onChange={(micGain) =>
                      onChangeTrackingSettings({ ...trackingSettings, micGain })
                    }
                  />
                  {studioMode === '3d' && (
                    <RangeSlider
                      label="Resting Arm Drop"
                      value={trackingSettings.armRestAngle}
                      min={0.6}
                      max={1.45}
                      step={0.02}
                      unit=" rad"
                      onChange={(armRestAngle) =>
                        onChangeTrackingSettings({ ...trackingSettings, armRestAngle })
                      }
                    />
                  )}
                  {studioMode === '2d' && (
                    <RangeSlider
                      label="2.5D Parallax Depth"
                      value={vtuber2dSettings.parallaxDepth}
                      min={0.2}
                      max={1.8}
                      step={0.05}
                      formatValue={(v) => `${v.toFixed(2)}×`}
                      onChange={(parallaxDepth) =>
                        onChangeVtuber2dSettings({ ...vtuber2dSettings, parallaxDepth })
                      }
                    />
                  )}
                </div>

                <div className="pt-3 border-t border-line-subtle space-y-3">
                  <ToggleSwitch
                    label="Auto Blink"
                    checked={trackingSettings.autoBlink}
                    onChange={(autoBlink) =>
                      onChangeTrackingSettings({ ...trackingSettings, autoBlink })
                    }
                  />
                  <ToggleSwitch
                    label="Gentle Breathing"
                    checked={trackingSettings.breathing}
                    onChange={(breathing) =>
                      onChangeTrackingSettings({ ...trackingSettings, breathing })
                    }
                  />
                  {studioMode === '3d' && (
                    <ToggleSwitch
                      label="T-Pose When Idle"
                      checked={trackingSettings.tPoseIdle}
                      onChange={(tPoseIdle) =>
                        onChangeTrackingSettings({ ...trackingSettings, tPoseIdle })
                      }
                    />
                  )}
                </div>

                {cameras.length > 0 && (
                  <div className="pt-3 border-t border-line-subtle space-y-1.5">
                    <label className="block text-xs font-medium text-ink-muted">
                      Camera Device
                    </label>
                    <select
                      value={selectedCameraId}
                      onChange={(e) => onSelectCameraId(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-line bg-surface text-xs text-ink focus:outline-none focus:border-line-focus"
                    >
                      {cameras.map((cam, idx) => (
                        <option key={cam.deviceId || idx} value={cam.deviceId}>
                          {cam.label || `Camera ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {advancedSection === 'bridge' && (
              <div className="space-y-3.5">
                <p className="text-xs text-ink-subtle leading-relaxed">
                  Connect external WebSocket tracking apps (OpenSeeFace, VSeeFace, or MediaPipe
                  Python).
                </p>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bridgeUrlInput}
                    onChange={(e) => setBridgeUrlInput(e.target.value)}
                    placeholder="ws://localhost:8765"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-line bg-surface font-mono text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-line-focus"
                  />
                  {bridgeState.status === 'connected' ? (
                    <Button variant="outline" size="sm" onClick={onDisconnectBridge}>
                      <WifiOff size={13} strokeWidth={1.75} />
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      loading={bridgeState.status === 'connecting'}
                      onClick={() => onConnectBridge(bridgeUrlInput)}
                    >
                      <Wifi size={13} strokeWidth={1.75} />
                    </Button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-2xs tabular-nums text-ink-subtle">
                    <StatusBadge
                      variant={bridgeState.status === 'error' ? 'danger' : 'bordered'}
                    >
                      {bridgeState.status.toUpperCase()}
                    </StatusBadge>
                    <span>{bridgeState.packetsReceived} pkts</span>
                  </div>
                  <Button variant="secondary" size="sm" onClick={onSendTestBridgePacket}>
                    Test Pose
                  </Button>
                </div>

                {bridgeState.lastError && (
                  <AlertBanner variant="danger" title={bridgeState.lastError} />
                )}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSchema((v) => !v)}
                    className="text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
                  >
                    {showSchema ? 'Hide JSON packet format' : 'View JSON packet format'}
                  </button>
                  {showSchema && (
                    <div className="mt-2 rounded-lg border border-line bg-surface overflow-hidden">
                      <div className="h-7 px-2.5 border-b border-line flex items-center justify-between">
                        <span className="font-mono text-2xs text-ink-subtle">JSON</span>
                        <button
                          type="button"
                          onClick={handleCopySchema}
                          className="inline-flex items-center gap-1 text-2xs font-mono text-ink-secondary hover:text-ink-strong cursor-pointer"
                        >
                          {copiedSchema ? (
                            <>
                              <Check size={11} strokeWidth={2} />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} strokeWidth={1.75} />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-2.5 font-mono text-2xs leading-relaxed text-ink-secondary overflow-x-auto custom-scrollbar">
                        {BRIDGE_SCHEMA_SAMPLE}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
