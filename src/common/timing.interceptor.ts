import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { finalize } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler) {
    const { method, path } = context.switchToHttp().getRequest<Request>();
    const start = performance.now();

    // finalize спрацьовує і після успіху, і після помилки
    return next.handle().pipe(
      finalize(() => {
        const ms = (performance.now() - start).toFixed(1);
        this.logger.log(`${method} ${path} - ${ms} мс`);
      }),
    );
  }
}
