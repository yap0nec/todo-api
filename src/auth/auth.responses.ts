import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../generated/prisma/client.js';

export class UserResponse {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'user@example.com' })
  email: string;

  @ApiProperty({ enum: Role })
  role: Role;
}

export class AuthResponse {
  @ApiProperty({ description: 'JWT, дійсний 15 хвилин' })
  accessToken: string;

  @ApiProperty({ type: UserResponse })
  user: UserResponse;
}
