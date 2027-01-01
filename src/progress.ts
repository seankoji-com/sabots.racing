// Only keep writes the device refused. Successful writes stay visible across tabs.
const unsaved = new Map<string, { value: string; previous: string | null | undefined }>();

export function readProgress(key: string) {
  try { return unsaved.get(key)?.value ?? localStorage.getItem(key); }
  catch { return null; }
}

export const saveWarning = "Some progress is only on this page. Keep it open.";
export function hasUnsavedProgress() { return unsaved.size > 0; }

export function writeProgress(key: string, value: string) {
  const pending = unsaved.get(key);
  let previous = pending?.previous;
  try {
    const saved = localStorage.getItem(key);
    if (!pending) previous = saved;
    // A second tab may have saved a newer result while this page was out of space.
    if (saved !== value && saved !== (previous ?? null)) {
      unsaved.set(key, { value, previous });
      return false;
    }
    if (saved !== value) localStorage.setItem(key, value);
    unsaved.delete(key);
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
