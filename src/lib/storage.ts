import {
  AdvancedSection,
  DEFAULT_PNGTUBER_SETTINGS,
  DEFAULT_STAGE_SETTINGS,
  DEFAULT_TRACKING_SETTINGS,
  DEFAULT_VTUBER_2D_SETTINGS,
  DockTab,
  PngTuberSettings,
  PngTuberSlotKey,
  StageSettings,
  StudioMode,
  TrackingSettings,
  Vtuber2dLayerKey,
  Vtuber2dSettings,
} from '../types/vtuber';

const PREFS_KEY = 'veil_studio_prefs_v1';
const DB_NAME = 'veil_assets_v1';
const DB_VERSION = 1;

export interface PersistedStudioPrefs {
  studioMode: StudioMode;
  activeTab: DockTab;
  advancedSection: AdvancedSection;
  sidebarOpen: boolean;
  trackingSettings: TrackingSettings;
  stageSettings: StageSettings;
  vtuber2dSettings: Vtuber2dSettings;
  pngSettings: PngTuberSettings;
  bridgeUrl: string;
  activeAvatarId: string | null;
}

export const DEFAULT_STUDIO_PREFS: PersistedStudioPrefs = {
  studioMode: '3d',
  activeTab: 'studio',
  advancedSection: 'tuning',
  sidebarOpen: true,
  trackingSettings: DEFAULT_TRACKING_SETTINGS,
  stageSettings: DEFAULT_STAGE_SETTINGS,
  vtuber2dSettings: DEFAULT_VTUBER_2D_SETTINGS,
  pngSettings: DEFAULT_PNGTUBER_SETTINGS,
  bridgeUrl: 'ws://localhost:8765',
  activeAvatarId: null,
};

export function loadStudioPrefs(): PersistedStudioPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_STUDIO_PREFS;
    const parsed = JSON.parse(raw) as Partial<PersistedStudioPrefs>;

    const studioMode: StudioMode =
      parsed.studioMode === '3d' || parsed.studioMode === '2d' || parsed.studioMode === 'png'
        ? parsed.studioMode
        : DEFAULT_STUDIO_PREFS.studioMode;

    const activeTab: DockTab =
      parsed.activeTab === 'studio' || parsed.activeTab === 'look' || parsed.activeTab === 'advanced'
        ? parsed.activeTab
        : DEFAULT_STUDIO_PREFS.activeTab;

    const advancedSection: AdvancedSection =
      parsed.advancedSection === 'tuning' || parsed.advancedSection === 'bridge'
        ? parsed.advancedSection
        : DEFAULT_STUDIO_PREFS.advancedSection;

    return {
      studioMode,
      activeTab,
      advancedSection,
      sidebarOpen:
        typeof parsed.sidebarOpen === 'boolean'
          ? parsed.sidebarOpen
          : DEFAULT_STUDIO_PREFS.sidebarOpen,
      trackingSettings: {
        ...DEFAULT_TRACKING_SETTINGS,
        ...(parsed.trackingSettings ?? {}),
      },
      stageSettings: {
        ...DEFAULT_STAGE_SETTINGS,
        ...(parsed.stageSettings ?? {}),
      },
      vtuber2dSettings: {
        ...DEFAULT_VTUBER_2D_SETTINGS,
        ...(parsed.vtuber2dSettings ?? {}),
      },
      pngSettings: {
        ...DEFAULT_PNGTUBER_SETTINGS,
        ...(parsed.pngSettings ?? {}),
      },
      bridgeUrl:
        typeof parsed.bridgeUrl === 'string' && parsed.bridgeUrl.trim()
          ? parsed.bridgeUrl
          : DEFAULT_STUDIO_PREFS.bridgeUrl,
      activeAvatarId:
        typeof parsed.activeAvatarId === 'string' ? parsed.activeAvatarId : null,
    };
  } catch {
    return DEFAULT_STUDIO_PREFS;
  }
}

export function saveStudioPrefs(prefs: PersistedStudioPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or storage errors
  }
}

export interface StoredVrmRecord {
  id: string;
  fileName: string;
  blob: Blob;
  createdAt: number;
}

export interface StoredLayer2dRecord {
  key: Vtuber2dLayerKey;
  name: string;
  blob: Blob;
}

export interface StoredPngSpriteRecord {
  key: PngTuberSlotKey;
  name: string;
  blob: Blob;
}

interface RawStoredVrmRecord {
  id: string;
  fileName: string;
  data?: ArrayBuffer;
  mimeType?: string;
  blob?: Blob;
  createdAt: number;
}

interface RawStoredLayer2dRecord {
  key: Vtuber2dLayerKey;
  name: string;
  data?: ArrayBuffer;
  mimeType?: string;
  blob?: Blob;
}

