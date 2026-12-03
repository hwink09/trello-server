import { expect, test } from 'vitest'
import { userValidation } from '#src/validations/userValidation.js'

const email = 'fixture@example.test'
const ascii = 'Aa0' + 'x'.repeat(69)
const unicode = 'Aa0x' + '\u{1f680}'.repeat(17)
const tooLong = unicode + 'x'
const content = async (validate, body) =>
  new Promise(resolve => validate({ body }, {}, resolve))

test('registration and password change enforce the UTF-8 byte boundary', async () => {
  for (const value of [ascii, unicode]) {
    expect(await content(userValidation.createNew, { email, password: value })).toBe(undefined)
    expect(await content(userValidation.update, {
      current_password: tooLong, new_password: value
    })).toBe(undefined)
  }
  for (const value of [ascii + 'x', tooLong, 'Example123\ud800']) {
    expect((await content(userValidation.createNew, { email, password: value }))?.statusCode).toBe(422)
    expect((await content(userValidation.update, {
      current_password: tooLong, new_password: value
    }))?.statusCode).toBe(422)
  }
  expect(await content(userValidation.login, { email, password: tooLong })).toBe(undefined)
})
