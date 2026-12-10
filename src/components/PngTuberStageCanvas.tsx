import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Image as ImageIcon, Upload } from 'lucide-react';
import { Button } from './ui/Primitives';
import {
  CameraPreset,
  PngTuberSettings,
  PngTuberSlotKey,
  PngTuberSprites,
  StageSettings,
  TrackingFrame,
  TrackingSettings,
  TrackingSourceMode,
} from '../types/vtuber';

interface PngTuberStageCanvasProps {
  trackingFrameRef: React.MutableRefObject<TrackingFrame>;
  trackingSettings: TrackingSettings;
  trackingMode: TrackingSourceMode;
  micLevelRef: React.MutableRefObject<number>;
  stageSettings: StageSettings;
  manualExpressions: Record<string, number>;
  pngSprites: PngTuberSprites;
  pngSettings: PngTuberSettings;
  onChangePngSettings: (next: PngTuberSettings) => void;
  cameraPresetRequest: { preset: CameraPreset; nonce: number } | null;
  onDropSpriteFiles: (files: File[]) => void;
  onImportClick?: () => void;
  externalDraggingFile?: boolean;
  isObsOutput?: boolean;
}

const IMAGE_EXT_RE = /\.(png|webp|gif|svg|jpe?g)$/i;

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, stage: StageSettings) {
  if (stage.backdrop === 'transparent') {
    ctx.clearRect(0, 0, w, h);
    return;
  }

  let bg = '#0a0a0a';
  if (stage.backdrop === 'chroma-green') bg = '#00b140';
  else if (stage.backdrop === 'chroma-blue') bg = '#0047bb';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (stage.showFloorGrid && (stage.backdrop === 'grid' || stage.backdrop === 'canvas')) {
    const step = 40;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (w % step) * 0.5; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = (h % step) * 0.5; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

export const PngTuberStageCanvas: React.FC<PngTuberStageCanvasProps> = ({
  trackingFrameRef,
  trackingSettings,
  trackingMode,
  micLevelRef,
  stageSettings,
  manualExpressions,
  pngSprites,
  pngSettings,
  onChangePngSettings,
  cameraPresetRequest,
  onDropSpriteFiles,
  onImportClick,
  externalDraggingFile = false,
  isObsOutput = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const isDragging = draggingFile || externalDraggingFile;

  const settingsRef = useRef(trackingSettings);
  const modeRef = useRef(trackingMode);
  const stageRef = useRef(stageSettings);
  const exprRef = useRef(manualExpressions);
  const pngSettingsRef = useRef(pngSettings);

  useEffect(() => {
    settingsRef.current = trackingSettings;
    modeRef.current = trackingMode;
    stageRef.current = stageSettings;
    exprRef.current = manualExpressions;
    pngSettingsRef.current = pngSettings;
  }, [trackingSettings, trackingMode, stageSettings, manualExpressions, pngSettings]);

  const loadedSpritesRef = useRef<Partial<Record<PngTuberSlotKey, HTMLImageElement>>>({});
  useEffect(() => {
    const keys: PngTuberSlotKey[] = ['idle', 'talking', 'blink', 'talkingBlink'];
    for (const k of keys) {
      const asset = pngSprites[k];
      if (!asset) {
        delete loadedSpritesRef.current[k];
      } else {
        const existing = loadedSpritesRef.current[k];
        if (!existing || existing.dataset.srcUrl !== asset.url) {
          const img = new Image();
          img.dataset.srcUrl = asset.url;
          img.src = asset.url;
          loadedSpritesRef.current[k] = img;
        }
      }
    }
  }, [pngSprites]);

  const physicsRef = useRef({
    wasTalking: false,
    lastTalkAt: 0,
    bounceY: 0,
    bounceVel: 0,
    squash: 0,
    scale: 1,
    dimAlpha: 1,
  });

  const camAnimRef = useRef<{ active: boolean; goalZoom: number; goalX: number; goalY: number }>({
    active: false,
    goalZoom: 1,
    goalX: 0,
    goalY: 0,
  });

  useEffect(() => {
    if (!cameraPresetRequest) return;
    if (cameraPresetRequest.preset === 'face') {
      camAnimRef.current = { active: true, goalZoom: 1.4, goalX: 0, goalY: 80 };
    } else if (cameraPresetRequest.preset === 'bust') {
      camAnimRef.current = { active: true, goalZoom: 1.0, goalX: 0, goalY: 0 };
    } else {
      camAnimRef.current = { active: true, goalZoom: 0.75, goalX: 0, goalY: -20 };
    }
  }, [cameraPresetRequest]);

  const dragPanRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let raf = 0;
    let lastNow = performance.now();
    const startNow = lastNow;

    const tick = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;
      const elapsed = (now - startNow) / 1000;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      const ts = settingsRef.current;
      const mode = modeRef.current;
      const frame = trackingFrameRef.current;
      const stage = stageRef.current;
      const manual = exprRef.current;
      const ps = pngSettingsRef.current;
      const phys = physicsRef.current;

      if (camAnimRef.current.active) {
        const a = 1 - Math.exp(-9 * dt);
        const nextZoom = ps.zoom + (camAnimRef.current.goalZoom - ps.zoom) * a;
        const nextX = ps.offsetX + (camAnimRef.current.goalX - ps.offsetX) * a;
        const nextY = ps.offsetY + (camAnimRef.current.goalY - ps.offsetY) * a;
        pngSettingsRef.current = { ...ps, zoom: nextZoom, offsetX: nextX, offsetY: nextY };
        onChangePngSettings(pngSettingsRef.current);
        if (
          Math.abs(camAnimRef.current.goalZoom - nextZoom) < 0.004 &&
          Math.abs(camAnimRef.current.goalY - nextY) < 0.5
        ) {
          camAnimRef.current.active = false;
        }
      }

      // Compute active talking & blinking signals
      const micOn = ts.micLipSyncEnabled && frame.micActive;
      const camFaceOn = ts.faceEnabled && frame.faceDetected;
      const voiceVal = micOn
        ? Math.max(micLevelRef.current, frame.micMouth.aa, frame.micMouth.oh)
        : 0;
      const camMouthVal =
        ps.reactToCamMouth && (camFaceOn || mode === 'demo')
          ? Math.max(frame.mouth.aa, frame.mouth.oh, frame.mouth.ih)
          : 0;

      const rawTalking =
        voiceVal >= ps.micThreshold || camMouthVal >= Math.max(0.18, ps.micThreshold);

      if (rawTalking) {
        phys.lastTalkAt = now;
      }
      const isTalking = rawTalking || now - phys.lastTalkAt < 110;

      // Spring bounce impulse on speech onset & syllable peaks
      if (isTalking && !phys.wasTalking) {
        phys.bounceVel = -Math.sqrt(2 * 1800 * Math.max(4, ps.bounceHeight));
        phys.squash = ps.squashAmount;
      } else if (isTalking && voiceVal > ps.micThreshold * 1.45 && phys.bounceY > -4) {
        phys.bounceVel = Math.min(
          phys.bounceVel,
          -Math.sqrt(2 * 1400 * Math.max(2, ps.bounceHeight * 0.55)),
        );
      }
      phys.wasTalking = isTalking;

      // Damped spring gravity back to baseline y=0
      phys.bounceVel += 1800 * dt;
      phys.bounceY += phys.bounceVel * dt;
      if (phys.bounceY > 0) {
        phys.bounceY = 0;
        phys.bounceVel = 0;
      }

      const alpha = 1 - Math.exp(-16 * dt);
      const targetSquash = isTalking ? Math.sin(elapsed * 22) * ps.squashAmount * 0.45 : 0;
      phys.squash += (targetSquash - phys.squash) * alpha;

      const targetScale = isTalking ? ps.talkScale : 1;
      phys.scale += (targetScale - phys.scale) * alpha;

      const targetDim = ps.dimWhenSilent && !isTalking ? 0.55 : 1;
      phys.dimAlpha += (targetDim - phys.dimAlpha) * alpha;

      // Blink detection (webcam blink or auto-blink)
      const blinkCycle = elapsed % 4.0;
      const autoBlink = ts.autoBlink && blinkCycle > 3.84;
      const camBlink =
        ps.reactToCamBlink &&
        (camFaceOn || mode === 'demo') &&
        (frame.blinkLeft + frame.blinkRight) * 0.5 > 0.52;
      const isBlinking = camBlink || autoBlink;

      ctx.save();
      ctx.scale(dpr, dpr);
      drawBackdrop(ctx, w, h, stage);

      // Select sprite based on 4-state priority
      const imgs = loadedSpritesRef.current;
      const ready = (k: PngTuberSlotKey) => {
        const img = imgs[k];
        return img && img.complete && img.naturalWidth > 0 ? img : null;
      };

      let chosen: HTMLImageElement | null;
      if (isTalking && isBlinking) {
        chosen = ready('talkingBlink') ?? ready('talking') ?? ready('blink') ?? ready('idle');
      } else if (isTalking) {
        chosen = ready('talking') ?? ready('idle');
      } else if (isBlinking) {
        chosen = ready('blink') ?? ready('idle');
      } else {
        chosen = ready('idle') ?? ready('talking') ?? ready('blink') ?? ready('talkingBlink');
      }

      if (chosen) {
        const maxDrawW = w * 0.72;
        const maxDrawH = h * 0.76;
        const fit = Math.min(maxDrawW / chosen.naturalWidth, maxDrawH / chosen.naturalHeight);
        const drawW = chosen.naturalWidth * fit;
        const drawH = chosen.naturalHeight * fit;

        const breathScaleY = ts.breathing ? Math.sin(elapsed * 1.8) * 0.008 : 0;
        const angryShakeX = (manual.angry ?? 0) > 0.5 ? Math.sin(elapsed * 55) * 3 : 0;
        const happyHopY = (manual.happy ?? 0) > 0.5 ? -Math.abs(Math.sin(elapsed * 6)) * 8 : 0;
        const sadTilt = (manual.sad ?? 0) > 0.5 ? -0.04 : 0;

        ctx.save();
        ctx.translate(
          w * 0.5 + ps.offsetX + angryShakeX,
          h * 0.52 + ps.offsetY + phys.bounceY + happyHopY,
        );
        ctx.rotate(sadTilt);
        ctx.scale(
          ps.zoom * phys.scale * (1 + phys.squash),
          ps.zoom * phys.scale * (1 - phys.squash + breathScaleY),
        );

        if (phys.dimAlpha < 0.99) {
          ctx.filter = `brightness(${phys.dimAlpha.toFixed(2)})`;
        }

        // Pivot slightly toward bottom so squash-stretch stays grounded
        ctx.drawImage(chosen, -drawW * 0.5, -drawH * 0.52, drawW, drawH);
        ctx.restore();
      }

      ctx.restore();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [trackingFrameRef, micLevelRef, onChangePngSettings]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.max(0.35, Math.min(3.0, +(pngSettings.zoom * factor).toFixed(3)));
    onChangePngSettings({ ...pngSettings, zoom: nextZoom });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    dragPanRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pngSettings.offsetX,
      origY: pngSettings.offsetY,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragPanRef.current.active) return;
    const dx = e.clientX - dragPanRef.current.startX;
    const dy = e.clientY - dragPanRef.current.startY;
    onChangePngSettings({
      ...pngSettings,
      offsetX: dragPanRef.current.origX + dx,
      offsetY: dragPanRef.current.origY + dy,
    });
  };

  const handleMouseUp = () => {
    dragPanRef.current.active = false;
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none cursor-grab active:cursor-grabbing ${
        !isObsOutput && stageSettings.backdrop === 'transparent' ? 'stage-transparent-checker' : ''
      }`}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!draggingFile) setDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFile(false);
        const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
          IMAGE_EXT_RE.test(f.name),
        );
        if (files.length > 0) {
          onDropSpriteFiles(files);
        }
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {!isObsOutput && !Object.values(pngSprites).some(Boolean) && !isDragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="pointer-events-auto w-full max-w-64 rounded-xl border border-line bg-surface-glass backdrop-blur-md p-5 flex flex-col items-center text-center gap-3 cursor-default"
          >
            <div className="h-9 w-9 rounded-lg border border-line bg-subtle flex items-center justify-center text-ink-strong">
              <ImageIcon size={16} strokeWidth={1.75} />
            </div>
            <div className="space-y-0.5">
              <div className="font-display text-sm font-semibold text-ink-strong">
                No PNG Sprite
              </div>
              <div className="font-mono text-2xs text-ink-faint">Drop PNG / SVG</div>
            </div>
            {onImportClick && (
              <Button variant="primary" size="sm" className="w-full" onClick={onImportClick}>
                <FolderOpen size={13} strokeWidth={1.75} />
                <span>Import PNG</span>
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
            Drop PNG sprite(s)
          </div>
        </div>
      )}
    </div>
  );
};
