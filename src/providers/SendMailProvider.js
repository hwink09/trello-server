import nodemailer from "nodemailer";
import { env } from "~/config/environment";

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  auth: {
    user: env.EMAIL_USER,
    pass: env.EMAIL_APP_PASSWORD,
  },
  // Thêm timeout để tránh pending lâu
  connectionTimeout: 5000, // 5 giây
  greetingTimeout: 5000,
  socketTimeout: 10000, // 10 giây
});

const sendMail = async (to, subject, html) => {
  const info = await transporter.sendMail({
    from: `"Trello Clone " <${env.EMAIL_USER}>`,
    to,
    subject,
    html,
  });
  return info;
};

export const sendMailProvider = {
  sendMail,
};