interface RawStoredPngSpriteRecord {
  key: PngTuberSlotKey;
  name: string;
  data?: ArrayBuffer;
  mimeType?: string;
  blob?: Blob;
}

function hydrateBlob(raw: { data?: ArrayBuffer; mimeType?: string; blob?: Blob }): Blob | null {
  if (raw.data instanceof ArrayBuffer) {
    return new Blob([raw.data], { type: raw.mimeType || 'application/octet-stream' });
  }
  if (raw.blob instanceof Blob) {
    return raw.blob;
  }
  return null;
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('vrmAvatars')) {
          db.createObjectStore('vrmAvatars', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('layers2d')) {
          db.createObjectStore('layers2d', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('pngSprites')) {
          db.createObjectStore('pngSprites', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putRecord<T>(storeName: string, record: T): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function getAllRecords<T>(storeName: string): Promise<T[]> {
  const db = await openAssetDb();
  if (!db) return [];
  return new Promise<T[]>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        db.close();
        resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

async function deleteRecord(storeName: string, key: string): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveVrmAsset(id: string, fileName: string, blob: Blob): Promise<void> {
  const data = await blob.arrayBuffer();
  return putRecord<RawStoredVrmRecord>('vrmAvatars', {
    id,
    fileName,
    data,
    mimeType: blob.type || 'model/gltf-binary',
    createdAt: Date.now(),
  });
}

export async function loadAllVrmAssets(): Promise<StoredVrmRecord[]> {
  const list = await getAllRecords<RawStoredVrmRecord>('vrmAvatars');
  const hydrated: StoredVrmRecord[] = [];
  for (const item of list) {
    const blob = hydrateBlob(item);
    if (blob) {
      hydrated.push({
        id: item.id,
        fileName: item.fileName,
        blob,
        createdAt: item.createdAt,
      });
    }
  }
  return hydrated.sort((a, b) => a.createdAt - b.createdAt);
}

export function deleteVrmAsset(id: string): Promise<void> {
  return deleteRecord('vrmAvatars', id);
}

const LEFTOVER_SAMPLE_2D_NAMES = new Set([
  'sample_back_hair.svg',
  'sample_body.svg',
  'sample_head.svg',
  'sample_eyes_open.svg',
  'sample_eyes_closed.svg',
  'sample_mouth_closed.svg',
  'sample_mouth_open.svg',
  'sample_front_hair.svg',
]);

const LEFTOVER_SAMPLE_PNG_NAMES = new Set([
  'sample_idle.svg',
  'sample_talking.svg',
  'sample_blink.svg',
  'sample_talking_blink.svg',
]);

export async function save2dLayerAsset(
  key: Vtuber2dLayerKey,
  name: string,
  blob: Blob,
): Promise<void> {
  const data = await blob.arrayBuffer();
  return putRecord<RawStoredLayer2dRecord>('layers2d', {
    key,
    name,
    data,
    mimeType: blob.type || 'image/png',
  });
}

export async function loadAll2dLayerAssets(): Promise<StoredLayer2dRecord[]> {
  const list = await getAllRecords<RawStoredLayer2dRecord>('layers2d');
  const kept: StoredLayer2dRecord[] = [];
  for (const item of list) {
    if (LEFTOVER_SAMPLE_2D_NAMES.has(item.name)) {
      void deleteRecord('layers2d', item.key);
    } else {
      const blob = hydrateBlob(item);
      if (blob) {
        kept.push({ key: item.key, name: item.name, blob });
      }
    }
  }
  return kept;
}

export function delete2dLayerAsset(key: Vtuber2dLayerKey): Promise<void> {
  return deleteRecord('layers2d', key);
}

export async function savePngSpriteAsset(
  key: PngTuberSlotKey,
  name: string,
  blob: Blob,
): Promise<void> {
  const data = await blob.arrayBuffer();
  return putRecord<RawStoredPngSpriteRecord>('pngSprites', {
    key,
    name,
    data,
    mimeType: blob.type || 'image/png',
  });
}

export async function loadAllPngSpriteAssets(): Promise<StoredPngSpriteRecord[]> {
  const list = await getAllRecords<RawStoredPngSpriteRecord>('pngSprites');
  const kept: StoredPngSpriteRecord[] = [];
  for (const item of list) {
    if (LEFTOVER_SAMPLE_PNG_NAMES.has(item.name)) {
      void deleteRecord('pngSprites', item.key);
    } else {
      const blob = hydrateBlob(item);
      if (blob) {
        kept.push({ key: item.key, name: item.name, blob });
      }
    }
  }
  return kept;
}

export function deletePngSpriteAsset(key: PngTuberSlotKey): Promise<void> {
  return deleteRecord('pngSprites', key);
}
