import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
    restoreMocks: true,
    env: {
      DOTENV_CONFIG_PATH: '.env.vitest.local',
      MONGODB_URI: 'mongodb://127.0.0.1:1',
      BUILD_MODE: 'dev',
      WEBSITE_DOMAIN_DEV: 'http://localhost:5173',
      GOOGLE_CLIENT_ID: 'disposable-google-test-client',
      GOOGLE_CLIENT_SECRET: 'disposable-google-test-secret',
      GOOGLE_REFRESH_TOKEN: 'disposable-google-test-refresh',
      EMAIL_USER: 'fixture@example.test',
      CLOUDINARY_CLOUD_NAME: 'fixture',
      CLOUDINARY_API_KEY: 'disposable-cloudinary-test-key',
      CLOUDINARY_API_SECRET: 'disposable-cloudinary-test-secret',
      ACCESS_TOKEN_SECRET_SIGNATURE: 'disposable-access-test-key',
      REFRESH_TOKEN_SECRET_SIGNATURE: 'disposable-refresh-test-key',
      ACCESS_TOKEN_LIFE: '15m',
      REFRESH_TOKEN_LIFE: '7d'
    },
    coverage: { include: ['src/**/*.js'] }
  }
})
