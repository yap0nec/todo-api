import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TodoCacheService } from '../todos/todo-cache.service.js';
import { ListResponse } from './lists.responses.js';
import { ListDto } from './lists.schemas.js';

const omit = { userId: true } as const;

@Injectable()
export class ListsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly todoCache: TodoCacheService,
  ) {}

  findAll(userId: number): Promise<ListResponse[]> {
    return this.prisma.list.findMany({
      where: { userId },
      omit,
      orderBy: { id: 'asc' },
    });
  }

  create(userId: number, dto: ListDto): Promise<ListResponse> {
    return this.prisma.list.create({ data: { ...dto, userId }, omit });
  }

  update(userId: number, id: number, dto: ListDto): Promise<ListResponse> {
    return this.prisma.list.update({ where: { id, userId }, data: dto, omit });
  }

  // Разом зі списком база видаляє і його задачі, тому чистимо їхній кеш
  async remove(userId: number, id: number) {
    const { todos } = await this.prisma.list.delete({
      where: { id, userId },
      select: { todos: { select: { id: true, userId: true } } },
    });
    await this.todoCache.invalidate(todos);
  }
}
