import assert from 'node:assert/strict'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'

process.env.DOTENV_CONFIG_PATH = 'phase-061-test-env-does-not-exist'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1'
process.env.BUILD_MODE = 'dev'
process.env.WEBSITE_DOMAIN_DEV = 'http://localhost:5173'
process.env.ACCESS_TOKEN_SECRET_SIGNATURE = 'disposable-access-test-key'
process.env.REFRESH_TOKEN_SECRET_SIGNATURE = 'disposable-refresh-test-key'
process.env.ACCESS_TOKEN_LIFE = '15m'
process.env.REFRESH_TOKEN_LIFE = '7d'

const { userValidation } = await import('./validations/userValidation.js')
const { userService } = await import('./services/userService.js')
const { userModel } = await import('./models/userModel.js')
const { userController } = await import('./controllers/userController.js')
const { userRoute } = await import('./routes/v1/userRoute.js')
const { corsOptions } = await import('./config/cors.js')
const { authMiddleware } = await import('./middlewares/authMiddleware.js')
const { errorHandlingMiddleware } = await import('./middlewares/errorHandlingMiddleware.js')
const { JwtProvider } = await import('./providers/JwtProvider.js')

const email = 'fixture@example.test'
const ascii = 'Aa0' + 'x'.repeat(69)
const unicode = 'Aa0x' + '\u{1f680}'.repeat(17)
const tooLong = unicode + 'x'
const content = async (validate, body) =>
  new Promise(resolve => validate({ body }, {}, resolve))

test('registration and password change enforce the UTF-8 byte boundary', async () => {
  for (const value of [ascii, unicode]) {
    assert.equal(await content(userValidation.createNew, { email, password: value }), undefined)
    assert.equal(await content(userValidation.update, {
      current_password: tooLong, new_password: value
    }), undefined)
  }
  for (const value of [ascii + 'x', tooLong, 'Example123\ud800']) {
    assert.equal((await content(userValidation.createNew, { email, password: value }))?.statusCode, 422)
    assert.equal((await content(userValidation.update, {
      current_password: tooLong, new_password: value
    }))?.statusCode, 422)
  }
  assert.equal(await content(userValidation.login, { email, password: tooLong }), undefined)
})

const failureBody = async (login) => {
  try {
    await login()
    assert.fail('Expected login to reject')
  } catch (error) {
    if (!error.statusCode) {
      throw error
    }
    let body
    errorHandlingMiddleware(error, {}, {
      status(code) {
        assert.equal(code, error.statusCode)
        return this
      },
      json(value) { body = value }
    })
    return body
  }
}

test('failed login responses agree and only verified inactive credentials get the recovery code', async (t) => {
  const password = 'Fixture123'
  const hash = await bcrypt.hash(password, 8)
  let account
  t.mock.method(userModel, 'findOneByEmail', async () => account)
  const login = (value) => failureBody(() => userService.login({ email, password: value }))
  const generic = { statusCode: 406, message: 'Email or password is incorrect!' }

  assert.deepEqual(await login('Wrong123'), generic)
  account = { email, password: hash, isActive: true }
  assert.deepEqual(await login('Wrong123'), generic)
  account.isActive = false
  assert.deepEqual(await login('Wrong123'), generic)
  assert.deepEqual(await login(password), {
    statusCode: 406,
    message: 'Account is not active!',
    code: 'ACCOUNT_VERIFICATION_REQUIRED'
  })
  account._destroy = true
  assert.deepEqual(await login(password), generic)
})

const limiterResult = (handler, ip) => new Promise((resolve, reject) => {
  const headers = new Map()
  const request = { ip, headers: {}, app: { get: () => false } }
  const response = {
    headersSent: false,
    setHeader(name, value) { headers.set(name.toLowerCase(), value) },
    append(name, value) { headers.set(name.toLowerCase(), value); return this },
    status(status) { this.statusCode = status; return this },
    send(body) { resolve({ status: this.statusCode, body, headers }) }
  }
  handler(request, response, error => error ? reject(error) : resolve({ headers }))
})

test('login and registration have independent limits before validation', async () => {
  const ip = '192.0.2.15'
  for (const [path, limit] of [['/register', 10], ['/login', 30]]) {
    const route = userRoute.stack.find(layer => layer.route?.path === path).route
    assert.equal(route.stack.length, 3, path + ' should have a limiter before validation')
    const handler = route.stack[0].handle
    for (let request = 0; request < limit; request++) {
      assert.equal((await limiterResult(handler, ip)).status, undefined)
    }
    const result = await limiterResult(handler, ip)
    assert.equal(result.status, 429)
    assert.equal(result.body.statusCode, 429)
    assert.ok(Number(result.headers.get('retry-after')) > 0)
    assert.equal((await limiterResult(handler, '192.0.2.16')).status, undefined)
  }
})

test('access, refresh, logout and CORS retain the local session contract', async (t) => {
  const _id = '0123456789abcdef01234567'
  const account = { _id, email, password: await bcrypt.hash(ascii, 8), isActive: true }
  t.mock.method(userModel, 'findOneByEmail', async () => account)
  t.mock.method(userModel, 'findOneById', async () => account)
  const access = (token) => new Promise(resolve => {
    authMiddleware.isAuthorized({ cookies: { accessToken: token } }, {}, resolve)
  })
  const cookies = []
  const response = {
    cookie(name, value, options) { cookies.push({ name, value, options }) },
    clearCookie(name, options) { cookies.push({ name, options }) },
    status(code) { this.statusCode = code; return this },
    sendStatus(code) { this.statusCode = code },
    json(body) { this.body = body }
  }

  await userController.login({ body: { email, password: ascii + 'legacy' } }, response)
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.accessToken, undefined)
  assert.equal(response.body.refreshToken, undefined)
  assert.deepEqual(cookies.map(({ name, options }) => [name, options.path]), [
    ['accessToken', '/'], ['refreshToken', '/'], ['refreshToken', '/v1/users']
  ])
  assert.ok(cookies.every(({ options }) =>
    options.httpOnly && options.secure === false && options.sameSite === 'lax'))
  assert.equal((await access(undefined)).statusCode, 401)
  assert.equal(await access(cookies[0].value), undefined)
  const expired = await JwtProvider.generateToken(
    { _id, email, purpose: 'access' }, process.env.ACCESS_TOKEN_SECRET_SIGNATURE, '-1s'
  )
  assert.equal((await access(expired)).statusCode, 410)
  await userController.refreshToken({ cookies: { refreshToken: cookies[2].value } }, response)
  assert.equal(response.statusCode, 204)
  assert.equal(cookies.at(-1).options.path, '/')
  await assert.rejects(userController.refreshToken({ cookies: {} }, response), { statusCode: 403 })
  assert.deepEqual(cookies.slice(-3).map(({ options }) => options.path), ['/', '/', '/v1/users'])
  userController.logout({}, response)
  assert.deepEqual(cookies.slice(-3).map(({ options }) => options.path), ['/', '/', '/v1/users'])
  const allowed = origin => new Promise(resolve => corsOptions.origin(origin,
    (error, value) => resolve(error?.statusCode ?? value)))
  assert.equal(corsOptions.credentials, true)
  assert.equal(await allowed('http://localhost:5173'), true)
  assert.equal(await allowed('http://localhost:5174'), 403)
})
