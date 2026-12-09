import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BoardCanvas } from './BoardCanvas'
import type { BoardItem } from '../../services/boardApi'

const photo: BoardItem = {
  id: 'p1',
  eventId: 'e1',
  createdBy: { id: 'u1', displayName: 'a', avatarUrl: null },
  zIndex: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  kind: 'PHOTO',
  payload: {
    imagePath: 'p.jpg',
    imageUrl: 'https://signed/p.jpg?token=1',
    x: 0.5,
    y: 0.5,
    scale: 0.3,
    rotation: 0,
  },
}

describe('BoardCanvas', () => {
  it('写真の読み込みに失敗したら onImageError が呼ばれる', () => {
    const onImageError = vi.fn()
    const { container } = render(
      <BoardCanvas
        orientation="PORTRAIT"
        items={[photo]}
        onImageError={onImageError}
      />,
    )

    fireEvent.error(container.querySelector('image')!)

    expect(onImageError).toHaveBeenCalledTimes(1)
  })
})
