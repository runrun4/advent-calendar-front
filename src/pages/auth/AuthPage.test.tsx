import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, resetAuthMock } from '../../test/supabaseMock'
import { AuthPage } from './AuthPage'

vi.mock('../../services/supabase', async () => {
  return (await import('../../test/supabaseMock')).supabaseModule
})
vi.mock('../../services/userApi', () => ({
  getMe: vi.fn().mockRejectedValue(new Error('no backend in test')),
  mergeMeIntoUser: vi.fn(),
}))

async function login() {
  const user = userEvent.setup()
  render(<AuthPage />)
  await user.type(screen.getByLabelText('メールアドレス'), 'new@example.com')
  await user.type(screen.getByLabelText('パスワード'), 'password1')
  await user.click(screen.getByRole('button', { name: 'ログイン →' }))
  return user
}

const NOT_CONFIRMED = {
  data: { user: null, session: null },
  error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 },
}

describe('AuthPage: メール未確認のログイン', () => {
  beforeEach(() => resetAuthMock())
  afterEach(() => vi.useRealTimers())

  it('メール未確認エラーのとき、確認メールの再送導線を出す', async () => {
    authMock.signInWithPassword.mockResolvedValue(NOT_CONFIRMED)
    authMock.resend.mockResolvedValue({ data: {}, error: null })
    const user = await login()

    expect(await screen.findByRole('alert')).toHaveTextContent('メールアドレスの確認が済んでいません')
    await user.click(screen.getByRole('button', { name: '確認メールを再送' }))

    expect(authMock.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'new@example.com',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('確認メールを再送しました')
    expect(screen.getByRole('button', { name: /再送まで 60 秒/ })).toBeDisabled()
  })

  it('再送後は 60 秒のクールダウンが明ける', async () => {
    authMock.signInWithPassword.mockResolvedValue(NOT_CONFIRMED)
    authMock.resend.mockResolvedValue({ data: {}, error: null })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = await login()
    await user.click(await screen.findByRole('button', { name: '確認メールを再送' }))
    await screen.findByRole('button', { name: /再送まで 60 秒/ })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(screen.getByRole('button', { name: '確認メールを再送' })).toBeEnabled()
  })

  it('再送が頻度制限(429)でも成功と同じ文言を表示する', async () => {
    authMock.signInWithPassword.mockResolvedValue(NOT_CONFIRMED)
    authMock.resend.mockResolvedValue({
      data: null,
      error: { message: 'email rate limit exceeded', code: 'over_email_send_rate_limit', status: 429 },
    })
    const user = await login()
    await user.click(await screen.findByRole('button', { name: '確認メールを再送' }))

    expect(await screen.findByRole('status')).toHaveTextContent('確認メールを再送しました')
    expect(screen.queryByText(/上限/)).not.toBeInTheDocument()
  })

  it('パスワード誤りなど他のエラーでは再送導線を出さない', async () => {
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
    })
    await login()

    expect(await screen.findByRole('alert')).toHaveTextContent('正しくありません')
    expect(screen.queryByRole('button', { name: '確認メールを再送' })).not.toBeInTheDocument()
  })
})
