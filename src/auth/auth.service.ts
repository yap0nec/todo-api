import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Prisma, Role, User } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './auth.schemas.js';
import { AuthResponse } from './auth.responses.js';

export const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TTL_MINUTES = 10;
const RESET_MAX_ATTEMPTS = 5;
export const DEFAULT_LIST_NAME = 'Мої задачі';

export interface AccessPayload {
  sub: number;
  email: string;
  role: Role;
}

export interface Session extends AuthResponse {
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  // Хеш випадкового пароля. З ним звіряємо, коли користувача немає,
  // щоб за часом відповіді не можна було вгадати зареєстровані email
  private readonly dummyHash = argon2.hash(randomBytes(16).toString('hex'));

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
  ) {}

  async register({ email, password }: RegisterDto): Promise<Session> {
    const passwordHash = await argon2.hash(password);
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          lists: { create: { name: DEFAULT_LIST_NAME } },
        },
      });
      return await this.createSession(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Цей email уже зареєстровано');
      }
      throw error;
    }
  }

  async login({ email, password }: LoginDto): Promise<Session> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = await argon2.verify(
      user?.passwordHash ?? (await this.dummyHash),
      password,
    );
    if (!user || !valid) {
      throw new UnauthorizedException('Неправильний email або пароль');
    }
    return this.createSession(user);
  }

  // Ротація: кожен refresh token працює один раз і замінюється новим
  async refresh(token: string | undefined): Promise<Session> {
    const tokenHash = hashToken(token ?? '');
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!stored || stored.expiresAt <= new Date()) {
      throw new UnauthorizedException('Сесію завершено, увійдіть знову');
    }

    // Умова revokedAt: null гарантує, що з двох одночасних запитів успішний один
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      // Токен уже використано: можливо, його вкрали. Закриваємо всю сесію
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Сесію завершено, увійдіть знову');
    }
    return this.createSession(stored.user, stored.familyId);
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  async changePassword(
    userId: number,
    { currentPassword, newPassword }: ChangePasswordDto,
  ): Promise<Session> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new BadRequestException('Поточний пароль неправильний');
    }
    const passwordHash = await argon2.hash(newPassword);
    // Решта пристроїв виходить із системи, а поточний отримує нову сесію
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
    ]);
    return this.createSession(user);
  }

  // Відповідь однакова незалежно від того, чи існує користувач
  async forgotPassword(email: string) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeHash = await argon2.hash(code);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return;

    const data = {
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000),
    };
    await this.prisma.passwordResetCode.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });

    // Не чекаємо на пошту, щоб час відповіді не видавав існування email
    this.mail
      .send(
        email,
        'Код для відновлення пароля',
        `Ваш код: ${code}\nВін дійсний ${RESET_TTL_MINUTES} хвилин.`,
      )
      .catch((error: unknown) =>
        this.logger.error('Не вдалося надіслати лист', error),
      );
  }

  async resetPassword({ email, code, newPassword }: ResetPasswordDto) {
    const invalid = () =>
      new BadRequestException('Код неправильний або прострочений');

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { resetCode: true },
    });
    if (!user?.resetCode) throw invalid();

    // Спробу зараховуємо до перевірки, щоб паралельні запити не обійшли ліміт
    const { codeHash } = user.resetCode;
    const { count } = await this.prisma.passwordResetCode.updateMany({
      where: {
        userId: user.id,
        codeHash,
        attempts: { lt: RESET_MAX_ATTEMPTS },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    if (count === 0 || !(await argon2.verify(codeHash, code))) throw invalid();

    const passwordHash = await argon2.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.passwordResetCode.deleteMany({
        where: { userId: user.id, codeHash },
      });
      if (used.count === 0) throw invalid();
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.refreshToken.deleteMany({ where: { userId: user.id } });
    });
  }

  private async createSession(
    user: User,
    familyId: string = randomUUID(),
  ): Promise<Session> {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(refreshToken),
        familyId,
        userId: user.id,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });
    const { id, email, role } = user;
    const payload: AccessPayload = { sub: id, email, role };
    return {
      accessToken: await this.jwt.signAsync(payload),
      refreshToken,
      user: { id, email, role },
    };
  }

  private async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

// Токен має 256 випадкових бітів, тому достатньо швидкого SHA-256
function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
