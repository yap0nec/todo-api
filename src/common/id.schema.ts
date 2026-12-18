import { z } from 'zod';

// Верхня межа - максимум типу integer у PostgreSQL
export const idSchema = z.coerce.number().int().positive().max(2_147_483_647);
