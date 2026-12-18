import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { Env } from '../config/env.js';
import { AuthResponse, UserResponse } from './auth.responses.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.schemas.js';
import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './auth.schemas.js';
import { AuthService, REFRESH_TTL_MS, Session } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import type { AuthUser } from './current-user.decorator.js';
import { Public } from './public.decorator.js';

const REFRESH_COOKIE = 'refresh_token';

// Суворіший ліміт проти підбору паролів і кодів
const AuthThrottle = () => Throttle({ default: { limit: 10, ttl: 60_000 } });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    this.cookieOptions = {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
      path: '/api/v1/auth',
    };
  }

  @Public()
  @AuthThrottle()
  @Post('register')
  @ApiCreatedResponse({ type: AuthResponse })
  async register(
    @Body({ schema: registerSchema }) dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.register(dto), res);
  }

  @Public()
  @AuthThrottle()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: AuthResponse })
  async login(
    @Body({ schema: loginSchema }) dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.login(dto), res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiOperation({
    summary: 'Новий access token за refresh cookie (з ротацією)',
  })
  @ApiOkResponse({ type: AuthResponse })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.refresh(readCookie(req)), res);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readCookie(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ type: UserResponse })
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @AuthThrottle()
  @Patch('password')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Зміна пароля; інші сесії завершуються' })
  @ApiOkResponse({ type: AuthResponse })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body({ schema: changePasswordSchema }) dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.changePassword(user.id, dto), res);
  }

  @Public()
  @AuthThrottle()
  @Post('forgot')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Надіслати код на email; відповідь завжди однакова',
  })
  @ApiNoContentResponse()
  async forgot(@Body({ schema: forgotPasswordSchema }) dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
  }

  @Public()
  @AuthThrottle()
  @Post('reset')
  @HttpCode(204)
  @ApiOperation({ summary: 'Новий пароль за кодом із листа' })
  @ApiNoContentResponse()
  async reset(@Body({ schema: resetPasswordSchema }) dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto);
  }

  // Refresh token іде лише в httpOnly cookie, у тілі відповіді його немає
  private respond(session: Session, res: Response): AuthResponse {
    const { refreshToken, ...body } = session;
    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...this.cookieOptions,
      maxAge: REFRESH_TTL_MS,
    });
    return body;
  }
}

function readCookie(req: Request): string | undefined {
  const value: unknown = (req.cookies as Record<string, unknown>)[
    REFRESH_COOKIE
  ];
  return typeof value === 'string' ? value : undefined;
}
