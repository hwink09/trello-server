/* eslint-disable no-useless-catch */
import { StatusCodes } from "http-status-codes";
import { userModel } from "~/models/userModel";
import ApiError from "~/utils/ApiError";
import bcryptjs from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { pickUser } from "~/utils/formatters";
import { sendMailProvider } from "~/providers/SendMailProvider";
import { WEBSITE_DOMAIN } from "~/utils/constants";
import { env } from "~/config/environment";
import { JwtProvider } from "~/providers/JwtProvider";
import { CloudinaryProvider } from "~/providers/CloudinaryProvider";

const createNew = async (reqBody) => {
  try {
    // Kiểm tra xem email đã tồn tại hay chưa
    const existUser = await userModel.findOneByEmail(reqBody.email);
    if (existUser) {
      throw new ApiError(StatusCodes.CONFLICT, "Email already exist!");
    }
    // Tạo data để lwu vào DB
    const nameFromEmail = reqBody.email.split("@")[0];
    const newUser = {
      email: reqBody.email,
      password: bcryptjs.hashSync(reqBody.password, 8), // Tham số thứ 8 là độ phức tạp, càng cao băm càng lâu
      username: nameFromEmail,
      displayName: nameFromEmail, // mặc định giống username sau này có thể update
      verifyToken: uuidv4(),
    };

    // Thực hiện lưu vào DB
    const createdUser = await userModel.createNew(newUser);
    const getNewUser = await userModel.findOneById(createdUser.insertedId);

    // Gửi email cho người dùng xác thực tài khoản
    const verificationLink = `${WEBSITE_DOMAIN}/account/verification?token=${getNewUser.verifyToken}&email=${getNewUser.email}`;
    const customSubject = `Email verification for ${getNewUser.email}`;
    const htmlContent = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
              background-color: #f4f5f7;
              padding: 40px 0;
              color: #172b4d;">
    <div style="max-width: 520px;
                margin: 0 auto;
                background-color: #ffffff;
                border-radius: 8px;
                padding: 32px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.05);">

      <h2 style="margin-top: 0; margin-bottom: 16px;">
        Verify your email address
      </h2>

      <p style="margin-bottom: 16px;">
        Hi <strong>${getNewUser.displayName}</strong>,
      </p>

      <p style="margin-bottom: 24px;">
        Thanks for signing up for <strong>Hwinkdev Trello Clone</strong>.
        Please confirm your email address to activate your account.
      </p>

      <div style="text-align: center; margin: 32px 0;">
        <a href="${verificationLink}"
           style="background-color: #0052cc;
                  color: #ffffff;
                  padding: 12px 24px;
                  text-decoration: none;
                  border-radius: 6px;
                  font-weight: 600;
                  display: inline-block;">
          Verify Email
        </a>
      </div>

      <p style="font-size: 14px; color: #5e6c84;">
        Or copy and paste this link into your browser:
      </p>

      <p style="font-size: 14px; word-break: break-all; color: #0052cc;">
        ${verificationLink}
      </p>

      <hr style="border: none; border-top: 1px solid #e1e4e8; margin: 32px 0;" />

      <p style="font-size: 14px; color: #5e6c84; margin-bottom: 8px;">
        <strong>Email:</strong> ${getNewUser.email}
      </p>

      <p style="font-size: 14px; color: #5e6c84;">
        If you didn’t create an account, you can safely ignore this email.
      </p>

      <p style="margin-top: 32px;">
        Best regards,<br />
        <strong>Hwinkdev Team</strong>
      </p>
    </div>

    <p style="text-align: center;
              font-size: 12px;
              color: #97a0af;
              margin-top: 16px;">
      © ${new Date().getFullYear()} Hwinkdev. All rights reserved.
    </p>
  </div>
`;
    // Gửi email xác thực tới email người dùng (với error handling để tránh block request)
    try {
      await sendMailProvider.sendMail(
        getNewUser.email,
        customSubject,
        htmlContent,
      );
    } catch (emailError) {
      // Log lỗi email nhưng không làm fail request đăng ký
      console.error("Failed to send verification email:", emailError.message);
      // Có thể log vào file hoặc monitoring service
    }

    // return trả về dữ liệu cho phía controller
    return pickUser(getNewUser);
  } catch (error) {
    throw error;
  }
};

const verifyAccount = async (reqBody) => {
  try {
    // Query user trong DB
    const existUser = await userModel.findOneByEmail(reqBody.email);

    // Các bước kiểm tra cần thiết
    if (!existUser)
      throw new ApiError(StatusCodes.NOT_FOUND, "Account not found!");
    if (existUser.isActive)
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, "Account already active!");
    if (reqBody.token !== existUser.verifyToken)
      throw new ApiError(
        StatusCodes.NOT_ACCEPTABLE,
        "Verification token is invalid!",
      );

    // Nếu như mọi thứ ok thì update lại user để verify
    const updateData = {
      isActive: true,
      verifyToken: null,
    };
    // Thực hiện update thông tin user
    const updatedUser = await userModel.update(existUser._id, updateData);

    return pickUser(updatedUser);
  } catch (error) {
    throw error;
  }
};

const login = async (reqBody) => {
  try {
    // Query user trong DB
    const existUser = await userModel.findOneByEmail(reqBody.email);

    // Các bước kiểm tra cần thiết
    if (!existUser)
      throw new ApiError(StatusCodes.NOT_FOUND, "Account not found!");
    if (!existUser.isActive)
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, "Account is not active!");
    if (!bcryptjs.compareSync(reqBody.password, existUser.password)) {
      throw new ApiError(
        StatusCodes.NOT_ACCEPTABLE,
        "Your email or password is incorrect!",
      );
    }

    /**
     * Nếu mọi thứ ok thì bắt đầu tạo tokens đăng nhập để trả về cho phía FE
     */
    // Tạo thông tin để đính kèm trong JWT Token bao gồm _id và email của user
    const userInfo = {
      _id: existUser._id,
      email: existUser.email,
    };
    // Tạo ra 2 loại token, accessToken và refreshToken để trả về phía FE
    const accessToken = await JwtProvider.generateToken(
      userInfo,
      env.ACCESS_TOKEN_SECRET_SIGNATURE,
      env.ACCESS_TOKEN_LIFE,
    );

    const refreshToken = await JwtProvider.generateToken(
      userInfo,
      env.REFRESH_TOKEN_SECRET_SIGNATURE,
      env.REFRESH_TOKEN_LIFE,
    );
    // Trả về thông tin của user kèm theo 2 cái token vừa tạo ra
    return {
      accessToken,
      refreshToken,
      ...pickUser(existUser),
    };
  } catch (error) {
    throw error;
  }
};

const refreshToken = async (clientRefreshToken) => {
  try {
    // verify (giải mã) cái refresh token xem có hợp lệ không
    const refreshTokenDecoded = await JwtProvider.verifyToken(
      clientRefreshToken,
      env.REFRESH_TOKEN_SECRET_SIGNATURE,
    );

    // Vì chỉ lưu những thông tin unique và cố định user trong token rồi => có thể lấy luôn từ decoded ra, tiết kiệm query vào DB để lấy data mới
    const userInfo = {
      _id: refreshTokenDecoded._id,
      email: refreshTokenDecoded.email,
    };

    // Tạo accessToken mới
    const accessToken = await JwtProvider.generateToken(
      userInfo,
      env.ACCESS_TOKEN_SECRET_SIGNATURE,
      env.ACCESS_TOKEN_LIFE,
    );

    return { accessToken };
  } catch (error) {
    throw error;
  }
};

const update = async (userId, reqBody, userAvatarFile) => {
  try {
    // Query user trong DB và kiểm tra cho chắc chắn
    const existUser = await userModel.findOneById(userId);
    if (!existUser)
      throw new ApiError(StatusCodes.NOT_FOUND, "Account not found!");
    if (!existUser.isActive)
      throw new ApiError(StatusCodes.NOT_ACCEPTABLE, "Account is not active!");

    // Khởi tạo kết quả updated User ban đầu là empty
    let updatedUser = {};
    // Trường hợp change password
    if (reqBody.current_password && reqBody.new_password) {
      // Kiểm tra current_password có đúng không
      if (!bcryptjs.compareSync(reqBody.current_password, existUser.password)) {
        throw new ApiError(
          StatusCodes.NOT_ACCEPTABLE,
          "Your current password is incorrect!",
        );
      }
      // Nếu current_password đúng thì mới cho phép update
      updatedUser = await userModel.update(userId, {
        password: bcryptjs.hashSync(reqBody.new_password, 8),
      });
    } else if (userAvatarFile) {
      // Trường hợp update file lên Cloud Storage, cụ thể Cloudinary
      const uploadResult = await CloudinaryProvider.streamUpload(
        userAvatarFile.buffer,
        "avatar_users",
      );
      // Lưu lại URL (secure_url) trả về từ Cloudinary vào database
      updatedUser = await userModel.update(userId, {
        avatar: uploadResult.secure_url,
      });
    } else {
      // Trường hợp update thông tin đơn thuần
      updatedUser = await userModel.update(userId, reqBody);
    }
    return pickUser(updatedUser);
  } catch (error) {
    throw error;
  }
};

export const userService = {
  createNew,
  verifyAccount,
  login,
  refreshToken,
  update,
};
