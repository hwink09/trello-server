import { google } from 'googleapis'
import Joi from 'joi'

import { env } from '#src/config/environment.js'
import { EMAIL_VERIFICATION } from '#src/utils/constants.js'

const mailbox = Joi.string()
  .email({ tlds: { allow: false } })
  .required()

const oauth2Client = new google.auth.OAuth2({
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  transporterOptions: {
    timeout: EMAIL_VERIFICATION.GMAIL_TIMEOUT_MS,
    retryConfig: { totalTimeout: 2 * EMAIL_VERIFICATION.GMAIL_TIMEOUT_MS }
  }
})

oauth2Client.setCredentials({
  refresh_token: env.GOOGLE_REFRESH_TOKEN
})

const gmail = google.gmail({ version: 'v1', auth: oauth2Client })

// Fold between encoded words without splitting a UTF-8 character.
const encodeHeader = (value) =>
  value
    .match(/.{1,10}/gu)
    ?.map((part) => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`)
    .join('\r\n ') ?? ''

const sendMail = async (to, subject, html) => {
  if (
    [to, subject, env.EMAIL_USER, env.EMAIL_NAME].some(
      (value) => typeof value !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
    ) ||
    mailbox.validate(to).error ||
    mailbox.validate(env.EMAIL_USER).error
  ) {
    throw new Error('Invalid email headers')
  }

  const body =
    Buffer.from(html)
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') ?? ''

  const message = [
    `From: ${encodeHeader(env.EMAIL_NAME)}\r\n <${env.EMAIL_USER}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
    ''
  ].join('\r\n')

  const { data } = await gmail.users.messages.send(
    {
      userId: 'me',
      requestBody: { raw: Buffer.from(message).toString('base64url') }
    },
    {
      retry: false,
      signal: AbortSignal.timeout(3 * EMAIL_VERIFICATION.GMAIL_TIMEOUT_MS)
    }
  )
  return data
}

export const sendMailProvider = {
  sendMail
}
