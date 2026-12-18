import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { TodoResponse } from './todos.responses.js';

const TTL_MS = 60_000;

// Кеш GET /todos/:id. Ключ містить userId, щоб не віддати чужу задачу
@Injectable()
export class TodoCacheService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  get(userId: number, id: number) {
    return this.cache.get<TodoResponse>(this.key(userId, id));
  }

  async set(userId: number, todo: TodoResponse) {
    await this.cache.set(this.key(userId, todo.id), todo, TTL_MS);
  }

  async invalidate(todos: { userId: number; id: number }[]) {
    await Promise.all(
      todos.map(({ userId, id }) => this.cache.del(this.key(userId, id))),
    );
  }

  private key(userId: number, id: number) {
    return `todo:${userId}:${id}`;
  }
}
