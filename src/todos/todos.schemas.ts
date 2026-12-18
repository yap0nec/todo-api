import { z } from 'zod';
import { idSchema } from '../common/id.schema.js';

const text = z.string().trim().min(1).max(500);

export const createTodoSchema = z.object({
  text,
  listId: idSchema
    .optional()
    .describe('Якщо не вказано, задача потрапляє у перший список користувача'),
});

export const updateTodoSchema = z
  .object({ text, done: z.boolean(), listId: idSchema })
  .partial()
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Вкажіть хоча б одне поле',
  });

export const todoStatusSchema = z
  .enum(['all', 'active', 'done'])
  .default('all');

export type CreateTodoDto = z.infer<typeof createTodoSchema>;
export type UpdateTodoDto = z.infer<typeof updateTodoSchema>;
export type TodoStatus = z.infer<typeof todoStatusSchema>;
