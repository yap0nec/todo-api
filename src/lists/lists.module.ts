import { Module } from '@nestjs/common';
import { TodosModule } from '../todos/todos.module.js';
import { ListsController } from './lists.controller.js';
import { ListsService } from './lists.service.js';

@Module({
  imports: [TodosModule],
  controllers: [ListsController],
  providers: [ListsService],
})
export class ListsModule {}
