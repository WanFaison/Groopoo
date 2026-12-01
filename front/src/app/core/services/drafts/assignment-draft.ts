/** Draft selections are separate from the assignments already saved by the API. */
export function readAssignmentDraft<T>(kind: 'salleForm' | 'coachForm', liste: number): T[] | null {
  const key = `${kind}:${liste}`;
  let stored = localStorage.getItem(key);
  // Adopt the existing draft once when upgrading, then isolate drafts by list.
  if (stored === null) {
    const legacy = localStorage.getItem(kind);
    if (legacy !== null) {
      localStorage.setItem(key, legacy);
      localStorage.removeItem(kind);
      stored = legacy;
    }
  }
  if (stored === null) return null;
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

export function writeAssignmentDraft(kind: 'salleForm' | 'coachForm', liste: number, value: unknown[]): void {
  localStorage.setItem(`${kind}:${liste}`, JSON.stringify(value));
}

export function clearAssignmentDraft(liste: number): void {
  localStorage.removeItem(`salleForm:${liste}`);
  localStorage.removeItem(`coachForm:${liste}`);
  localStorage.removeItem(`coachForm:base:${liste}`);
}
