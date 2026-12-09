import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, resetAuthMock } from '../../test/supabaseMock'
import { ForgotPasswordPage } from './ForgotPasswordPage'

vi.mock('../../services/supabase', async () => {
  return (await import('../../test/supabaseMock')).supabaseModule
})

async function submit(email: string) {
  const user = userEvent.setup()
  const view = render(<ForgotPasswordPage />)
  await user.type(screen.getByLabelText('メールアドレス'), email)
  await user.click(screen.getByRole('button', { name: 'メールを送る →' }))
  const text = await screen.findByRole('status')
  return { text: text.textContent, view }
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    resetAuthMock()
    authMock.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })
  })

  it('登録済みアドレスへの頻度制限(429)でも、成功時と同じ文言とクールダウンを表示する', async () => {
    const ok = await submit('nobody@example.com')
    ok.view.unmount()

    // 登録済みのアドレスだけ、直近の申請で宛先ごとの頻度制限が返る
    authMock.resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: { message: 'email rate limit exceeded', code: 'over_email_send_rate_limit', status: 429 },
    })
    const limited = await submit('registered@example.com')

    expect(ok.text).toContain('メールを送りました')
    expect(limited.text).toBe(ok.text)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /再送まで/ })).toBeDisabled()
  })

  it('アプリの /auth/reset-password へ戻る redirectTo を渡す', async () => {
    await submit('a@example.com')

    expect(authMock.resetPasswordForEmail).toHaveBeenCalledWith(
      'a@example.com',
      { redirectTo: `${window.location.origin}/auth/reset-password` },
    )
  })

  it('送信後は再送ボタンが無効になる(連打防止)', async () => {
    await submit('a@example.com')

    expect(screen.getByRole('button', { name: /再送まで/ })).toBeDisabled()
    expect(authMock.resetPasswordForEmail).toHaveBeenCalledTimes(1)
  })

  it('メール形式が不正なら送信しない', async () => {
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)
    await user.type(screen.getByLabelText('メールアドレス'), 'bad')
    await user.click(screen.getByRole('button', { name: 'メールを送る →' }))

    expect(screen.getByRole('alert')).toHaveTextContent('有効なメールアドレス')
    expect(authMock.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('頻度制限以外のエラーは日本語で表示する', async () => {
    authMock.resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: { message: 'too many requests', code: 'over_request_rate_limit', status: 429 },
    })
    const user = userEvent.setup()
    render(<ForgotPasswordPage />)
    await user.type(screen.getByLabelText('メールアドレス'), 'a@example.com')
    await user.click(screen.getByRole('button', { name: 'メールを送る →' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('操作が多すぎます')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
