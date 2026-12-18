import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { ErrorResponse } from '../common/all-exceptions.filter.js';
import { idSchema } from '../common/id.schema.js';
import { Pagination } from '../common/pagination.decorator.js';
import type { PaginationParams } from '../common/pagination.decorator.js';
import { TodoPageResponse, TodoResponse } from './todos.responses.js';
import {
  createTodoSchema,
  todoStatusSchema,
  updateTodoSchema,
} from './todos.schemas.js';
import type {
  CreateTodoDto,
  TodoStatus,
  UpdateTodoDto,
} from './todos.schemas.js';
import { TodosService } from './todos.service.js';

@ApiTags('todos')
@ApiBearerAuth()
@Controller('todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['all', 'active', 'done'],
  })
  @ApiQuery({ name: 'listId', required: false, type: Number })
  @ApiOkResponse({ type: TodoPageResponse })
  findAll(
    @CurrentUser() user: AuthUser,
    @Pagination() pagination: PaginationParams,
    @Query('status', { schema: todoStatusSchema }) status: TodoStatus,
    @Query('listId', { schema: idSchema.optional() }) listId?: number,
  ) {
    return this.todos.findAll(user.id, pagination, status, listId);
  }

  @Get(':id')
  @ApiOkResponse({ type: TodoResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: number,
  ) {
    return this.todos.findOne(user.id, id);
  }

  @Post()
  @ApiCreatedResponse({ type: TodoResponse })
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createTodoSchema }) dto: CreateTodoDto,
  ) {
    return this.todos.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOkResponse({ type: TodoResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: number,
    @Body({ schema: updateTodoSchema }) dto: UpdateTodoDto,
  ) {
    return this.todos.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponse })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: number,
  ) {
    return this.todos.remove(user.id, id);
  }
}
