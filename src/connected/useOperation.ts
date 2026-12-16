import { useCallback, useEffect, useRef, useState } from 'react'
import { loadOperation, type CantinaClient, type OperationData, type Profile } from './repository'

export function useOperation(client: CantinaClient, profile: Profile) {
  const [data, setData] = useState<OperationData>()
  const [error, setError] = useState(false)
  const request = useRef<AbortController | null>(null)
  const reload = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const data = await loadOperation(client, profile.role, controller.signal)
      if (controller.signal.aborted) return
      setData(data)
      setError(false)
    } catch {
      if (!controller.signal.aborted) setError(true)
    }
  }, [client, profile.role])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void reload()
    })
    const channel = client
      .channel(`cantina-orders-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => void reload(),
      )
    if (profile.role !== 'kitchen') {
      channel.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wallets' },
        () => void reload(),
      )
    }
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') void reload()
    })

    function refreshVisible() {
      if (document.visibilityState === 'visible') void reload()
    }
    const timer = window.setInterval(refreshVisible, 15000)
    document.addEventListener('visibilitychange', refreshVisible)
    window.addEventListener('focus', refreshVisible)
    return () => {
      active = false
      request.current?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshVisible)
      window.removeEventListener('focus', refreshVisible)
      void client.removeChannel(channel)
    }
  }, [client, profile.role, reload])

  return { data, error, reload }
}
