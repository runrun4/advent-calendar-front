import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, resetAuthMock } from '../../test/supabaseMock'
import {
  captureRecoveryLinkFromUrl,
  leaveRecoveryRoute,
} from '../../services/recoveryLink'
import {
  normalSessionResult,
  recoverySessionResult,
  staleRecoverySessionResult,
} from '../../test/recoverySession'
import { ResetPasswordPage } from './ResetPasswordPage'

vi.mock('../../services/supabase', async () => {
  return (await import('../../test/supabaseMock')).supabaseModule
})
vi.mock('../../services/userApi', () => ({
  getMe: vi.fn().mockRejectedValue(new Error('no backend in test')),
  mergeMeIntoUser: vi.fn(),
}))

async function fill(password: string, confirm: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('新しいパスワード'), password)
  await user.type(screen.getByLabelText('新しいパスワード(確認)'), confirm)
  await user.click(screen.getByRole('button', { name: /パスワードを更新/ }))
}

function openRecoveryLink() {
  window.history.replaceState(null, '', '/auth/reset-password#access_token=x&type=recovery')
  captureRecoveryLinkFromUrl()
}

/** リカバリーリンクを経由せず、URL だけで開いた状態 */
function openWithoutRecoveryLink(path = '/auth/reset-password') {
  leaveRecoveryRoute()
  window.history.replaceState(null, '', path)
  captureRecoveryLinkFromUrl()
}

