import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_KEY: z.string().min(16),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
});

export type Env = z.infer<typeof envSchema>;

// Застосунок не запуститься, якщо змінні середовища некоректні
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(
      `Некоректні змінні середовища:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
