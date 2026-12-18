import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { ErrorResponse } from '../common/all-exceptions.filter.js';
import { idSchema } from '../common/id.schema.js';
import { ListResponse } from './lists.responses.js';
import { listSchema } from './lists.schemas.js';
import type { ListDto } from './lists.schemas.js';
import { ListsService } from './lists.service.js';

@ApiTags('lists')
@ApiBearerAuth()
@Controller('lists')
export class ListsController {
  constructor(private readonly lists: ListsService) {}

  @Get()
  @ApiOkResponse({ type: [ListResponse] })
  findAll(@CurrentUser() user: AuthUser) {
    return this.lists.findAll(user.id);
  }

  @Post()
  @ApiCreatedResponse({ type: ListResponse })
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: listSchema }) dto: ListDto,
  ) {
    return this.lists.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOkResponse({ type: ListResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: number,
    @Body({ schema: listSchema }) dto: ListDto,
  ) {
    return this.lists.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Видалити список разом із задачами' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponse })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: number,
  ) {
    return this.lists.remove(user.id, id);
  }
}
