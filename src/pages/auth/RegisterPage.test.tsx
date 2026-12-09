import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, resetAuthMock } from '../../test/supabaseMock'
import { RegisterPage } from './RegisterPage'

vi.mock('../../services/supabase', async () => {
  return (await import('../../test/supabaseMock')).supabaseModule
})

async function register(onRegistered = vi.fn()) {
  const user = userEvent.setup()
  render(<RegisterPage onRegistered={onRegistered} />)
  await user.type(screen.getByLabelText('メールアドレス'), 'new@example.com')
  await user.type(screen.getByLabelText('パスワード'), 'password1')
  await user.click(screen.getByRole('button', { name: '新規作成 →' }))
  return { user, onRegistered }
}

const CONFIRMATION_REQUIRED = {
  data: { user: { id: 'u1' }, session: null },
  error: null,
}

describe('RegisterPage', () => {
  beforeEach(() => resetAuthMock())
  afterEach(() => vi.useRealTimers())

  it('確認メールが有効(session=null)なら確認画面と再送ボタンを出す', async () => {
    authMock.signUp.mockResolvedValue({
      data: { user: { id: 'u1' }, session: null },
      error: null,
    })
    authMock.resend.mockResolvedValue({ data: {}, error: null })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, onRegistered } = await register()

    expect(
      await screen.findByRole('heading', { name: /確認メールを\s*送りました/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(/メール内のリンクを開いてください/)).toBeInTheDocument()
    expect(screen.queryByText(/Supabase/)).not.toBeInTheDocument()
    expect(onRegistered).not.toHaveBeenCalled()

    // 登録直後は再送できない(必ず頻度制限になるため)
    expect(screen.getByRole('button', { name: /再送まで 60 秒/ })).toBeDisabled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    await user.click(screen.getByRole('button', { name: '確認メールを再送' }))
    expect(authMock.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'new@example.com',
    })
    expect(await screen.findByText(/確認メールを再送しました/)).toBeInTheDocument()
    // 再送後もクールダウンに入る
    expect(screen.getByRole('button', { name: /再送まで 60 秒/ })).toBeDisabled()
  })

  it('クールダウンは秒数が減り、0 になると再送できる', async () => {
    authMock.signUp.mockResolvedValue(CONFIRMATION_REQUIRED)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await register()
    await screen.findByRole('button', { name: /再送まで 60 秒/ })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(screen.getByRole('button', { name: /再送まで 50 秒/ })).toBeDisabled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50_000)
    })
    expect(screen.getByRole('button', { name: '確認メールを再送' })).toBeEnabled()
  })

  it('再送が頻度制限(429)でも、成功時と同じ文言を表示しエラーにしない', async () => {
    authMock.signUp.mockResolvedValue(CONFIRMATION_REQUIRED)
    authMock.resend.mockResolvedValue({
      data: null,
      error: { message: 'email rate limit exceeded', code: 'over_email_send_rate_limit', status: 429 },
    })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user } = await register()
    await screen.findByRole('button', { name: /再送まで/ })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    await user.click(screen.getByRole('button', { name: '確認メールを再送' }))

    expect(await screen.findByText(/確認メールを再送しました/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('確認メールが無効(session あり)なら従来どおり即ログインする', async () => {
    authMock.signUp.mockResolvedValue({
      data: { user: { id: 'u1', email: 'new@example.com' }, session: { access_token: 't' } },
      error: null,
    })
    const { onRegistered } = await register()

    await vi.waitFor(() => expect(onRegistered).toHaveBeenCalledTimes(1))
    expect(
      screen.queryByRole('heading', { name: /確認メールを/ }),
    ).not.toBeInTheDocument()
  })

  it('弱いパスワードは日本語で表示する', async () => {
    authMock.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'weak', code: 'weak_password' },
    })
    await register()

    expect(await screen.findByRole('alert')).toHaveTextContent('推測されやすい')
  })
})
