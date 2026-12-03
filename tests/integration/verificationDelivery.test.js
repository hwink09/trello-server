import { createHash } from 'node:crypto'
import { MongoClient, ObjectId } from 'mongodb'
import { expect, test, vi } from 'vitest'

import { CONNECT_DB } from '#src/config/mongodb.js'
import { userModel } from '#src/models/userModel.js'
import { userService } from '#src/services/userService.js'
import { sendMailProvider } from '#src/providers/SendMailProvider.js'

const userId = new ObjectId()
const email = 'fixture@example.test'
const digest = value => createHash('sha256').update(value).digest('hex')
const useCollection = async (collection) => {
  vi.spyOn(MongoClient.prototype, 'connect').mockImplementation(async () => {})
  vi.spyOn(MongoClient.prototype, 'db').mockImplementation(() => ({ collection: () => collection }))
  await CONNECT_DB()
}

test('uncertain resend delivery leaves both the stored candidate and the prior link usable', async () => {
  const originalHash = digest('original-fixture-token')
  let stored = { verifyToken: originalHash }
  let filter
  let activationQuery
  const activateFrom = update => {
    stored = { ...stored, isActive: true }
    for (const key of Object.keys(update.$unset)) {
      delete stored[key]
    }
    return { _id: userId, email, isActive: true }
  }
  await useCollection({
    findOneAndUpdate(query, update) {
      if (update.$push) {
        filter = query
        stored = { ...stored, ...update.$set }
        stored.verificationResendTokens = [
          ...(stored.verificationResendTokens ?? []),
          ...(update.$push.verificationResendTokens?.$each ?? [])
        ]
        return { _id: userId, email, username: 'fixture' }
      }
      if (stored.isActive) {
        return null
      }
      const choices = query.$or ?? [query]
      activationQuery = choices
      const matches = choices.some(choice => choice.verifyToken
        ? stored.verifyToken === choice.verifyToken
        : stored.verificationResendTokens?.some(candidate =>
          candidate.hash === choice.verificationResendTokens.$elemMatch.hash))
      return matches ? activateFrom(update) : null
    },
    findOne: () => ({ isActive: stored.isActive })
  })
  const deliveryAttempts = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(sendMailProvider, 'sendMail').mockImplementation(async (_address, _subject, html) => {
    const token = /[?&]token=([a-f\d-]+)/.exec(html)?.[1]
    deliveryAttempts.push({ token, stored })
    throw new Error('Provider outcome unknown')
  })

  await userService.resendVerificationEmail({ email })
  await userService.resendVerificationEmail({ email })
  const [first, second] = deliveryAttempts
  expect(first.token && second.token).toBeTruthy()
  expect(first.stored.verificationResendTokens.map(item => item.hash)).toEqual([digest(first.token)])
  expect(second.stored.verificationResendTokens.map(item => item.hash)).toEqual([digest(first.token), digest(second.token)])
  expect(second.stored.verifyToken).toBe(originalHash)
  expect(filter.verificationResendAttempts.$not.$gt instanceof Date).toBeTruthy()
  expect(await userService.verifyAccount({ email, token: first.token }).then(user => user.isActive)).toBe(true)
  expect(activationQuery[0].verifyTokenExpiresAt.$gt instanceof Date).toBeTruthy()
  expect(activationQuery[1].verificationResendTokens.$elemMatch.expiresAt.$gt instanceof Date).toBeTruthy()
  expect(stored.verifyToken).toBe(undefined)
  expect(stored.verificationResendTokens).toBe(undefined)
  await expect(userService.verifyAccount({ email, token: 'original-fixture-token' })).rejects.toMatchObject({ statusCode: 406 })
})

test('a resend reservation failure stops email delivery', async () => {
  vi.spyOn(userModel, 'reserveVerificationResend').mockImplementation(async () => null)
  const provider = vi.spyOn(sendMailProvider, 'sendMail').mockImplementation(async () => {})
  await userService.resendVerificationEmail({ email })
  expect(provider.mock.calls.length).toBe(0)
})

test('successful delivery retains the stored candidate if token promotion fails', async () => {
  let candidate
  let reservationTime
  let attemptedPromotion
  await useCollection({
    findOneAndUpdate(filter, update) {
      if (update.$push) {
        reservationTime = update.$push.verificationResendAttempts.$each[0]
        candidate = update.$push.verificationResendTokens.$each[0]
        return { _id: userId, email, username: 'fixture' }
      }
      const match = filter.$or[1].verificationResendTokens.$elemMatch
      return match.hash === candidate.hash && candidate.expiresAt > match.expiresAt.$gt
        ? { _id: userId, email, isActive: true }
        : null
    },
    updateOne(filter, update) {
      attemptedPromotion = { filter, update }
      throw new Error('MongoDB promotion failed')
    }
  })
  let delivered
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(sendMailProvider, 'sendMail').mockImplementation(async (_address, _subject, html) => {
    delivered = /[?&]token=([a-f\d-]+)/.exec(html)?.[1]
  })
  await userService.resendVerificationEmail({ email })
  expect(attemptedPromotion.filter.$expr.$eq[1]).toBe(reservationTime)
  expect(attemptedPromotion.update.$set.verifyToken).toBe(digest(delivered))
  expect((await userService.verifyAccount({ email, token: delivered })).isActive).toBe(true)
})
