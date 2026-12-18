import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { z } from 'zod';

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type PaginationParams = z.infer<typeof paginationSchema>;

export function parsePagination(query: unknown): PaginationParams {
  const result = paginationSchema.safeParse(query);
  if (!result.success) {
    throw new BadRequestException({
      message: 'Некоректні параметри пагінації',
      details: result.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    });
  }
  return result.data;
}

const PaginationParam = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    parsePagination(context.switchToHttp().getRequest<Request>().query),
);

// Бере page і limit із запиту та одразу описує їх у Swagger
export function Pagination(): ParameterDecorator {
  return (target, key, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, key!)!;
    ApiQuery({
      name: 'page',
      required: false,
      schema: { type: 'integer', minimum: 1, default: 1 },
    })(target, key!, descriptor);
    ApiQuery({
      name: 'limit',
      required: false,
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
    })(target, key!, descriptor);
    PaginationParam()(target, key, index);
  };
}
