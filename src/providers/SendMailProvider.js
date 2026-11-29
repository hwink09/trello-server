import nodemailer from 'nodemailer'

import { env } from '#src/config/environment.js'

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: env.EMAIL_USER,
    pass: env.EMAIL_APP_PASSWORD
  }
})

const sendMail = async (to, subject, html) => {
  const info = await transporter.sendMail({
    from: `"Trello Clone " <${env.EMAIL_USER}>`,
    to,
    subject,
    html
  })
  return info
}

export const sendMailProvider = {
  sendMail
}
