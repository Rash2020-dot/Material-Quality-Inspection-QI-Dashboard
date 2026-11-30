import type { BaselineItem, BaselineSession } from '../types/qi';

const STORAGE_KEY = 'material_qi_baseline_sessions_v1';

export function loadBaselineSessions(): BaselineSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as BaselineSession[];
  } catch {
    return [];
  }
}

export function persistBaselineSessions(sessions: BaselineSession[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

export function createBaselineSession(params: {
  sessionName: string;
  selectedWeeks: string[];
  items: BaselineItem[];
}): BaselineSession {
  const now = new Date();
  const session: BaselineSession = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sessionName: params.sessionName.trim(),
    createdAt: now.toISOString().slice(0, 10),
    selectedWeeks: [...params.selectedWeeks],
    totalMaterials: params.items.length,
    items: params.items,
  };

  const existing = loadBaselineSessions();
  const updated = [session, ...existing];
  persistBaselineSessions(updated);
  return session;
}

export function deleteBaselineSession(sessionId: string): BaselineSession[] {
  const updated = loadBaselineSessions().filter((s) => s.id !== sessionId);
  persistBaselineSessions(updated);
  return updated;
}

export function exportSessionsBackupJson(sessions: BaselineSession[]): void {
  const payload = {
    schema: 'material-qi-management-suite-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `QI_Baseline_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importSessionsBackupJson(file: File): Promise<BaselineSession[]> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const incoming: BaselineSession[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.sessions)
      ? parsed.sessions
      : [];

  if (!incoming.length) {
    throw new Error('Backup file does not contain any valid baseline sessions.');
  }

  const valid = incoming.filter(
    (s) =>
      typeof s?.id === 'string' &&
      typeof s?.sessionName === 'string' &&
      Array.isArray(s?.items)
  );

  if (!valid.length) {
    throw new Error('Backup file format is invalid.');
  }

  const existing = loadBaselineSessions();
  const existingIds = new Set(existing.map((s) => s.id));
  const merged = [...valid.filter((s) => !existingIds.has(s.id)), ...existing];
  persistBaselineSessions(merged);
  return merged;
}
