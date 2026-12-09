import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createRefreshLimiter,
  useSignedUrlRefresh,
} from './useSignedUrlRefresh'

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('createRefreshLimiter', () => {
  it('窓の中では maxCount 回までで、窓を過ぎると再び許す', () => {
    let now = 0
    const limiter = createRefreshLimiter(2, 1000, () => now)

    expect(limiter.tryAcquire()).toBe(true)
    expect(limiter.tryAcquire()).toBe(true)
    expect(limiter.tryAcquire()).toBe(false)
    now = 1000
    expect(limiter.tryAcquire()).toBe(true)
  })
})

describe('useSignedUrlRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
  })
  afterEach(() => {
    vi.useRealTimers()
    setVisibility('visible')
  })

  it('連続した要求は 1 回の再取得にまとまる', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useSignedUrlRefresh(refresh))

    act(() => {
      result.current()
      result.current()
      result.current()
    })
    await act(() => vi.advanceTimersByTimeAsync(1000))

    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('壊れた画像が続いても windowMs あたり maxCount 回で止まる', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() =>
      useSignedUrlRefresh(refresh, { maxCount: 3, windowMs: 60_000 }),
    )

    for (let index = 0; index < 10; index += 1) {
      act(() => result.current())
      await act(() => vi.advanceTimersByTimeAsync(1000))
    }

    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it('再取得が失敗しても例外を外へ出さない', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refresh = vi.fn().mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() => useSignedUrlRefresh(refresh))

    act(() => result.current())
    await act(() => vi.advanceTimersByTimeAsync(1000))

    expect(refresh).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('長く隠れたあと前面に戻ると再取得し、すぐ戻ったときはしない', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined)
    renderHook(() => useSignedUrlRefresh(refresh, { minHiddenMs: 30_000 }))

    setVisibility('hidden')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    setVisibility('visible')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(refresh).not.toHaveBeenCalled()

    setVisibility('hidden')
    await act(() => vi.advanceTimersByTimeAsync(31_000))
    setVisibility('visible')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
