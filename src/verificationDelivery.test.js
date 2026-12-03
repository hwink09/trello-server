import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { MongoClient, ObjectId } from 'mongodb'
import { test } from 'node:test'

process.env.DOTENV_CONFIG_PATH = 'phase-062-test-env-does-not-exist'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1'
process.env.BUILD_MODE = 'dev'
process.env.WEBSITE_DOMAIN_DEV = 'http://localhost:5173'

const { CONNECT_DB } = await import('./config/mongodb.js')
const { userModel } = await import('./models/userModel.js')
const { userService } = await import('./services/userService.js')
const { sendMailProvider } = await import('./providers/SendMailProvider.js')

const userId = new ObjectId()
const email = 'fixture@example.test'
const digest = value => createHash('sha256').update(value).digest('hex')
const useCollection = async (t, collection) => {
  t.mock.method(MongoClient.prototype, 'connect', async () => {})
  t.mock.method(MongoClient.prototype, 'db', () => ({ collection: () => collection }))
  await CONNECT_DB()
}

test('uncertain resend delivery leaves both the stored candidate and the prior link usable', async (t) => {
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
  await useCollection(t, {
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
  t.mock.method(console, 'error', () => {})
  t.mock.method(sendMailProvider, 'sendMail', async (_address, _subject, html) => {
    const token = /[?&]token=([a-f\d-]+)/.exec(html)?.[1]
    deliveryAttempts.push({ token, stored })
    throw new Error('Provider outcome unknown')
  })

  await userService.resendVerificationEmail({ email })
  await userService.resendVerificationEmail({ email })
  const [first, second] = deliveryAttempts
  assert.ok(first.token && second.token)
  assert.deepEqual(first.stored.verificationResendTokens.map(item => item.hash), [digest(first.token)])
  assert.deepEqual(second.stored.verificationResendTokens.map(item => item.hash), [digest(first.token), digest(second.token)])
  assert.equal(second.stored.verifyToken, originalHash)
  assert.ok(filter.verificationResendAttempts.$not.$gt instanceof Date)
  assert.equal(await userService.verifyAccount({ email, token: first.token }).then(user => user.isActive), true)
  assert.ok(activationQuery[0].verifyTokenExpiresAt.$gt instanceof Date)
  assert.ok(activationQuery[1].verificationResendTokens.$elemMatch.expiresAt.$gt instanceof Date)
  assert.equal(stored.verifyToken, undefined)
  assert.equal(stored.verificationResendTokens, undefined)
  await assert.rejects(userService.verifyAccount({ email, token: 'original-fixture-token' }), { statusCode: 406 })
})

test('a resend reservation failure stops email delivery', async (t) => {
  t.mock.method(userModel, 'reserveVerificationResend', async () => null)
  const provider = t.mock.method(sendMailProvider, 'sendMail', async () => {})
  await userService.resendVerificationEmail({ email })
  assert.equal(provider.mock.callCount(), 0)
})

test('successful delivery retains the stored candidate if token promotion fails', async (t) => {
  let candidate
  let reservationTime
  let attemptedPromotion
  await useCollection(t, {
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
  t.mock.method(console, 'error', () => {})
  t.mock.method(sendMailProvider, 'sendMail', async (_address, _subject, html) => {
    delivered = /[?&]token=([a-f\d-]+)/.exec(html)?.[1]
  })
  await userService.resendVerificationEmail({ email })
  assert.equal(attemptedPromotion.filter.$expr.$eq[1], reservationTime)
  assert.equal(attemptedPromotion.update.$set.verifyToken, digest(delivered))
  assert.equal((await userService.verifyAccount({ email, token: delivered })).isActive, true)
})
