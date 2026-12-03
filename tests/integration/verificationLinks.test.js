import { afterEach, expect, test, vi } from 'vitest'

vi.mock('#src/providers/SendMailProvider.js', () => ({
  sendMailProvider: { sendMail: vi.fn() }
}))

afterEach(() => {
  vi.unstubAllEnvs()
})

test.each([
  ['http://fixture.example.test', false],
  ['https://fixture.example.test', true]
])('production verification link delivery with %s (allowed: %s)', async (origin, allowed) => {
  vi.resetModules()
  vi.stubEnv('BUILD_MODE', 'production')
  vi.stubEnv('WEBSITE_DOMAIN_PRODUCTION', origin)
  const { userModel } = await import('#src/models/userModel.js')
  const { sendMailProvider } = await import('#src/providers/SendMailProvider.js')
  const { userService } = await import('#src/services/userService.js')

  const email = 'fixture@example.test'
  vi.spyOn(userModel, 'reserveVerificationResend').mockResolvedValue({ email, username: 'fixture' })
  const finalize = vi.spyOn(userModel, 'replaceVerificationToken').mockResolvedValue()
  const send = vi.spyOn(sendMailProvider, 'sendMail').mockResolvedValue()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await userService.resendVerificationEmail({ email })

  if (allowed) {
    expect(send).toHaveBeenCalledOnce()
    const html = send.mock.calls[0][2]
    expect(html).toContain(`${origin}/account/verification?token=`)
    expect(html).toContain('email=fixture%40example.test')
    expect(finalize).toHaveBeenCalledOnce()
  } else {
    expect(send).not.toHaveBeenCalled()
    expect(finalize).not.toHaveBeenCalled()
  }
})
