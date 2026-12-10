import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, type DialogFilter } from '@tauri-apps/plugin-dialog';

export function isTauriRuntime(): boolean {
  try {
    return isTauri();
  } catch {
    return false;
  }
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const win = getCurrentWindow();
  await win.toggleMaximize();
  return win.isMaximized();
}

export async function isWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return getCurrentWindow().isMaximized();
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function startWindowDragging(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startDragging();
}

export async function subscribeWindowMaximizeState(
  onChange: (maximized: boolean) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const win = getCurrentWindow();
  onChange(await win.isMaximized());
  const unlisten = await win.onResized(async () => {
    try {
      onChange(await win.isMaximized());
    } catch {
      // Ignore resize query errors during teardown
    }
  });
  return unlisten;
}

function inferMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.vrm') || lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

export function extractFileName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || 'file';
}

export async function readFileFromPath(filePath: string): Promise<File> {
  const bytes = await invoke<ArrayBuffer>('read_local_file', { path: filePath });
  const fileName = extractFileName(filePath);
  return new File([bytes], fileName, { type: inferMimeType(fileName) });
}

export async function pickFilesNative(options: {
  title: string;
  multiple?: boolean;
  filters: DialogFilter[];
}): Promise<File[] | null> {
  if (!isTauriRuntime()) return null;

  const selected = await open({
    title: options.title,
    multiple: Boolean(options.multiple),
    filters: options.filters,
  });

  if (selected === null) {
    return [];
  }

  const paths = Array.isArray(selected) ? selected : [selected];
  const files: File[] = [];
  for (const p of paths) {
    if (typeof p === 'string' && p.length > 0) {
      files.push(await readFileFromPath(p));
    }
  }
  return files;
}

export async function subscribeDragDrop(handlers: {
  onDragChange: (dragging: boolean) => void;
  onDropPaths: (paths: string[]) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const win = getCurrentWindow();
  return win.onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === 'enter' || payload.type === 'over') {
      handlers.onDragChange(true);
    } else if (payload.type === 'leave') {
      handlers.onDragChange(false);
    } else if (payload.type === 'drop') {
      handlers.onDragChange(false);
      handlers.onDropPaths(payload.paths);
    }
  });
}

export async function openObsOutputWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke('open_obs_window');
  return true;
}

export async function closeObsOutputWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('close_obs_window');
}

export async function isObsOutputWindowOpen(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await invoke<boolean>('is_obs_window_open');
  } catch {
    return false;
  }
}
