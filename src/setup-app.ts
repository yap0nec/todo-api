import {
  BadRequestException,
  INestApplication,
  StandardSchemaValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { Env } from './config/env.js';

// Спільні налаштування для main.ts та e2e-тестів
export function setupApp(app: INestApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({
    origin: config.get('CLIENT_ORIGIN', { infer: true }),
    credentials: true,
  });
  app.use(cookieParser());
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new BadRequestException({
          message: 'Некоректні дані',
          details: issues.map((issue) => {
            const path = issue.path
              ?.map((part) => (typeof part === 'object' ? part.key : part))
              .join('.');
            return path ? `${path}: ${issue.message}` : issue.message;
          }),
        }),
    }),
  );
  app.enableShutdownHooks();

  const document = new DocumentBuilder()
    .setTitle('todo-api')
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth('refresh_token', undefined, 'refresh_token')
    .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'api-key')
    .build();
  SwaggerModule.setup('api/docs', app, () =>
    SwaggerModule.createDocument(app, document),
  );
}
