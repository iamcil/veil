import { invoke, isTauri } from '@tauri-apps/api/core';

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export type LogCategory = 'System' | 'VRM' | 'Camera' | 'Tracker' | 'Bridge';

export interface LogEntry {
  id: number;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  detail?: string;
}

type LogListener = (entries: LogEntry[]) => void;

const MAX_LOGS = 250;
let nextId = 1;
let entries: LogEntry[] = [];
const listeners = new Set<LogListener>();

function formatTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function notify() {
  const snapshot = entries.slice();
  listeners.forEach((cb) => cb(snapshot));
}

function forwardLogToCli(
  level: LogLevel,
  category: LogCategory,
  message: string,
  detail?: string,
): void {
  try {
    if (!isTauri()) return;
    void invoke('log_cli', { level, category, message, detail: detail ?? null }).catch(() => {});
  } catch {
    // Ignore outside Tauri runtime
  }
}

export function addLog(
  level: LogLevel,
  category: LogCategory,
  message: string,
  detail?: string,
): void {
  const entry: LogEntry = {
    id: nextId++,
    timestamp: formatTime(new Date()),
    level,
    category,
    message,
    detail,
  };
  entries = [...entries.slice(-(MAX_LOGS - 1)), entry];
  notify();
  forwardLogToCli(level, category, message, detail);
}

export function getLogs(): LogEntry[] {
  return entries.slice();
}

export function clearLogs(): void {
  entries = [];
  notify();
}

export function subscribeLogs(listener: LogListener): () => void {
  listeners.add(listener);
  listener(entries.slice());
  return () => {
    listeners.delete(listener);
  };
}

export function formatLogsForClipboard(context?: {
  avatarName?: string;
  trackingMode?: string;
  userAgent?: string;
}): string {
  const header = [
    '=== Veil Diagnostic Logs ===',
    `Time: ${new Date().toISOString()}`,
    `Avatar: ${context?.avatarName ?? 'None'}`,
    `Tracking Mode: ${context?.trackingMode ?? 'idle'}`,
    `User Agent: ${context?.userAgent ?? navigator.userAgent}`,
    '============================',
  ].join('\n');

  const lines = entries.map(
    (e) =>
      `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.category}] ${e.message}${
        e.detail ? `\n    ${e.detail}` : ''
      }`,
  );

  return `${header}\n${lines.join('\n')}`;
}
