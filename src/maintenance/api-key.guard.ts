import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Env } from '../config/env.js';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext) {
    const key = context
      .switchToHttp()
      .getRequest<Request>()
      .header('x-api-key');
    const expected = this.config.get('API_KEY', { infer: true });
    if (!key || !timingSafeEqual(sha256(key), sha256(expected))) {
      throw new UnauthorizedException('Неправильний API-ключ');
    }
    return true;
  }
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest();
}
