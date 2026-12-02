import { MongoClient, ServerApiVersion } from 'mongodb'

import { env } from '#src/config/environment.js'

let trelloDatabaseInstance = null

const mongoClientInstance = new MongoClient(env.MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true
  }
})

// Kết nối MongoDB và lấy cơ sở dữ liệu của ứng dụng.
export const CONNECT_DB = async () => {
  await mongoClientInstance.connect()
  trelloDatabaseInstance = mongoClientInstance.db(env.DATABASE_NAME)
}

// Gộp các thay đổi liên quan đến thứ tự và bản ghi trong cùng một giao dịch.
export const WITH_TRANSACTION = (callback) => mongoClientInstance.withSession(
  (session) => session.withTransaction(() => callback(session))
)

// Đóng kết nối MongoDB và xóa tham chiếu đến cơ sở dữ liệu.
export const CLOSE_DB = async () => {
  await mongoClientInstance.close()
  trelloDatabaseInstance = null
}

// Lấy cơ sở dữ liệu khi kết nối còn mở.
export const GET_DB = () => {
  if (!trelloDatabaseInstance) {
    throw new Error('Database not connected')
  }
  return trelloDatabaseInstance
}
