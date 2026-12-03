import cloudinary from 'cloudinary'
import { Readable } from 'node:stream'

import { env } from '#src/config/environment.js'

// https://cloudinary.com/blog/node_js_file_upload_to_a_local_server_or_to_the_cloud
// Cấu hình cho Cloudinary, sử dụng v2 - version 2

const cloudinaryV2 = cloudinary.v2
cloudinaryV2.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET
})

// Function upload file lên Cloudinary
const streamUpload = (fileBuffer, folderName) => {
  return new Promise((resolve, reject) => {
    // Tạo một luồng (stream) upload lên Cloudinary
    const stream = cloudinaryV2.uploader.upload_stream(
      { folder: folderName, resource_type: 'image', allowed_formats: ['jpg', 'jpeg', 'png'] },
      (err, result) => {
        if (err) {
          reject(err)
        } else if (result?.secure_url) {
          resolve(result)
        } else {
          reject(new Error('Image upload did not return a secure URL'))
        }
      }
    )
    // Thực hiện upload bằng cách đẩy buffer vào luồng (stream)
    stream.once('error', reject)
    Readable.from(fileBuffer, { objectMode: false }).pipe(stream)
  })
}

export const CloudinaryProvider = { streamUpload }
