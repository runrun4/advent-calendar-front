import { useCallback, useEffect, useRef } from 'react'

/**
 * 署名URLは期限(既定 1 時間)で切れる。画像の読み込みエラーや画面の復帰で
 * 一覧を取り直すときの、回数と間隔の制限をまとめたもの。
 */
export type SignedUrlRefreshOptions = {
  /** 連続した要求を 1 回にまとめる待ち時間(ms)。 */
  debounceMs?: number
  /** windowMs のあいだに実行してよい最大回数。壊れた画像での無限ループ防止。 */
  maxCount?: number
  windowMs?: number
  /** 画面が隠れていた時間がこれ未満なら、前面に戻っても取り直さない(ms)。 */
  minHiddenMs?: number
}

export const SIGNED_URL_REFRESH_DEFAULTS = {
  debounceMs: 500,
  maxCount: 3,
  windowMs: 60_000,
  minHiddenMs: 30_000,
} as const

/** windowMs の窓の中で maxCount 回までしか true を返さない。 */
export function createRefreshLimiter(
  maxCount: number,
  windowMs: number,
  now: () => number = Date.now,
) {
  let stamps: number[] = []
  return {
    tryAcquire(): boolean {
      const current = now()
      stamps = stamps.filter((stamp) => current - stamp < windowMs)
      if (stamps.length >= maxCount) return false
      stamps.push(current)
      return true
    },
  }
}

/**
 * 署名URLの期限切れ対策の再取得。返す関数を img の onError などから呼ぶ。
 * - 連続した呼び出しは debounceMs で 1 回にまとめる。
 * - windowMs あたり maxCount 回を超える再取得は捨てる。
 * - 画面が minHiddenMs 以上隠れたあと前面へ戻ったときも再取得する。
 * API が公開URLを返す旧挙動でも、取り直すだけなので害はない。
 */
export function useSignedUrlRefresh(
  refresh: () => Promise<unknown> | void,
  options: SignedUrlRefreshOptions = {},
): () => void {
  const { debounceMs, maxCount, windowMs, minHiddenMs } = {
    ...SIGNED_URL_REFRESH_DEFAULTS,
    ...options,
  }

  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  const limiterRef = useRef(createRefreshLimiter(maxCount, windowMs))
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const run = useCallback(() => {
    if (!limiterRef.current.tryAcquire()) return
    Promise.resolve()
      .then(() => refreshRef.current())
      .catch((error) => {
        console.error('signed url refresh failed', error)
      })
  }, [])

  const request = useCallback(() => {
    if (timerRef.current !== null) return
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      run()
    }, debounceMs)
  }, [debounceMs, run])

  useEffect(() => {
    let hiddenAt: number | null = null

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      const wasHiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt
      hiddenAt = null
      if (wasHiddenFor >= minHiddenMs) request()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [minHiddenMs, request])

  return request
}
