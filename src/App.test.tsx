import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, resetAuthMock } from './test/supabaseMock'
import {
  captureRecoveryLinkFromUrl,
  leaveRecoveryRoute,
} from './services/recoveryLink'
import {
  normalSessionResult,
  recoverySessionResult,
  staleRecoverySessionResult,
} from './test/recoverySession'
import App from './App'

vi.mock('./services/supabase', async () => {
  return (await import('./test/supabaseMock')).supabaseModule
})
vi.mock('./services/userApi', () => ({
  getMe: vi.fn().mockRejectedValue(new Error('no backend in test')),
  mergeMeIntoUser: vi.fn(),
}))
vi.mock('./pages/app/AppHome', () => ({
  AppHome: ({ onLoggedOut }: { onLoggedOut: () => void }) => (
    <div>
      app-home
      <button onClick={onLoggedOut}>テスト用ログアウト</button>
    </div>
  ),
}))

function open(url: string) {
  leaveRecoveryRoute()
  window.history.replaceState(null, '', url)
  captureRecoveryLinkFromUrl()
}

const loggedIn = normalSessionResult
const recovered = recoverySessionResult

describe('App: パスワード再設定', () => {
  beforeEach(() => {
    resetAuthMock()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    // leaveRecoveryRoute() は購読中の App に通知して再描画させるため、先にアンマウントする
    // (setup.ts の cleanup はこのフック群より後に走る)
    cleanup()
    leaveRecoveryRoute()
    captureRecoveryLinkFromUrl()
  })

  it('/auth/reset-password への再設定リンクは、スプラッシュを挟まず新パスワード入力を表示する', async () => {
    open('/auth/reset-password#access_token=x&type=recovery')
    authMock.getSession.mockResolvedValue(recovered)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    expect(await screen.findByLabelText('新しいパスワード')).toBeInTheDocument()
  })

  it('通常のログイン中に /auth/reset-password を直接開いても変更フォームは出ない', async () => {
    open('/auth/reset-password')
    authMock.getSession.mockResolvedValue(loggedIn)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    expect(await screen.findByText(/再設定リンクから開いてください/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('リンクが期限切れ(ハッシュに error)なら再送導線を表示する', async () => {
    open('/auth/reset-password#error=access_denied&error_code=otp_expired')

    render(<App />)

    expect(await screen.findByRole('button', { name: 'メールを再送する' })).toBeInTheDocument()
  })

  it('Redirect URLs の外で / に着地した再設定リンク(type=recovery)でも再設定画面を表示する', async () => {
    open('/#access_token=x&refresh_token=y&type=recovery')
    authMock.getSession.mockResolvedValue(recovered)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    expect(await screen.findByLabelText('新しいパスワード')).toBeInTheDocument()
  })

  it('/ に期限切れエラー付きで着地したら、再設定専用ではない文言でログインと再設定の導線を出す', async () => {
    open('/#error=access_denied&error_code=otp_expired')

    render(<App />)

    expect(await screen.findByRole('button', { name: 'ログインへ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'パスワードの再設定メールを送る' })).toBeInTheDocument()
    expect(screen.getByText(/確認メールを再送できます/)).toBeInTheDocument()
  })

  it('通常のセッションで URL に #type=recovery と手入力しても変更フォームは出ない', async () => {
    open('/#type=recovery')
    authMock.getSession.mockResolvedValue(loggedIn)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    // 確認の結果、リカバリーのセッションではないので無効扱い(フォームは出ない)
    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('偽の access_token を足した #type=recovery でも、通常のセッションなら変更フォームは出ない', async () => {
    open('/#access_token=x&refresh_token=y&type=recovery')
    authMock.getSession.mockResolvedValue(loggedIn)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('起動後に PASSWORD_RECOVERY を受信したら、どの画面からでも再設定画面へ切り替える', async () => {
    open('/')
    render(<App />)
    // スプラッシュ(再設定ではない)
    await vi.waitFor(() => expect(authMock.onAuthStateChange).toHaveBeenCalled())
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()

    // 取り込み済みのリカバリーセッション
    authMock.getSession.mockResolvedValue(loggedIn)
    const handler = authMock.onAuthStateChange.mock.calls[0][0]
    act(() => handler('PASSWORD_RECOVERY', { user: { id: 'u1' } }))

    expect(await screen.findByLabelText('新しいパスワード')).toBeInTheDocument()
  })

  it('PASSWORD_RECOVERY 以外のイベントでは再設定画面に切り替えない', async () => {
    open('/')
    render(<App />)
    await vi.waitFor(() => expect(authMock.onAuthStateChange).toHaveBeenCalled())

    const handler = authMock.onAuthStateChange.mock.calls[0][0]
    act(() => handler('SIGNED_IN', { user: { id: 'u1' } }))

    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('古い recovery の印が残るセッションに #type=recovery と手入力しても変更フォームは出ない', async () => {
    open('/#type=recovery')
    authMock.getSession.mockResolvedValue(staleRecoverySessionResult)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    render(<App />)

    expect(await screen.findByText(/有効期限が切れている/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'メールを再送する' })).toBeInTheDocument()
    expect(screen.queryByLabelText('新しいパスワード')).not.toBeInTheDocument()
  })

  it('更新が完了したらサインアウトして URL を / に戻し、ログイン画面で再ログインを促す(再読込で再設定画面に戻らない)', async () => {
    open('/auth/reset-password#access_token=x&type=recovery')
    authMock.getSession.mockResolvedValue(recovered)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    authMock.updateUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: { is_setup_complete: true } } },
      error: null,
    })
    authMock.signOut.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText('新しいパスワード'), 'password1')
    await user.type(screen.getByLabelText('新しいパスワード(確認)'), 'password1')
    await user.click(screen.getByRole('button', { name: /パスワードを更新/ }))

    expect(await screen.findByLabelText('メールアドレス')).toBeInTheDocument()
    expect(screen.getByText('新しいパスワードでログインしてください')).toBeInTheDocument()
    expect(screen.queryByText('app-home')).not.toBeInTheDocument()
    expect(authMock.signOut).toHaveBeenCalledWith({ scope: 'global' })
    expect(window.location.pathname).toBe('/')
    expect(window.location.hash).toBe('')
    // 再読込相当: 取り込み直しても再設定画面にはならない
    captureRecoveryLinkFromUrl()
    expect(window.sessionStorage.getItem('rr_password_recovery')).toBeNull()

    // ログイン画面を離れて戻っても、完了の案内は再表示されない
    await user.click(screen.getByRole('button', { name: /パスワードを忘れた方/ }))
    await user.click(await screen.findByRole('button', { name: /ログインに戻る/ }))
    expect(await screen.findByLabelText('メールアドレス')).toBeInTheDocument()
    expect(screen.queryByText('新しいパスワードでログインしてください')).not.toBeInTheDocument()
  })

  it('再設定完了の案内は、ログインしてログアウトした後にログイン画面へ戻っても再表示されない', async () => {
    open('/auth/reset-password#access_token=x&type=recovery')
    authMock.getSession.mockResolvedValue(recovered)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    authMock.updateUser.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: { is_setup_complete: true } } },
      error: null,
    })
    authMock.signOut.mockResolvedValue({ error: null })
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: 'u1', email: 'a@example.com', user_metadata: { is_setup_complete: true } }, session: null },
      error: null,
    })
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText('新しいパスワード'), 'password1')
    await user.type(screen.getByLabelText('新しいパスワード(確認)'), 'password1')
    await user.click(screen.getByRole('button', { name: /パスワードを更新/ }))
    expect(await screen.findByText('新しいパスワードでログインしてください')).toBeInTheDocument()

    // ログインしても案内は消えない(ログイン画面を離れていないため)。アプリ本体へ進む
    await user.type(screen.getByLabelText('メールアドレス'), 'a@example.com')
    await user.type(screen.getByLabelText('パスワード'), 'password1')
    await user.click(screen.getByRole('button', { name: 'ログイン →' }))
    expect(await screen.findByText('app-home')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'テスト用ログアウト' }))

    expect(await screen.findByLabelText('メールアドレス')).toBeInTheDocument()
    expect(screen.queryByText('新しいパスワードでログインしてください')).not.toBeInTheDocument()
  })

  it('キャンセルすると URL を / に戻し、サインアウトしてログイン画面へ進む', async () => {
    open('/auth/reset-password#access_token=x&type=recovery')
    authMock.getSession.mockResolvedValue(recovered)
    authMock.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    authMock.signOut.mockResolvedValue({ error: null })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'キャンセル' }))

    expect(await screen.findByLabelText('メールアドレス')).toBeInTheDocument()
    expect(authMock.signOut).toHaveBeenCalled()
    expect(window.location.pathname).toBe('/')
  })
})
