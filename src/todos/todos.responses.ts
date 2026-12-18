import { ApiProperty } from '@nestjs/swagger';

export class TodoResponse {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Здати лабораторні' })
  text: string;

  @ApiProperty()
  done: boolean;

  @ApiProperty({ type: Date, nullable: true })
  completedAt: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ example: 1 })
  listId: number;
}

export class TodoPageResponse {
  @ApiProperty({ type: [TodoResponse] })
  data: TodoResponse[];

  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;
}
