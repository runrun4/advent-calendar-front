import { useCallback, useEffect, useState } from 'react'

/** 秒数のクールダウン。start(n) で n 秒から 0 まで 1 秒ごとに減る。 */
export function useCooldown() {
  const [remaining, setRemaining] = useState(0)
  const active = remaining > 0

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(
      () => setRemaining((c) => Math.max(0, c - 1)),
      1000,
    )
    return () => window.clearInterval(timer)
  }, [active])

  const start = useCallback((seconds: number) => setRemaining(seconds), [])
  return { remaining, start }
}
