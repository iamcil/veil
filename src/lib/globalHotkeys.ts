import { isTauriRuntime } from './tauri';
import { addLog } from './logger';

export type GlobalHotkeyActionId =
  | 'moodHappy'
  | 'moodAngry'
  | 'moodSad'
  | 'moodSurprised'
  | 'moodRelaxed'
  | 'clearMoods'
  | 'resetCamera'
  | 'toggleCameraBlock'
  | 'toggleMicLipSync'
  | 'toggleObsOutput';

export interface GlobalHotkeyDefinition {
  id: GlobalHotkeyActionId;
  label: string;
  defaultAccelerator: string;
}

export const GLOBAL_HOTKEY_ACTIONS: GlobalHotkeyDefinition[] = [
  { id: 'moodHappy', label: 'Mood: Happy', defaultAccelerator: 'CommandOrControl+Shift+1' },
  { id: 'moodAngry', label: 'Mood: Angry', defaultAccelerator: 'CommandOrControl+Shift+2' },
  { id: 'moodSad', label: 'Mood: Sad', defaultAccelerator: 'CommandOrControl+Shift+3' },
  { id: 'moodSurprised', label: 'Mood: Surprised', defaultAccelerator: 'CommandOrControl+Shift+4' },
  { id: 'moodRelaxed', label: 'Mood: Relaxed', defaultAccelerator: 'CommandOrControl+Shift+5' },
  { id: 'clearMoods', label: 'Clear All Moods', defaultAccelerator: 'CommandOrControl+Shift+0' },
  { id: 'resetCamera', label: 'Recenter Framing (Bust)', defaultAccelerator: 'CommandOrControl+Shift+R' },
  {
    id: 'toggleCameraBlock',
    label: 'Toggle Camera Privacy Block',
    defaultAccelerator: 'CommandOrControl+Shift+C',
  },
  { id: 'toggleMicLipSync', label: 'Toggle Mic Lip-Sync', defaultAccelerator: 'CommandOrControl+Shift+M' },
  { id: 'toggleObsOutput', label: 'Toggle OBS Output Window', defaultAccelerator: 'CommandOrControl+Shift+O' },
];

export interface GlobalHotkeysConfig {
  enabled: boolean;
  bindings: Record<GlobalHotkeyActionId, string>;
}

export interface GlobalHotkeyStatus {
  registered: boolean;
  error?: string;
}

const STORAGE_KEY = 'veil_global_hotkeys_v1';

export function createDefaultGlobalHotkeysConfig(): GlobalHotkeysConfig {
  const bindings = {} as Record<GlobalHotkeyActionId, string>;
  for (const def of GLOBAL_HOTKEY_ACTIONS) {
    bindings[def.id] = def.defaultAccelerator;
  }
  return {
    enabled: true,
    bindings,
  };
}

export function loadGlobalHotkeysConfig(): GlobalHotkeysConfig {
  const defaults = createDefaultGlobalHotkeysConfig();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GlobalHotkeysConfig>;
    const bindings = { ...defaults.bindings };
    if (parsed.bindings && typeof parsed.bindings === 'object') {
      for (const def of GLOBAL_HOTKEY_ACTIONS) {
        const val = parsed.bindings[def.id];
        if (typeof val === 'string') {
          bindings[def.id] = val;
        }
      }
    }
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : defaults.enabled,
      bindings,
    };
  } catch {
    return defaults;
  }
}

export function saveGlobalHotkeysConfig(config: GlobalHotkeysConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

const PUNCTUATION_CODE_MAP: Record<string, string> = {
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

const SPECIAL_CODE_MAP: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
};

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

export function keyboardEventToAccelerator(
  e: KeyboardEvent,
): { accelerator: string } | { error: string } | null {
  if (MODIFIER_KEYS.has(e.key)) {
    return null;
  }

  let mainKey: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) {
    mainKey = e.code.slice(3);
  } else if (/^Digit[0-9]$/.test(e.code)) {
    mainKey = e.code.slice(5);
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) {
    mainKey = e.code;
  } else if (SPECIAL_CODE_MAP[e.code]) {
    mainKey = SPECIAL_CODE_MAP[e.code];
  } else if (PUNCTUATION_CODE_MAP[e.code]) {
    mainKey = PUNCTUATION_CODE_MAP[e.code];
  } else if (/^Numpad[0-9]$/.test(e.code)) {
    mainKey = `num${e.code.slice(6)}`;
  }

  if (!mainKey) {
    return { error: 'Unsupported key for global hotkey.' };
  }

  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(mainKey);
  const modifiers: string[] = [];
  if (e.ctrlKey || e.metaKey) modifiers.push('CommandOrControl');
  if (e.altKey) modifiers.push('Alt');
  if (e.shiftKey) modifiers.push('Shift');

  if (modifiers.length === 0 && !isFunctionKey) {
    return { error: 'Include Ctrl/Cmd, Alt, or Shift (or use F1–F24).' };
  }

  return { accelerator: [...modifiers, mainKey].join('+') };
}

export function formatAcceleratorTokens(accelerator: string): string[] {
  if (!accelerator) return [];
  const isMac =
    typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

  return accelerator.split('+').map((part) => {
    if (part === 'CommandOrControl' || part === 'CmdOrCtrl') {
      return isMac ? 'Cmd' : 'Ctrl';
    }
    if (part === 'Alt' && isMac) return 'Opt';
    return part;
  });
}

export async function unregisterAllGlobalHotkeys(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { unregisterAll } = await import('@tauri-apps/plugin-global-shortcut');
    await unregisterAll();
  } catch {
    // Ignore cleanup errors during teardown
  }
}

export async function syncGlobalHotkeys(
  config: GlobalHotkeysConfig,
  onTrigger: (actionId: GlobalHotkeyActionId) => void,
): Promise<Partial<Record<GlobalHotkeyActionId, GlobalHotkeyStatus>>> {
  const statuses: Partial<Record<GlobalHotkeyActionId, GlobalHotkeyStatus>> = {};
  if (!isTauriRuntime()) return statuses;

  const { register, unregisterAll } = await import('@tauri-apps/plugin-global-shortcut');

  try {
    await unregisterAll();
  } catch {
    // Continue registering even if unregisterAll finds none
  }

  if (!config.enabled) {
    return statuses;
  }

  const seen = new Set<string>();
  let failedCount = 0;

  for (const def of GLOBAL_HOTKEY_ACTIONS) {
    const accelerator = config.bindings[def.id]?.trim();
    if (!accelerator) continue;

    const normalized = accelerator.toLowerCase();
    if (seen.has(normalized)) {
      statuses[def.id] = {
        registered: false,
        error: 'Duplicate shortcut assigned to another action.',
      };
      failedCount += 1;
      continue;
    }
    seen.add(normalized);

    try {
      await register(accelerator, (event) => {
        if (event.state === 'Pressed') {
          onTrigger(def.id);
        }
      });
      statuses[def.id] = { registered: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      statuses[def.id] = {
        registered: false,
        error: msg || 'Shortcut unavailable or taken by another app.',
      };
      failedCount += 1;
    }
  }

  if (failedCount > 0) {
    addLog('warn', 'System', `${failedCount} global hotkey(s) could not be registered.`);
  }

  return statuses;
}
