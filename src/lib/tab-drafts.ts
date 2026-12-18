// New drafts survive refresh in this tab only. Keep a legacy draft recoverable
// until the user saves or explicitly discards it.
export function readDraft(key: string) {
  const draft = sessionStorage.getItem(key);
  if (draft !== null) return draft;
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeDraft(key: string, value: string) {
  sessionStorage.setItem(key, value);
}

export function discardDraft(key: string) {
  try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
  try { localStorage.removeItem(key); } catch { /* No accessible legacy copy. */ }
}

export function clearTabDrafts(userId: string) {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(`nsb:draft:${userId}:`) || key === `nsb:quick-note:${userId}` || key === `nsb:postcard-draft:${userId}`)
        sessionStorage.removeItem(key);
    }
  } catch { /* Logging out must work with storage disabled. */ }
}
