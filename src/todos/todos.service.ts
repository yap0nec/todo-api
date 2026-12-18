import { Injectable } from '@nestjs/common';
import { DEFAULT_LIST_NAME } from '../auth/auth.service.js';
import { PaginationParams } from '../common/pagination.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TodoCacheService } from './todo-cache.service.js';
import { TodoPageResponse, TodoResponse } from './todos.responses.js';
import { CreateTodoDto, TodoStatus, UpdateTodoDto } from './todos.schemas.js';

const omit = { userId: true } as const;

// Кожен запит містить userId, тому чужа задача поводиться як неіснуюча:
// Prisma кидає P2025, а AllExceptionsFilter перетворює його на 404
@Injectable()
export class TodosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: TodoCacheService,
  ) {}

  async findAll(
    userId: number,
    { page, limit }: PaginationParams,
    status: TodoStatus,
    listId?: number,
  ): Promise<TodoPageResponse> {
    const where = {
      userId,
      listId,
      done: status === 'all' ? undefined : status === 'done',
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.todo.findMany({
        where,
        omit,
        orderBy: { id: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.todo.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async findOne(userId: number, id: number): Promise<TodoResponse> {
    const cached = await this.cache.get(userId, id);
    if (cached) return cached;

    const todo = await this.prisma.todo.findUniqueOrThrow({
      where: { id, userId },
      omit,
    });
    await this.cache.set(userId, todo);
    return todo;
  }

  async create(userId: number, dto: CreateTodoDto): Promise<TodoResponse> {
    const listId = await this.resolveListId(userId, dto.listId);
    return this.prisma.todo.create({
      data: { text: dto.text, listId, userId },
      omit,
    });
  }

  async update(
    userId: number,
    id: number,
    dto: UpdateTodoDto,
  ): Promise<TodoResponse> {
    if (dto.listId !== undefined) await this.checkList(userId, dto.listId);

    const todo = await this.prisma.$transaction(async (tx) => {
      const current = await tx.todo.findUniqueOrThrow({
        where: { id, userId },
      });
      // Дата виконання змінюється лише разом зі станом
      const completedAt =
        dto.done === undefined || dto.done === current.done
          ? undefined
          : dto.done
            ? new Date()
            : null;
      return tx.todo.update({
        where: { id, userId },
        data: { ...dto, completedAt },
        omit,
      });
    });
    await this.cache.invalidate([{ userId, id }]);
    return todo;
  }

  async remove(userId: number, id: number) {
    await this.prisma.todo.delete({ where: { id, userId } });
    await this.cache.invalidate([{ userId, id }]);
  }

  private async resolveListId(userId: number, listId?: number) {
    if (listId !== undefined) {
      await this.checkList(userId, listId);
      return listId;
    }
    const list =
      (await this.prisma.list.findFirst({
        where: { userId },
        orderBy: { id: 'asc' },
      })) ??
      (await this.prisma.list.create({
        data: { userId, name: DEFAULT_LIST_NAME },
      }));
    return list.id;
  }

  // Задачу можна покласти лише у власний список
  private async checkList(userId: number, listId: number) {
    await this.prisma.list.findUniqueOrThrow({ where: { id: listId, userId } });
  }
}
