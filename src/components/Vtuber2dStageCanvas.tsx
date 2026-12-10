import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Layers, Upload } from 'lucide-react';
import { Button } from './ui/Primitives';
import {
  CameraPreset,
  StageSettings,
  TrackingFrame,
  TrackingSettings,
  TrackingSourceMode,
  Vtuber2dLayerKey,
  Vtuber2dLayers,
  Vtuber2dSettings,
} from '../types/vtuber';

interface Vtuber2dStageCanvasProps {
  trackingFrameRef: React.MutableRefObject<TrackingFrame>;
  trackingSettings: TrackingSettings;
  trackingMode: TrackingSourceMode;
  stageSettings: StageSettings;
  manualExpressions: Record<string, number>;
  vtuber2dLayers: Vtuber2dLayers;
  vtuber2dSettings: Vtuber2dSettings;
  onChangeVtuber2dSettings: (next: Vtuber2dSettings) => void;
  cameraPresetRequest: { preset: CameraPreset; nonce: number } | null;
  onDropImageFiles: (files: File[]) => void;
  onImportClick?: () => void;
  externalDraggingFile?: boolean;
  isObsOutput?: boolean;
}

const IMAGE_EXT_RE = /\.(png|webp|gif|svg|jpe?g)$/i;

function drawStageBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stage: StageSettings,
) {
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

    // Subtle horizon baseline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.88);
    ctx.lineTo(w, h * 0.88);
    ctx.stroke();
    ctx.restore();
  }
}

function drawContainedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  centerX: number,
  centerY: number,
  maxW: number,
  maxH: number,
) {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return;
  const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  ctx.drawImage(img, centerX - drawW * 0.5, centerY - drawH * 0.5, drawW, drawH);
}

