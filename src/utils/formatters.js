import lodash from 'lodash'

// Simple method to Convert a String to Slug
export const slugify = (val) => {
  if (!val) {
    return ''
  }
  return String(val)
    .normalize('NFKD') // split accented characters into their base characters and diacritical marks
    .replace(/[\u0300-\u036f]/g, '') // remove all the accents, which happen to be all in the \u03xx UNICODE block.
    .trim() // trim leading or trailing whitespace
    .toLowerCase() // convert to lowercase
    .replace(/[^a-z0-9 -]/g, '') // remove non-alphanumeric characters
    .replace(/\s+/g, '-') // replace spaces with hyphens
    .replace(/-+/g, '-') // remove consecutive hyphens
}

// Lấy một vài dữ liệu cụ thể trong user để tránh trả về những dữ liệu nhạy cảm như hash password
export const pickUser = (user) => {
  if (!user) {
    return {}
  }
  return lodash.pick(user, [
    '_id',
    'email',
    'username',
    'displayName',
    'avatar',
    'role',
    'isActive',
    'createdAt',
    'updatedAt'
  ])
}
