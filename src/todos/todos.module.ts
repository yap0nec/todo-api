import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { TodoCacheService } from './todo-cache.service.js';
import { TodosController } from './todos.controller.js';
import { TodosService } from './todos.service.js';

@Module({
  imports: [CacheModule.register()],
  controllers: [TodosController],
  providers: [TodosService, TodoCacheService],
  exports: [TodoCacheService],
})
export class TodosModule {}
