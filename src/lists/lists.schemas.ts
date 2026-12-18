import { z } from 'zod';

export const listSchema = z.object({ name: z.string().trim().min(1).max(100) });

export type ListDto = z.infer<typeof listSchema>;
