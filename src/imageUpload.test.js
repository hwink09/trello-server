import assert from 'node:assert/strict'
import { Readable, Writable } from 'node:stream'
import { ObjectId } from 'mongodb'
import cloudinary from 'cloudinary'
import { test } from 'node:test'

process.env.DOTENV_CONFIG_PATH = 'phase-062-test-env-does-not-exist'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1'
process.env.BUILD_MODE = 'dev'
process.env.WEBSITE_DOMAIN_DEV = 'http://localhost:5173'

const { boardService } = await import('./services/boardService.js')
const { cardRoute } = await import('./routes/v1/cardRoute.js')
const { userRoute } = await import('./routes/v1/userRoute.js')
const { cardModel } = await import('./models/cardModel.js')
const { cardService } = await import('./services/cardService.js')
const { CloudinaryProvider } = await import('./providers/CloudinaryProvider.js')

const userId = new ObjectId()
const boardId = new ObjectId()

const avatarRoute = userRoute.stack.find(layer => layer.route?.path === '/update').route
const avatarParser = avatarRoute.stack[1].handle
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMuoAAAAASUVORK5CYII=',
  'base64'
)
const runMultipart = (buffer, mediaType = 'image/png', field = 'avatar') => {
  const payload = Buffer.concat([
    Buffer.from(`--fixture\r\nContent-Disposition: form-data; name="${field}"; filename="fixture"\r\nContent-Type: ${mediaType}\r\n\r\n`),
    buffer,
    Buffer.from('\r\n--fixture--\r\n')
  ])
  const req = Readable.from([payload])
  req.headers = { 'content-type': 'multipart/form-data; boundary=fixture', 'content-length': payload.length }
  return new Promise(resolve => avatarParser(req, {}, error => resolve({ error, file: req.file })))
}

test('image parser accepts PNG bytes and rejects mislabeled or oversized parts', async () => {
  assert.deepEqual((await runMultipart(PNG)).file?.buffer, PNG)
  assert.equal((await runMultipart(Buffer.from('not an image'))).error?.statusCode, 422)
  assert.equal((await runMultipart(PNG, 'image/jpeg')).error?.statusCode, 422)
  assert.equal((await runMultipart(PNG.subarray(0, 24))).error?.statusCode, 422)
  assert.equal((await runMultipart(Buffer.concat([PNG.subarray(0, 33), PNG.subarray(-12)]))).error?.statusCode, 422)
  assert.equal((await runMultipart(PNG, 'image/png', 'unexpected')).error?.statusCode, 422)
  assert.equal((await runMultipart(Buffer.alloc(10 * 1024 * 1024 + 1))).error?.statusCode, 413)
})

test('card multipart authorization runs before file parsing', async (t) => {
  t.mock.method(cardModel, 'findOneById', async () => ({ boardId }))
  t.mock.method(boardService, 'requireBoardAccess', async () => {
    throw Object.assign(new Error('No board access'), { statusCode: 404 })
  })
  const route = cardRoute.stack.find(layer => layer.route?.methods.put).route
  assert.equal(route.stack.length, 4)
  await assert.rejects(route.stack[0].handle({
    jwtDecoded: { _id: userId },
    params: { id: 'fixture-card' },
    is: () => true
  }, {}, () => assert.fail('Upload continued without access')), { statusCode: 404 })
})

test('failed cover delivery leaves the existing card untouched', async (t) => {
  t.mock.method(cardModel, 'findOneById', async () => ({ boardId }))
  t.mock.method(boardService, 'requireBoardAccess', async () => ({ _id: boardId }))
  t.mock.method(CloudinaryProvider, 'streamUpload', async () => { throw new Error('Provider unavailable') })
  const update = t.mock.method(cardModel, 'update', async () => {})
  await assert.rejects(cardService.update(userId, 'fixture-card', {}, PNG), /Provider unavailable/)
  assert.equal(update.mock.callCount(), 0)
})

test('the image provider restricts detected formats and requires a usable URL', async (t) => {
  let options
  t.mock.method(cloudinary.v2.uploader, 'upload_stream', (uploadOptions, done) => {
    options = uploadOptions
    return new Writable({
      write(_data, _encoding, next) { next() },
      final(next) { done(null, {}); next() }
    })
  })
  await assert.rejects(CloudinaryProvider.streamUpload(PNG, 'fixture'), /secure URL/)
  assert.equal(options.resource_type, 'image')
  assert.deepEqual(options.allowed_formats, ['jpg', 'jpeg', 'png'])
})