function draw2dHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotZ: number,
  isLeft: boolean,
  curls: { thumb: number; index: number; middle: number; ring: number; little: number },
  spread: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotZ);
  const mirror = isLeft ? 1 : -1;

  // Palm
  ctx.fillStyle = '#f5f5f5';
  ctx.strokeStyle = '#171717';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-18, -16, 36, 34, 12);
  ctx.fill();
  ctx.stroke();

  // 4 fingers
  const fingerData = [
    { offset: -12 * mirror, curl: curls.index, len: 26, angle: -0.18 * spread * mirror },
    { offset: -4 * mirror, curl: curls.middle, len: 29, angle: -0.05 * spread * mirror },
    { offset: 4 * mirror, curl: curls.ring, len: 26, angle: 0.08 * spread * mirror },
    { offset: 12 * mirror, curl: curls.little, len: 21, angle: 0.22 * spread * mirror },
  ];

  for (const f of fingerData) {
    const visibleLen = f.len * (1 - f.curl * 0.72);
    ctx.save();
    ctx.translate(f.offset, -14);
    ctx.rotate(f.angle);
    ctx.beginPath();
    ctx.roundRect(-3.5, -visibleLen, 7, Math.max(8, visibleLen + 4), 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Thumb
  const thumbLen = 19 * (1 - curls.thumb * 0.55);
  ctx.save();
  ctx.translate(16 * mirror, 4);
  ctx.rotate((0.65 - curls.thumb * 0.5) * mirror);
  ctx.beginPath();
  ctx.roundRect(-3.5, -thumbLen, 7, Math.max(8, thumbLen + 2), 3.5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export const Vtuber2dStageCanvas: React.FC<Vtuber2dStageCanvasProps> = ({
  trackingFrameRef,
  trackingSettings,
  trackingMode,
  stageSettings,
  manualExpressions,
  vtuber2dLayers,
  vtuber2dSettings,
  onChangeVtuber2dSettings,
  cameraPresetRequest,
  onDropImageFiles,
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
  const v2dSettingsRef = useRef(vtuber2dSettings);

  useEffect(() => {
    settingsRef.current = trackingSettings;
    modeRef.current = trackingMode;
    stageRef.current = stageSettings;
    exprRef.current = manualExpressions;
    v2dSettingsRef.current = vtuber2dSettings;
  }, [trackingSettings, trackingMode, stageSettings, manualExpressions, vtuber2dSettings]);

  // Cache loaded HTMLImageElements for custom 2D layers
  const loadedImagesRef = useRef<Partial<Record<Vtuber2dLayerKey, HTMLImageElement>>>({});
  useEffect(() => {
    const keys: Vtuber2dLayerKey[] = [
      'backHair',
      'body',
      'head',
      'eyesOpen',
      'eyesClosed',
      'mouthClosed',
      'mouthOpen',
      'frontHair',
    ];
    for (const k of keys) {
      const asset = vtuber2dLayers[k];
      if (!asset) {
        delete loadedImagesRef.current[k];
      } else {
        const existing = loadedImagesRef.current[k];
        if (!existing || existing.dataset.srcUrl !== asset.url) {
          const img = new Image();
          img.dataset.srcUrl = asset.url;
          img.src = asset.url;
          loadedImagesRef.current[k] = img;
        }
      }
    }
  }, [vtuber2dLayers]);

  // Smooth internal rig state + camera transition
  const smoothStateRef = useRef({
    yaw: 0,
    pitch: 0,
    roll: 0,
    eyeX: 0,
    eyeY: 0,
    blinkL: 0,
    blinkR: 0,
    aa: 0,
    ih: 0,
    ou: 0,
    ee: 0,
    oh: 0,
    bodyX: 0,
    bodyRoll: 0,
    hairLagX: 0,
    hairLagY: 0,
    happy: 0,
    angry: 0,
    sad: 0,
    surprised: 0,
    relaxed: 0,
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
      camAnimRef.current = { active: true, goalZoom: 1.48, goalX: 0, goalY: 95 };
    } else if (cameraPresetRequest.preset === 'bust') {
      camAnimRef.current = { active: true, goalZoom: 1.0, goalX: 0, goalY: 0 };
    } else {
      camAnimRef.current = { active: true, goalZoom: 0.78, goalX: 0, goalY: -30 };
    }
  }, [cameraPresetRequest]);

  // Drag to pan & wheel to zoom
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
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      const ts = settingsRef.current;
      const frame = trackingFrameRef.current;
      const stage = stageRef.current;
      const manual = exprRef.current;
      const v2d = v2dSettingsRef.current;
      const sm = smoothStateRef.current;

      // Animate framing preset transitions
      if (camAnimRef.current.active) {
        const a = 1 - Math.exp(-9 * dt);
        const nextZoom = v2d.zoom + (camAnimRef.current.goalZoom - v2d.zoom) * a;
        const nextX = v2d.offsetX + (camAnimRef.current.goalX - v2d.offsetX) * a;
        const nextY = v2d.offsetY + (camAnimRef.current.goalY - v2d.offsetY) * a;
        v2dSettingsRef.current = { ...v2d, zoom: nextZoom, offsetX: nextX, offsetY: nextY };
        onChangeVtuber2dSettings(v2dSettingsRef.current);
        if (
          Math.abs(camAnimRef.current.goalZoom - nextZoom) < 0.004 &&
          Math.abs(camAnimRef.current.goalY - nextY) < 0.5
        ) {
          camAnimRef.current.active = false;
        }
      }

      const faceOn = ts.faceEnabled && frame.faceDetected;
      const bodyOn = ts.bodyEnabled && frame.body.detected;
      const micOn = ts.micLipSyncEnabled && frame.micActive;
      const sens = ts.headSensitivity;
      const lambda = 26 - ts.smoothing * 18;
      const alpha = 1 - Math.exp(-lambda * dt);

      const tYaw = faceOn ? Math.max(-0.9, Math.min(0.9, frame.headRotation.yaw * sens)) : 0;
      const tPitch = faceOn ? Math.max(-0.7, Math.min(0.7, frame.headRotation.pitch * sens)) : 0;
      const tRoll = faceOn ? Math.max(-0.6, Math.min(0.6, frame.headRotation.roll * sens)) : 0;

      sm.yaw += (tYaw - sm.yaw) * alpha;
      sm.pitch += (tPitch - sm.pitch) * alpha;
      sm.roll += (tRoll - sm.roll) * alpha;

      const tEyeX = faceOn ? Math.max(-1, Math.min(1, frame.eyeLook.x * 1.4)) : 0;
      const tEyeY = faceOn ? Math.max(-1, Math.min(1, frame.eyeLook.y * 1.4)) : 0;
      sm.eyeX += (tEyeX - sm.eyeX) * Math.min(1, alpha * 1.3);
      sm.eyeY += (tEyeY - sm.eyeY) * Math.min(1, alpha * 1.3);

      const blinkCycle = elapsed % 4.1;
      const autoBlink =
        ts.autoBlink && blinkCycle > 3.93
          ? Math.sin(((blinkCycle - 3.93) / 0.17) * Math.PI)
          : 0;
      const tBlinkL = faceOn ? Math.min(1, Math.max(0, (frame.blinkLeft - 0.15) / 0.45)) : autoBlink;
      const tBlinkR = faceOn ? Math.min(1, Math.max(0, (frame.blinkRight - 0.15) / 0.45)) : autoBlink;
      sm.blinkL += (tBlinkL - sm.blinkL) * Math.min(1, alpha * 1.7);
      sm.blinkR += (tBlinkR - sm.blinkR) * Math.min(1, alpha * 1.7);

      const mAa = Math.max(faceOn ? frame.mouth.aa : 0, micOn ? frame.micMouth.aa : 0);
      const mIh = Math.max(faceOn ? frame.mouth.ih : 0, micOn ? frame.micMouth.ih : 0);
      const mOu = Math.max(faceOn ? frame.mouth.ou : 0, micOn ? frame.micMouth.ou : 0);
      const mEe = Math.max(faceOn ? frame.mouth.ee : 0, micOn ? frame.micMouth.ee : 0);
      const mOh = Math.max(faceOn ? frame.mouth.oh : 0, micOn ? frame.micMouth.oh : 0);

      sm.aa += (mAa - sm.aa) * Math.min(1, alpha * 1.6);
      sm.ih += (mIh - sm.ih) * Math.min(1, alpha * 1.6);
      sm.ou += (mOu - sm.ou) * Math.min(1, alpha * 1.6);
      sm.ee += (mEe - sm.ee) * Math.min(1, alpha * 1.6);
      sm.oh += (mOh - sm.oh) * Math.min(1, alpha * 1.6);

      const tBodyX = bodyOn ? frame.body.hipOffset.x * 160 : sm.yaw * 14;
      const tBodyRoll = bodyOn ? frame.body.spine.roll * 0.45 : sm.roll * 0.16;
      sm.bodyX += (tBodyX - sm.bodyX) * alpha * 0.7;
      sm.bodyRoll += (tBodyRoll - sm.bodyRoll) * alpha * 0.7;

      sm.hairLagX += (sm.yaw - sm.hairLagX) * Math.min(1, dt * 7);
      sm.hairLagY += (sm.pitch - sm.hairLagY) * Math.min(1, dt * 7);

      const tHappy = Math.max(faceOn ? frame.faceExpressions.happy : 0, manual.happy ?? 0);
      const tAngry = Math.max(faceOn ? frame.faceExpressions.angry : 0, manual.angry ?? 0);
      const tSad = Math.max(faceOn ? frame.faceExpressions.sad : 0, manual.sad ?? 0);
      const tSurprised = Math.max(faceOn ? frame.faceExpressions.surprised : 0, manual.surprised ?? 0);
      const tRelaxed = manual.relaxed ?? 0;

      sm.happy += (tHappy - sm.happy) * alpha;
      sm.angry += (tAngry - sm.angry) * alpha;
      sm.sad += (tSad - sm.sad) * alpha;
      sm.surprised += (tSurprised - sm.surprised) * alpha;
      sm.relaxed += (tRelaxed - sm.relaxed) * alpha;

      const breath = ts.breathing ? Math.sin(elapsed * 1.75) : 0;

      ctx.save();
      ctx.scale(dpr, dpr);
      drawStageBackdrop(ctx, w, h, stage);

      const baseScale = Math.min(w, h) / 560;
      const totalScale = baseScale * v2d.zoom;
      const cx = w * 0.5 + v2d.offsetX;
      const cy = h * 0.56 + v2d.offsetY;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(totalScale, totalScale);

      const imgs = loadedImagesRef.current;
      const hasAnyCustom = Object.values(imgs).some(
        (img) => img && img.complete && img.naturalWidth > 0,
      );

      if (hasAnyCustom) {
        const pDepth = v2d.parallaxDepth;
        const headOffsetX = -sm.yaw * 28 * pDepth;
        const headOffsetY = sm.pitch * 22 * pDepth + breath * 3.2;
        const angryShakeX = sm.angry > 0.3 ? Math.sin(elapsed * 55) * 3 * sm.angry : 0;
        const happyHopY = sm.happy > 0.3 ? -Math.abs(Math.sin(elapsed * 6)) * 7 * sm.happy : 0;
        const sadTilt = sm.sad > 0.3 ? -0.04 * sm.sad : 0;

        ctx.save();
        ctx.translate(angryShakeX, happyHopY);
        ctx.rotate(sadTilt);

        // Custom 2D PNG Layered Puppet Renderer
        const boxW = 360;
        const boxH = 440;

        // 1. Back Hair
        if (imgs.backHair) {
          ctx.save();
          ctx.translate(
            sm.bodyX + headOffsetX * 0.45 - sm.hairLagX * 14 * pDepth,
            -30 + headOffsetY * 0.85 - sm.hairLagY * 8 * pDepth,
          );
          ctx.rotate(-sm.roll * 0.55);
          drawContainedImage(ctx, imgs.backHair, 0, 0, boxW, boxH);
          ctx.restore();
        }

        // 2. Body
        if (imgs.body) {
          ctx.save();
          ctx.translate(sm.bodyX, 115 + breath * 2.2);
          ctx.rotate(-sm.bodyRoll);
          ctx.scale(1 + breath * 0.008, 1 - breath * 0.008);
          drawContainedImage(ctx, imgs.body, 0, -90, boxW, boxH);
          ctx.restore();
        }

        // 3. Head + Face Group
        ctx.save();
        ctx.translate(sm.bodyX + headOffsetX, -32 + headOffsetY);
        ctx.rotate(-sm.roll * 0.85);
        const yawSquash = 1 - Math.abs(sm.yaw) * 0.07 * pDepth;
        ctx.scale(yawSquash, 1);

        if (imgs.head) {
          drawContainedImage(ctx, imgs.head, 0, 0, boxW, boxH);
        }

        // Eyes (Open vs Closed, or vertical squash if only eyesOpen provided)
        const avgBlink = (sm.blinkL + sm.blinkR) * 0.5;
        const eyePx = -sm.yaw * 10 * pDepth + sm.eyeX * 4;
        const eyePy = sm.pitch * 8 * pDepth - sm.eyeY * 3;
        ctx.save();
        ctx.translate(eyePx, eyePy);
        if (avgBlink > 0.55 && imgs.eyesClosed) {
          drawContainedImage(ctx, imgs.eyesClosed, 0, 0, boxW, boxH);
        } else if (imgs.eyesOpen) {
          const openScaleY = Math.max(0.12, (1 - avgBlink * 0.85) * (1 + sm.surprised * 0.12 - sm.relaxed * 0.15));
          ctx.scale(1, openScaleY);
          drawContainedImage(ctx, imgs.eyesOpen, 0, 0, boxW, boxH);
        }
        ctx.restore();

        // Mouth (Closed vs Open with jaw scale)
        const mouthEnergy = Math.max(sm.aa, sm.oh, sm.ih * 0.7, sm.ee * 0.5, sm.ou * 0.6);
        ctx.save();
        ctx.translate(-sm.yaw * 8 * pDepth, sm.pitch * 6 * pDepth);
        if (mouthEnergy > 0.22 && imgs.mouthOpen) {
          const openScale = 0.85 + mouthEnergy * 0.32;
          ctx.scale(1, openScale);
          drawContainedImage(ctx, imgs.mouthOpen, 0, 0, boxW, boxH);
        } else if (imgs.mouthClosed) {
          drawContainedImage(ctx, imgs.mouthClosed, 0, 0, boxW, boxH);
        }
        ctx.restore();

        // Front Hair
        if (imgs.frontHair) {
          ctx.save();
          ctx.translate(-sm.yaw * 11 * pDepth, sm.pitch * 8 * pDepth);
          drawContainedImage(ctx, imgs.frontHair, 0, 0, boxW, boxH);
          ctx.restore();
        }

        ctx.restore(); // end head group

        // Tracked 2D Hands (rendered in front when detected & enabled)
        if (v2d.handTracking && ts.handsEnabled) {
          if (frame.leftHand.detected) {
            const hx = Math.max(-210, Math.min(210, frame.leftHand.wristPosition.x * 165));
            const hy = Math.max(-140, Math.min(180, -frame.leftHand.wristPosition.y * 145 + 75));
            draw2dHand(
              ctx,
              hx,
              hy,
              -frame.leftHand.wristRotation.z,
              true,
              frame.leftHand.curls,
              frame.leftHand.spread,
            );
          }
          if (frame.rightHand.detected) {
            const hx = Math.max(-210, Math.min(210, frame.rightHand.wristPosition.x * 165));
            const hy = Math.max(-140, Math.min(180, -frame.rightHand.wristPosition.y * 145 + 75));
            draw2dHand(
              ctx,
              hx,
              hy,
              -frame.rightHand.wristRotation.z,
              false,
              frame.rightHand.curls,
              frame.rightHand.spread,
            );
          }
        }

        ctx.restore();
      }

      ctx.restore(); // end camera transform
      ctx.restore(); // end dpr scale

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [trackingFrameRef, onChangeVtuber2dSettings]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.max(0.4, Math.min(2.6, +(vtuber2dSettings.zoom * factor).toFixed(3)));
    onChangeVtuber2dSettings({ ...vtuber2dSettings, zoom: nextZoom });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    dragPanRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: vtuber2dSettings.offsetX,
      origY: vtuber2dSettings.offsetY,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragPanRef.current.active) return;
    const dx = e.clientX - dragPanRef.current.startX;
    const dy = e.clientY - dragPanRef.current.startY;
    onChangeVtuber2dSettings({
      ...vtuber2dSettings,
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
          onDropImageFiles(files);
        }
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {!isObsOutput && !Object.values(vtuber2dLayers).some(Boolean) && !isDragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="pointer-events-auto w-full max-w-64 rounded-xl border border-line bg-surface-glass backdrop-blur-md p-5 flex flex-col items-center text-center gap-3 cursor-default"
          >
            <div className="h-9 w-9 rounded-lg border border-line bg-subtle flex items-center justify-center text-ink-strong">
              <Layers size={16} strokeWidth={1.75} />
            </div>
            <div className="space-y-0.5">
              <div className="font-display text-sm font-semibold text-ink-strong">
                No 2D Layers
              </div>
              <div className="font-mono text-2xs text-ink-faint">Drop PNG / SVG</div>
            </div>
            {onImportClick && (
              <Button variant="primary" size="sm" className="w-full" onClick={onImportClick}>
                <FolderOpen size={13} strokeWidth={1.75} />
                <span>Import 2D</span>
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
            Drop 2D image layer(s)
          </div>
        </div>
      )}
    </div>
  );
};
