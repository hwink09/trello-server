import { Readable, Writable } from 'node:stream'
import { ObjectId } from 'mongodb'
import cloudinary from 'cloudinary'
import { expect, test, vi } from 'vitest'

import { boardService } from '#src/services/boardService.js'
import { cardRoute } from '#src/routes/v1/cardRoute.js'
import { userRoute } from '#src/routes/v1/userRoute.js'
import { cardModel } from '#src/models/cardModel.js'
import { cardService } from '#src/services/cardService.js'
import { CloudinaryProvider } from '#src/providers/CloudinaryProvider.js'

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
  expect((await runMultipart(PNG)).file?.buffer).toEqual(PNG)
  expect((await runMultipart(Buffer.from('not an image'))).error?.statusCode).toBe(422)
  expect((await runMultipart(PNG, 'image/jpeg')).error?.statusCode).toBe(422)
  expect((await runMultipart(PNG.subarray(0, 24))).error?.statusCode).toBe(422)
  expect((await runMultipart(Buffer.concat([PNG.subarray(0, 33), PNG.subarray(-12)]))).error?.statusCode).toBe(422)
  expect((await runMultipart(PNG, 'image/png', 'unexpected')).error?.statusCode).toBe(422)
  expect((await runMultipart(Buffer.alloc(10 * 1024 * 1024 + 1))).error?.statusCode).toBe(413)
})

test('card multipart authorization runs before file parsing', async () => {
  vi.spyOn(cardModel, 'findOneById').mockImplementation(async () => ({ boardId }))
  vi.spyOn(boardService, 'requireBoardAccess').mockImplementation(async () => {
    throw Object.assign(new Error('No board access'), { statusCode: 404 })
  })
  const route = cardRoute.stack.find(layer => layer.route?.methods.put).route
  expect(route.stack.length).toBe(4)
  await expect(route.stack[0].handle({
    jwtDecoded: { _id: userId },
    params: { id: 'fixture-card' },
    is: () => true
  }, {}, () => expect.fail('Upload continued without access'))).rejects.toMatchObject({ statusCode: 404 })
})

test('failed cover delivery leaves the existing card untouched', async () => {
  vi.spyOn(cardModel, 'findOneById').mockImplementation(async () => ({ boardId }))
  vi.spyOn(boardService, 'requireBoardAccess').mockImplementation(async () => ({ _id: boardId }))
  vi.spyOn(CloudinaryProvider, 'streamUpload').mockImplementation(async () => { throw new Error('Provider unavailable') })
  const update = vi.spyOn(cardModel, 'update').mockImplementation(async () => {})
  await expect(cardService.update(userId, 'fixture-card', {}, PNG)).rejects.toThrow(/Provider unavailable/)
  expect(update.mock.calls.length).toBe(0)
})

test('the image provider restricts detected formats and requires a usable URL', async () => {
  let options
  vi.spyOn(cloudinary.v2.uploader, 'upload_stream').mockImplementation((uploadOptions, done) => {
    options = uploadOptions
    return new Writable({
      write(_data, _encoding, next) { next() },
      final(next) { done(null, {}); next() }
    })
  })
  await expect(CloudinaryProvider.streamUpload(PNG, 'fixture')).rejects.toThrow(/secure URL/)
  expect(options.resource_type).toBe('image')
  expect(options.allowed_formats).toEqual(['jpg', 'jpeg', 'png'])
})
