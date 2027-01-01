// Only keep writes the device refused. Successful writes stay visible across tabs.
const unsaved = new Map<string, { value: string; previous: string | null | undefined }>();
const lastRead = new Map<string, string | null>();
const conflicts = new Set<string>();

export function readProgress(key: string) {
  const pending = unsaved.get(key);
  if (pending) return pending.value;
  try {
    const value = localStorage.getItem(key);
    lastRead.set(key, value);
    return value;
  } catch {
    // The caller is starting from an empty record if we have never read this key.
    // A later write must not replace a record we couldn't see at startup.
    if (!lastRead.has(key)) lastRead.set(key, null);
    return lastRead.get(key) ?? null;
  }
}

export const saveWarning = "Some progress is only on this page. Keep it open.";
export function hasUnsavedProgress() { return unsaved.size > 0; }
export function hasSaveConflict() { return conflicts.size > 0; }

export function writeProgress(key: string, value: string) {
  const pending = unsaved.get(key);
  let previous = pending ? pending.previous : lastRead.get(key);
  conflicts.delete(key);
  try {
    const saved = localStorage.getItem(key);
    if (!pending && !lastRead.has(key)) previous = saved;
    // A second tab may have saved a newer result while this page was out of space.
    if (saved !== value && saved !== (previous ?? null)) {
      unsaved.set(key, { value, previous });
      conflicts.add(key);
    } else {
      if (saved !== value) localStorage.setItem(key, value);
      lastRead.set(key, value);
      unsaved.delete(key);
    }
  } catch {
    unsaved.set(key, { value, previous });
  }
  if (typeof document !== "undefined") {
    document.querySelectorAll<HTMLElement>("[data-save-warning]").forEach(node => {
      node.textContent = hasUnsavedProgress() ? saveWarning : "";
      node.hidden = !hasUnsavedProgress();
    });
  }
  return !unsaved.has(key);
}

export function retryProgress() {
  for (const [key, { value }] of unsaved) writeProgress(key, value);
  return !hasUnsavedProgress();
}
