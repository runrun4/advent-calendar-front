import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (payload: { new?: unknown; old?: unknown }) => void
const handlers = new Map<string, Handler>()

const fakeChannel = {
  topic: 'realtime:board:event-1',
  on(_type: string, filter: { event: string }, handler: Handler) {
    handlers.set(filter.event, handler)
    return fakeChannel
  },
  subscribe(cb: (status: string) => void) {
    cb('SUBSCRIBED')
    return fakeChannel
  },
}

vi.mock('../services/supabase', () => ({
  supabase: {
    channel: () => fakeChannel,
    getChannels: () => [],
    removeChannel: vi.fn().mockResolvedValue('ok'),
  },
}))
vi.mock('../services/authService', () => ({
  getSession: vi.fn().mockResolvedValue(null),
}))
vi.mock('../services/eventApi', () => ({
  listEventMembers: vi.fn().mockResolvedValue({ members: [] }),
}))
vi.mock('../services/boardApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/boardApi')>()),
  getBoard: vi.fn(),
}))

import { getBoard, type BoardItem } from '../services/boardApi'
import { PHOTO_RELOAD_DEBOUNCE_MS, useBoard } from './useBoard'

const user = { id: 'u1', displayName: 'a', avatarUrl: null }

function photoItem(id: string, imageUrl?: string): BoardItem {
  return {
    id,
    eventId: 'event-1',
    createdBy: user,
    zIndex: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    kind: 'PHOTO',
    payload: {
      imagePath: 'p.jpg',
      ...(imageUrl ? { imageUrl } : {}),
      x: 0.5,
      y: 0.5,
      scale: 0.3,
      rotation: 0,
    },
  }
}

function photoRow(id: string, withUrl: boolean) {
  return {
    id,
    event_id: 'event-1',
    created_by: 'u1',
    client_item_id: `c-${id}`,
    kind: 'PHOTO',
    payload: {
      imagePath: 'p.jpg',
      ...(withUrl ? { imageUrl: 'https://public/p.jpg' } : {}),
      x: 0.5,
      y: 0.5,
      scale: 0.3,
      rotation: 0,
    },
    z_index: 1,
    created_at: '2026-12-01 00:00:00+00',
  }
}

const mockedGetBoard = vi.mocked(getBoard)

async function setup() {
  const hook = renderHook(() => useBoard('event-1'))
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false))
  // 購読直後の補完取得が済むまで待つ。
  await waitFor(() => expect(handlers.has('INSERT')).toBe(true))
  await act(() => vi.advanceTimersByTimeAsync(10))
  mockedGetBoard.mockClear()
  return hook
}

describe('useBoard の PHOTO 取り直し', () => {
  beforeEach(() => {
    handlers.clear()
    mockedGetBoard.mockReset()
    mockedGetBoard.mockResolvedValue({ items: [] } as never)
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('PHOTO の INSERT で API からボードを取り直し、署名URLに差し替える', async () => {
    const { result } = await setup()
    mockedGetBoard.mockResolvedValue({
      items: [photoItem('p1', 'https://signed/p.jpg?token=1')],
    } as never)

    act(() => handlers.get('INSERT')!({ new: photoRow('p1', false) }))
    await act(() => vi.advanceTimersByTimeAsync(PHOTO_RELOAD_DEBOUNCE_MS + 10))

    expect(mockedGetBoard).toHaveBeenCalledTimes(1)
    const photo = result.current.items.find((item) => item.id === 'p1')
    expect(photo?.kind === 'PHOTO' && photo.payload.imageUrl).toBe(
      'https://signed/p.jpg?token=1',
    )
  })

  it('imageUrl の無い PHOTO 行でも壊れず、URL 無しで一旦描ける', async () => {
    const { result } = await setup()

    act(() => handlers.get('INSERT')!({ new: photoRow('p2', false) }))

    const photo = result.current.items.find((item) => item.id === 'p2')
    expect(photo?.kind).toBe('PHOTO')
    expect(photo?.kind === 'PHOTO' && photo.payload.imageUrl).toBeUndefined()
  })

  it('PHOTO イベントが続いても取り直しは 1 回にまとまる(UPDATE を含む)', async () => {
    await setup()

    act(() => {
      handlers.get('INSERT')!({ new: photoRow('p1', true) })
      handlers.get('INSERT')!({ new: photoRow('p3', true) })
      handlers.get('UPDATE')!({ new: photoRow('p4', false) })
    })
    await act(() => vi.advanceTimersByTimeAsync(PHOTO_RELOAD_DEBOUNCE_MS + 10))

    expect(mockedGetBoard).toHaveBeenCalledTimes(1)
  })

  it('PHOTO 以外の UPDATE では取り直さない', async () => {
    await setup()

    act(() =>
      handlers.get('UPDATE')!({
        new: { ...photoRow('s1', false), kind: 'STICKER' },
      }),
    )
    await act(() => vi.advanceTimersByTimeAsync(PHOTO_RELOAD_DEBOUNCE_MS + 10))

    expect(mockedGetBoard).not.toHaveBeenCalled()
  })

  it('DELETE は取り直さずに即時に消える', async () => {
    mockedGetBoard.mockResolvedValue({
      items: [photoItem('p1', 'https://signed/p.jpg')],
    } as never)
    const { result } = await setup()
    await act(() => result.current.refreshBoard())
    await act(() => vi.advanceTimersByTimeAsync(1000))
    await waitFor(() => expect(result.current.items).toHaveLength(1))
    mockedGetBoard.mockClear()

    act(() => handlers.get('DELETE')!({ old: { id: 'p1' } }))

    expect(result.current.items).toHaveLength(0)
    await act(() => vi.advanceTimersByTimeAsync(PHOTO_RELOAD_DEBOUNCE_MS + 10))
    expect(mockedGetBoard).not.toHaveBeenCalled()
  })

  it('refreshBoard(画像エラー)は回数制限つきで取り直す', async () => {
    const { result } = await setup()

    for (let index = 0; index < 8; index += 1) {
      act(() => result.current.refreshBoard())
      await act(() => vi.advanceTimersByTimeAsync(1000))
    }

    expect(mockedGetBoard).toHaveBeenCalledTimes(3)
  })
})
