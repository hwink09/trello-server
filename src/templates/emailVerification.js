import escape from 'lodash/escape.js'

export const emailVerificationTemplate = ({ username, email, verificationLink }) => {
  const safeUsername = escape(username)
  const safeEmail = escape(email)
  const safeVerificationLink = escape(verificationLink)
  const year = new Date().getFullYear()

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Verify your email | Hwink Trello</title>
</head>
<body style="margin:0; padding:0; background-color:#F1F5F9;">
  <div aria-hidden="true" style="display:none; mso-hide:all; max-height:0; max-width:0; overflow:hidden; opacity:0; font-size:1px; line-height:1px;">
    Confirm your email address to activate your Hwink Trello account.
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#F1F5F9">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <!--[if mso]>
        <table role="presentation" width="560" align="center" cellspacing="0" cellpadding="0" border="0">
          <tr><td>
        <![endif]-->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px; table-layout:fixed;">
          <tr>
            <td style="padding:0 0 16px; font-family:Arial, Helvetica, sans-serif; font-size:20px; line-height:26px; font-weight:bold; color:#0F172A;">
              <span style="border-bottom:3px solid #0EA5E9;">Hwink Trello</span>
            </td>
          </tr>
          <tr>
            <td bgcolor="#FFFFFF" style="padding:32px 24px; border:1px solid #E2E8F0; border-radius:12px; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:24px; color:#475569;">
              <h1 style="margin:0 0 8px; font-size:28px; line-height:34px; color:#0F172A;">Verify your email</h1>
              <p style="margin:0 0 24px; color:#64748B;">One last step to get started.</p>

              <p style="margin:0 0 12px; word-wrap:break-word; overflow-wrap:anywhere;">Hi <strong style="color:#0F172A;">${safeUsername}</strong>,</p>
              <p style="margin:0 0 12px;">Welcome to Hwink Trello! You're one step closer to organizing your projects, collaborating with your team, and getting things done.</p>
              <p style="margin:0 0 24px;">Confirm your email address to activate your account. This link expires in 24 hours.</p>

              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" bgcolor="#0284C7" style="background-color:#0284C7; border-radius:8px; mso-padding-alt:12px 20px;">
                    <a href="${safeVerificationLink}" style="display:inline-block; padding:12px 20px; mso-padding-alt:0; font-family:Arial, Helvetica, sans-serif; font-size:19px; line-height:24px; font-weight:bold; color:#FFFFFF; text-decoration:none;">Verify email address</a>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed; margin-top:24px;">
                <tr>
                  <td bgcolor="#F1F5F9" style="padding:12px 16px; border:1px solid #E2E8F0; border-radius:8px; font-family:Arial, Helvetica, sans-serif; font-size:14px; line-height:21px; color:#475569; word-wrap:break-word; overflow-wrap:anywhere;">
                    <strong style="color:#0F172A;">Registered email address</strong><br>
                    ${safeEmail}
                  </td>
                </tr>
              </table>

              <p style="margin:24px 0 6px; font-size:14px; line-height:21px;">If the button doesn't work, copy and paste the following link into your browser.</p>
              <p style="margin:0 0 24px; font-size:14px; line-height:21px; word-wrap:break-word; word-break:break-all; overflow-wrap:anywhere;">
                <a href="${safeVerificationLink}" style="color:#0369A1; text-decoration:underline; word-wrap:break-word; word-break:break-all; overflow-wrap:anywhere;">${safeVerificationLink}</a>
              </p>

              <p style="margin:0 0 20px; padding-top:20px; border-top:1px solid #E2E8F0; font-size:14px; line-height:21px; color:#64748B;">Didn't create an account? You can safely ignore this email. No further action is required.</p>
              <p style="margin:0;">See you on the board,<br><strong style="color:#0F172A;">The Hwink Trello Team</strong></p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 0 0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:20px; color:#64748B;">
              <p style="margin:0 0 4px; font-weight:bold; color:#475569;">Organize. Collaborate. Achieve.</p>
              <p style="margin:0;">&copy; ${year} Hwink Trello. All rights reserved.</p>
              <p style="margin:0;">This is an automated email.</p>
            </td>
          </tr>
        </table>
        <!--[if mso]>
          </td></tr>
        </table>
        <![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`
}
