import { env } from '#src/config/environment.js'

// Những domain được phép truy cập tới tài nguyên của Server
export const WHITELIST_DOMAINS = [
  'http://localhost:5173',
  'https://trello-web-three-gamma.vercel.app'
]

export const BOARD_TYPES = {
  PUBLIC: 'public',
  PRIVATE: 'private'
}

export const USER_ROLES = {
  CLIENT: 'client',
  ADMIN: 'admin'
}

export const WEBSITE_DOMAIN =
  env.BUILD_MODE === 'production'
    ? env.WEBSITE_DOMAIN_PRODUCTION
    : env.WEBSITE_DOMAIN_DEV

export const EMAIL_VERIFICATION = {
  TOKEN_TTL_MS: 24 * 60 * 60 * 1000,
  RESEND_COOLDOWN_MS: 60 * 1000,
  RESEND_WINDOW_MS: 60 * 60 * 1000,
  MAX_RESENDS: 5,
  GMAIL_TIMEOUT_MS: 10_000
}

export const DEFAULT_PAGE = 1
export const DEFAULT_ITEMS_PER_PAGE = 12

export const INVITATION_TYPES = {
  BOARD_INVITATION: 'BOARD_INVITATION'
}

export const BOARD_INVITATION_STATUS = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED'
}

export const CARD_MEMBERS_ACTION = {
  ADD: 'ADD',
  REMOVE: 'REMOVE'
}
