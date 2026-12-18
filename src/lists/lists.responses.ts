import { ApiProperty } from '@nestjs/swagger';

export class ListResponse {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Мої задачі' })
  name: string;

  @ApiProperty()
  createdAt: Date;
}