describe('ResetPasswordPage', () => {
  afterEach(() => {
    leaveRecoveryRoute()
    captureRecoveryLinkFromUrl()
  })

  beforeEach(() => {
    resetAuthMock()
    openRecoveryLink()
    authMock.getSession.mockResolvedValue(recoverySessionResult)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('2つのパスワードが一致しなければ更新しない', async () => {
    render(<ResetPasswordPage />)
    await fill('password1', 'password2')

    expect(screen.getByRole('alert')).toHaveTextContent('一致しません')
    expect(authMock.updateUser).not.toHaveBeenCalled()
  })

  it('更新に成功したらセッションを全端末からサインアウトし、onCompleted を呼ぶ', async () => {
    authMock.signOut.mockResolvedValue({ error: null })
    authMock.updateUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: { is_setup_complete: true } } },
      error: null,
    })
    const onCompleted = vi.fn()
    render(<ResetPasswordPage onCompleted={onCompleted} />)
    await fill('password1', 'password1')

    await vi.waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1))
    expect(authMock.updateUser).toHaveBeenCalledWith({ password: 'password1' })
    expect(authMock.signOut).toHaveBeenCalledWith({ scope: 'global' })
    // サインアウトしてから完了を通知する(更新後にリカバリーのセッションを残さない)
    expect(authMock.signOut.mock.invocationCallOrder[0]).toBeLessThan(
      onCompleted.mock.invocationCallOrder[0],
    )
  })

  it('全端末のサインアウトに失敗しても、この端末のセッションは必ず消す', async () => {
    authMock.updateUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: {} } },
      error: null,
    })
    authMock.signOut
      .mockResolvedValueOnce({ error: { message: 'network' } })
      .mockResolvedValueOnce({ error: null })
    const onCompleted = vi.fn()
    render(<ResetPasswordPage onCompleted={onCompleted} />)
    await fill('password1', 'password1')

    await vi.waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1))
    expect(authMock.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
  })

  it('更新に失敗したら日本語のエラーを表示し onCompleted は呼ばない', async () => {
    authMock.updateUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Password is known to be weak', code: 'weak_password' },
    })
    const onCompleted = vi.fn()
    render(<ResetPasswordPage onCompleted={onCompleted} />)
    await fill('password1', 'password1')

    expect(await screen.findByRole('alert')).toHaveTextContent('推測されやすい')
    expect(onCompleted).not.toHaveBeenCalled()
  })

  it('リカバリーセッションがなければ再送導線を出す', async () => {
    authMock.getSession.mockResolvedValue({ data: { session: null }, error: null })
    const onRequestNewLink = vi.fn()
    const user = userEvent.setup()
    render(<ResetPasswordPage onRequestNewLink={onRequestNewLink} />)

    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'メールを再送する' }))
    expect(onRequestNewLink).toHaveBeenCalled()
  })

  it('古い recovery の印が残るセッション(再設定済みの端末)では、#type=recovery でも変更フォームを出さず再送導線を出す', async () => {
    authMock.getSession.mockResolvedValue(staleRecoverySessionResult)
    const onRequestNewLink = vi.fn()
    const user = userEvent.setup()
    render(<ResetPasswordPage onRequestNewLink={onRequestNewLink} />)

    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'メールを再送する' }))
    expect(onRequestNewLink).toHaveBeenCalled()
  })

  it('ハッシュに type=recovery があっても、通常のセッションでは変更フォームを出さない', async () => {
    // 手入力のハッシュ(access_token なし)+ 通常ログイン中のセッション
    leaveRecoveryRoute()
    window.history.replaceState(null, '', '/#type=recovery')
    captureRecoveryLinkFromUrl()
    authMock.getSession.mockResolvedValue(normalSessionResult)
    render(<ResetPasswordPage loggedIn />)

    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('ハッシュに type=recovery があり PASSWORD_RECOVERY を受信したら変更フォームを出す', async () => {
    // getSession は通常のセッションのまま(イベントが裏付け)
    authMock.getSession.mockResolvedValue(normalSessionResult)
    render(<ResetPasswordPage />)

    const handler = authMock.onAuthStateChange.mock.calls[0][0]
    act(() => handler('PASSWORD_RECOVERY', { user: { id: 'u1' } }))

    expect(await screen.findByLabelText('新しいパスワード')).toBeInTheDocument()
  })

  it('通常のログイン中のセッションだけでは変更フォームを出さない', async () => {
    openWithoutRecoveryLink()
    // getSession には通常のセッションがある
    render(<ResetPasswordPage loggedIn />)

    expect(await screen.findByText(/再設定リンクから開いてください/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ホームに戻る' })).toBeInTheDocument()
  })

  it('リンクを経由せず開いたとき、戻るボタンで onGoLogin を呼ぶ', async () => {
    openWithoutRecoveryLink()
    const onGoLogin = vi.fn()
    const user = userEvent.setup()
    render(<ResetPasswordPage onGoLogin={onGoLogin} />)

    await user.click(await screen.findByRole('button', { name: 'ログインに戻る' }))
    expect(onGoLogin).toHaveBeenCalled()
  })

  it('証拠がなくても PASSWORD_RECOVERY を受信したら変更フォームを出す', async () => {
    openWithoutRecoveryLink()
    authMock.getSession.mockResolvedValue({ data: { session: null }, error: null })
    render(<ResetPasswordPage />)
    await screen.findByText(/再設定リンクから開いてください/)

    const handler = authMock.onAuthStateChange.mock.calls[0][0]
    act(() => handler('PASSWORD_RECOVERY', { user: { id: 'u1' } }))

    expect(await screen.findByLabelText('新しいパスワード')).toBeInTheDocument()
  })

  it('PASSWORD_RECOVERY 以外のイベントでは変更フォームを出さない', async () => {
    openWithoutRecoveryLink()
    render(<ResetPasswordPage />)
    await screen.findByText(/再設定リンクから開いてください/)

    const handler = authMock.onAuthStateChange.mock.calls[0][0]
    act(() => handler('SIGNED_IN', { user: { id: 'u1' } }))

    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('リンクが期限切れ(クエリの error_code)なら変更フォームを出さず再送導線を出す', async () => {
    openWithoutRecoveryLink('/auth/reset-password?error_code=otp_expired')
    render(<ResetPasswordPage />)

    expect(await screen.findByRole('button', { name: 'メールを再送する' })).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('キャンセルはサインアウトして onCancel を呼ぶ', async () => {
    authMock.signOut.mockResolvedValue({ error: null })
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ResetPasswordPage onCancel={onCancel} />)

    await user.click(await screen.findByRole('button', { name: 'キャンセル' }))

    await vi.waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1))
    expect(authMock.signOut).toHaveBeenCalled()
    expect(authMock.updateUser).not.toHaveBeenCalled()
  })
})
