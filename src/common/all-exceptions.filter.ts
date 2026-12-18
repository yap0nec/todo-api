import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';

// Єдиний формат усіх помилок API
export class ErrorResponse {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiProperty({ example: 'Запис не знайдено' })
  message: string;

  @ApiPropertyOptional({ type: [String], example: ['text: Too small'] })
  details?: string[];

  @ApiProperty({ example: '/api/v1/todos/999' })
  path: string;

  @ApiProperty({ example: '2026-12-18T15:00:00.000Z' })
  timestamp: string;
}

type ErrorInfo = Pick<ErrorResponse, 'statusCode' | 'message' | 'details'>;

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const info = this.describe(exception);

    if (info.statusCode >= 500) {
      this.logger.error(
        `${request.method} ${request.path}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorResponse = {
      ...info,
      path: request.originalUrl.split('?')[0],
      timestamp: new Date().toISOString(),
    };
    response.status(info.statusCode).json(body);
  }

  private describe(exception: unknown): ErrorInfo {
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const details =
        typeof body === 'object' && 'details' in body
          ? (body.details as string[])
          : undefined;
      return {
        statusCode: exception.getStatus(),
        message: exception.message,
        details,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2025':
          return {
            statusCode: HttpStatus.NOT_FOUND,
            message: 'Запис не знайдено',
          };
        case 'P2002':
          return {
            statusCode: HttpStatus.CONFLICT,
            message: 'Такий запис уже існує',
          };
      }
    }

    // Подробиці внутрішньої помилки є лише в журналі, клієнту їх не показуємо
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Внутрішня помилка сервера',
    };
  }
}
