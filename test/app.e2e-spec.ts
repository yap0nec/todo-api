import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { MailService } from '../src/mail/mail.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const API = '/api/v1';
const PASSWORD = 'password-123';

describe('todo-api (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const mail = { send: vi.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    // Тести очищають базу, тому працюють лише з тестовою
    if (!process.env.DATABASE_URL?.endsWith('_test')) {
      throw new Error('DATABASE_URL має вказувати на тестову базу');
    }
    await prisma.user.deleteMany();
    mail.send.mockReset().mockResolvedValue(undefined);
  });

  afterAll(() => app?.close());

  const http = () => request(app.getHttpServer());

  async function register(email = 'user@example.com') {
    const res = await http()
      .post(`${API}/auth/register`)
      .send({ email, password: PASSWORD })
      .expect(201);
    return {
      auth: { Authorization: `Bearer ${res.body.accessToken as string}` },
      cookie: cookieOf(res),
    };
  }

  // "refresh_token=..." без атрибутів
  const cookieOf = (res: request.Response) =>
    res.get('Set-Cookie')![0].split(';')[0];

  const login = (password: string) =>
    http()
      .post(`${API}/auth/login`)
      .send({ email: 'user@example.com', password });

  const refresh = (cookie: string) =>
    http().post(`${API}/auth/refresh`).set('Cookie', cookie);

  describe('CRUD /todos', () => {
    it('створює, читає, змінює і видаляє задачу', async () => {
      const { auth } = await register();

      const created = await http()
        .post(`${API}/todos`)
        .set(auth)
        .send({ text: '  Купити каву ' })
        .expect(201);
      expect(created.body).toMatchObject({ text: 'Купити каву', done: false });
      expect(created.body).not.toHaveProperty('userId');
      const url = `${API}/todos/${created.body.id as number}`;

      await http().get(url).set(auth).expect(200, created.body);

      await http().patch(url).set(auth).send({ done: true }).expect(200);
      // Після PATCH кеш скинуто, тому GET бачить нове значення
      const updated = await http().get(url).set(auth).expect(200);
      expect(updated.body.done).toBe(true);
      expect(updated.body.completedAt).not.toBeNull();

      await http().delete(url).set(auth).expect(204);
      const missing = await http().get(url).set(auth).expect(404);
      expect(missing.body).toEqual({
        statusCode: 404,
        message: 'Запис не знайдено',
        path: url,
        timestamp: expect.any(String),
      });
      await http().delete(url).set(auth).expect(404);
    });

    it('підтримує пагінацію і фільтр за статусом', async () => {
      const { auth } = await register();
      for (const text of ['1', '2', '3']) {
        await http().post(`${API}/todos`).set(auth).send({ text });
      }
      const all = await http()
        .get(`${API}/todos?page=2&limit=2`)
        .set(auth)
        .expect(200);
      expect(all.body).toMatchObject({ total: 3, page: 2, limit: 2 });
      expect(all.body.data.map((t: { text: string }) => t.text)).toEqual(['3']);

      await http()
        .patch(`${API}/todos/${all.body.data[0].id as number}`)
        .set(auth)
        .send({ done: true });
      const active = await http().get(`${API}/todos?status=active`).set(auth);
      expect(active.body).toMatchObject({ total: 2, page: 1, limit: 10 });
      const done = await http().get(`${API}/todos?status=done`).set(auth);
      expect(done.body.total).toBe(1);
    });

    it('відхиляє некоректні дані з описом помилок', async () => {
      const { auth } = await register();
      const res = await http()
        .post(`${API}/todos`)
        .set(auth)
        .send({ text: '   ' })
        .expect(400);
      expect(res.body.details).toHaveLength(1);
      expect(res.body.details[0]).toMatch(/^text: /);

      const get = (path: string) => http().get(`${API}${path}`).set(auth);
      await get('/todos?limit=1000').expect(400);
      await get('/todos?page=0').expect(400);
      await get('/todos?status=unknown').expect(400);
      await get('/todos/abc').expect(400);
      await get('/todos/99999999999').expect(400);
      await http().patch(`${API}/todos/1`).set(auth).send({}).expect(400);
    });
  });

  it('користувач не бачить і не змінює чужих даних', async () => {
    const owner = await register('owner@example.com');
    const other = await register('other@example.com');
    const { body: todo } = await http()
      .post(`${API}/todos`)
      .set(owner.auth)
      .send({ text: 'Приватна' });
    const url = `${API}/todos/${todo.id as number}`;
    await http().get(url).set(owner.auth).expect(200); // тепер задача в кеші

    await http().get(url).set(other.auth).expect(404);
    await http().patch(url).set(other.auth).send({ done: true }).expect(404);
    await http().delete(url).set(other.auth).expect(404);
    await http()
      .post(`${API}/todos`)
      .set(other.auth)
      .send({ text: 'Чужий список', listId: todo.listId })
      .expect(404);
    await http()
      .delete(`${API}/lists/${todo.listId as number}`)
      .set(other.auth)
      .expect(404);
    const list = await http().get(`${API}/todos`).set(other.auth).expect(200);
    expect(list.body.total).toBe(0);
  });

  it('разом зі списком зникають його задачі, також із кешу', async () => {
    const { auth } = await register();
    const { body: list } = await http()
      .post(`${API}/lists`)
      .set(auth)
      .send({ name: 'Робота' })
      .expect(201);
    const { body: todo } = await http()
      .post(`${API}/todos`)
      .set(auth)
      .send({ text: 'Звіт', listId: list.id })
      .expect(201);
    const url = `${API}/todos/${todo.id as number}`;
    await http().get(url).set(auth).expect(200);

    await http()
      .delete(`${API}/lists/${list.id as number}`)
      .set(auth)
      .expect(204);
    await http().get(url).set(auth).expect(404);
  });

  describe('авторизація', () => {
    it('без токена повертає 401', async () => {
      await http().get(`${API}/todos`).expect(401);
      await http()
        .get(`${API}/todos`)
        .set('Authorization', 'Bearer wrong')
        .expect(401);
    });

    it('не показує refresh token у тілі та зберігає лише хеші', async () => {
      const res = await http()
        .post(`${API}/auth/register`)
        .send({ email: 'User@Example.com', password: PASSWORD })
        .expect(201);
      expect(Object.keys(res.body)).toEqual(['accessToken', 'user']);
      expect(res.get('Set-Cookie')![0]).toContain('HttpOnly');

      const user = await prisma.user.findUniqueOrThrow({
        where: { email: 'user@example.com' },
        include: { refreshTokens: true },
      });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(cookieOf(res)).not.toContain(user.refreshTokens[0].tokenHash);
    });

    it('відхиляє повторний email і неправильний пароль', async () => {
      await register();
      await http()
        .post(`${API}/auth/register`)
        .send({ email: 'user@example.com', password: PASSWORD })
        .expect(409);
      await login('wrong-password').expect(401);
      await login(PASSWORD).expect(200);
    });

    it('після ротації старий refresh token закриває всю сесію', async () => {
      const { cookie: first } = await register();
      const second = cookieOf(await refresh(first).expect(200));
      expect(second).not.toBe(first);

      await refresh(first).expect(401);
      await refresh(second).expect(401);
    });

    it('після logout refresh token не працює', async () => {
      const { cookie } = await register();
      await http().post(`${API}/auth/logout`).set('Cookie', cookie).expect(204);
      await refresh(cookie).expect(401);
    });

    it('зміна пароля завершує інші сесії', async () => {
      const { auth, cookie } = await register();
      const change = (currentPassword: string) =>
        http()
          .patch(`${API}/auth/password`)
          .set(auth)
          .send({ currentPassword, newPassword: 'new-password-1' });

      await change('wrong-password').expect(400);
      const changed = await change(PASSWORD).expect(200);

      await refresh(cookie).expect(401);
      await refresh(cookieOf(changed)).expect(200);
      await login(PASSWORD).expect(401);
      await login('new-password-1').expect(200);
    });
  });

  describe('відновлення пароля', () => {
    const email = 'user@example.com';
    const reset = (code: string) =>
      http()
        .post(`${API}/auth/reset`)
        .send({ email, code, newPassword: 'new-password-1' });

    async function requestCode() {
      await http().post(`${API}/auth/forgot`).send({ email }).expect(204);
      const text = mail.send.mock.lastCall![2] as string;
      return text.match(/\d{6}/)![0];
    }

    const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

    it('змінює пароль за кодом, і код діє один раз', async () => {
      const { cookie } = await register();
      const code = await requestCode();

      await reset(wrong(code)).expect(400);
      await reset(code).expect(204);
      await reset(code).expect(400);

      await refresh(cookie).expect(401);
      await login('new-password-1').expect(200);
    });

    it('після 5 невдалих спроб не приймає навіть правильний код', async () => {
      await register();
      const code = await requestCode();
      for (let i = 0; i < 5; i++) await reset(wrong(code)).expect(400);
      await reset(code).expect(400);
    });

    it('не приймає прострочений код', async () => {
      await register();
      const code = await requestCode();
      await prisma.passwordResetCode.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await reset(code).expect(400);
    });

    it('не видає, що користувача не існує', async () => {
      await http()
        .post(`${API}/auth/forgot`)
        .send({ email: 'nobody@example.com' })
        .expect(204);
      expect(mail.send).not.toHaveBeenCalled();
    });
  });

  it('очищення видаляє лише задачі, виконані понад 30 днів тому', async () => {
    const { auth } = await register();
    const list = await prisma.list.findFirstOrThrow();
    const base = { listId: list.id, userId: list.userId };
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
    await prisma.todo.createMany({
      data: [
        { ...base, text: 'стара', done: true, completedAt: daysAgo(31) },
        { ...base, text: 'свіжа', done: true, completedAt: daysAgo(29) },
        { ...base, text: 'активна', createdAt: daysAgo(90) },
      ],
    });

    const cleanup = () => http().post(`${API}/maintenance/cleanup`);
    await cleanup().expect(401);
    await cleanup().set(auth).expect(401);
    await cleanup()
      .set('x-api-key', process.env.API_KEY!)
      .expect(200, { deletedTodos: 1 });

    const res = await http().get(`${API}/todos`).set(auth);
    expect(res.body.data.map((t: { text: string }) => t.text)).toEqual([
      'свіжа',
      'активна',
    ]);
  });

  it('публікує документацію Swagger', async () => {
    await http().get('/api/docs').expect(200);
    const { body } = await http().get('/api/docs-json').expect(200);
    const params = body.paths['/api/v1/todos'].get.parameters as {
      name: string;
      required: boolean;
    }[];
    expect(params.every((p) => !p.required)).toBe(true);
    expect(params.map((p) => p.name).sort()).toEqual([
      'limit',
      'listId',
      'page',
      'status',
    ]);
    expect(
      body.paths['/api/v1/todos'].post.requestBody.content['application/json']
        .schema,
    ).toBeDefined();
  });
});
