import { google } from 'googleapis'
import { StatusCodes } from 'http-status-codes'
import Joi from 'joi'

import { env } from '#src/config/environment.js'
import ApiError from '#src/utils/ApiError.js'

const mailbox = Joi.string().email({ tlds: { allow: false } }).required()

const oauth2Client = new google.auth.OAuth2(
  env.GOOGLE_CLIENT_ID,
  env.GOOGLE_CLIENT_SECRET
)

oauth2Client.setCredentials({
  refresh_token: env.GOOGLE_REFRESH_TOKEN
})

const gmail = google.gmail({
  version: 'v1',
  auth: oauth2Client
})

// Fold between encoded words without splitting a UTF-8 character.
const encodeHeader = (value) => value.match(/.{1,10}/gu)
  ?.map((part) => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`)
  .join('\r\n ') ?? ''

const sendMail = async (to, subject, html) => {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, EMAIL_USER, EMAIL_NAME } = env
  if ([to, subject, EMAIL_USER, EMAIL_NAME].some(
    (value) => typeof value !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  ) || mailbox.validate(to).error || mailbox.validate(EMAIL_USER).error) {
    throw new Error('Invalid email headers')
  }
  if (![GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN].every(Boolean)) {
    throw new Error('Missing Gmail OAuth configuration')
  }

  const message = [
    `From: ${encodeHeader(EMAIL_NAME)}\r\n <${EMAIL_USER}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html).toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '',
    ''
  ].join('\r\n')

  try {
    const { data } = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw: Buffer.from(message).toString('base64url') }
    }, { retry: false })
    return data
  } catch (error) {
    const status = error.response?.status
    const reason = error.response?.data?.error === 'invalid_grant' ? 'invalid_grant' : undefined
    // The Google error can contain credentials and the raw message.
    // eslint-disable-next-line no-console
    console.error('Gmail API send failed', { status: Number.isInteger(status) ? status : undefined, reason })
    throw new ApiError(StatusCodes.BAD_GATEWAY, 'Unable to send email. Please try again.', { cause: error })
  }
}

export const sendMailProvider = {
  sendMail
}
