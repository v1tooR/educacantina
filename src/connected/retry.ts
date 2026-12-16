export function readRetryKey(storageKey: string, request: unknown): string {
  const fingerprint = JSON.stringify(request)
  const stored = sessionStorage.getItem(storageKey)
  if (stored) {
    const previous = JSON.parse(stored) as { fingerprint?: string; key?: string }
    if (previous.fingerprint === fingerprint && typeof previous.key === 'string')
      return previous.key
  }
  const key = crypto.randomUUID()
  sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint, key }))
  return key
}
