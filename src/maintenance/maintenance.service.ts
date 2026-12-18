import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { TodoCacheService } from '../todos/todo-cache.service.js';

const KEEP_DONE_DAYS = 30;

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly todoCache: TodoCacheService,
  ) {}

  // Щоночі о 03:00
  @Cron('0 3 * * *')
  async cleanup() {
    const before = new Date(Date.now() - KEEP_DONE_DAYS * 24 * 60 * 60 * 1000);
    const where = { done: true, completedAt: { lt: before } };
    const old = await this.prisma.todo.findMany({
      where,
      select: { id: true, userId: true },
    });
    // Умову повторюємо: задачу могли щойно повернути в активні
    const { count } = await this.prisma.todo.deleteMany({
      where: { ...where, id: { in: old.map((todo) => todo.id) } },
    });
    await this.todoCache.invalidate(old);

    await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    this.logger.log(`Видалено старих виконаних задач: ${count}`);
    return { deletedTodos: count };
  }
}
