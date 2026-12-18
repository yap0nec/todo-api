import { PrismaService } from '../prisma/prisma.service.js';
import { TodoCacheService } from './todo-cache.service.js';
import { TodosService } from './todos.service.js';

describe('TodosService', () => {
  const todo = { id: 7, text: 'Тест', done: false, completedAt: null };
  const prisma = {
    todo: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    list: {
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  const cache = { get: vi.fn(), set: vi.fn(), invalidate: vi.fn() };
  let service: TodosService;

  beforeEach(() => {
    vi.resetAllMocks();
    // $transaction приймає або масив запитів, або функцію
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof prisma) => unknown)(prisma)
        : Promise.all(arg as Promise<unknown>[]),
    );
    service = new TodosService(
      prisma as unknown as PrismaService,
      cache as unknown as TodoCacheService,
    );
  });

  describe('findAll', () => {
    beforeEach(() => {
      prisma.todo.findMany.mockResolvedValue([todo]);
      prisma.todo.count.mockResolvedValue(21);
    });

    it('повертає сторінку і загальну кількість', async () => {
      const result = await service.findAll(1, { page: 3, limit: 10 }, 'all');

      expect(result).toEqual({ data: [todo], total: 21, page: 3, limit: 10 });
      expect(prisma.todo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 10 }),
      );
    });

    it.each([
      ['all', undefined],
      ['active', false],
      ['done', true],
    ] as const)('фільтрує за статусом %s', async (status, done) => {
      await service.findAll(1, { page: 1, limit: 10 }, status);

      const where = { userId: 1, listId: undefined, done };
      expect(prisma.todo.findMany.mock.calls[0][0].where).toEqual(where);
      expect(prisma.todo.count).toHaveBeenCalledWith({ where });
    });
  });

  describe('findOne', () => {
    it('бере задачу з кешу без запиту до бази', async () => {
      cache.get.mockResolvedValue(todo);

      await expect(service.findOne(1, 7)).resolves.toBe(todo);
      expect(prisma.todo.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it('шукає лише серед задач користувача і зберігає результат у кеш', async () => {
      prisma.todo.findUniqueOrThrow.mockResolvedValue(todo);

      await service.findOne(1, 7);

      expect(prisma.todo.findUniqueOrThrow).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 7, userId: 1 } }),
      );
      expect(cache.set).toHaveBeenCalledWith(1, todo);
    });
  });

  describe('create', () => {
    it('без listId використовує перший список користувача', async () => {
      prisma.list.findFirst.mockResolvedValue({ id: 4 });

      await service.create(1, { text: 'Нова' });

      expect(prisma.todo.create.mock.calls[0][0].data).toEqual({
        text: 'Нова',
        listId: 4,
        userId: 1,
      });
    });

    it('не створює задачу в чужому списку', async () => {
      prisma.list.findUniqueOrThrow.mockRejectedValue(new Error('P2025'));

      await expect(
        service.create(1, { text: 'Нова', listId: 99 }),
      ).rejects.toThrow();
      expect(prisma.todo.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('ставить дату виконання і скидає кеш', async () => {
      prisma.todo.findUniqueOrThrow.mockResolvedValue(todo);

      await service.update(1, 7, { done: true });

      expect(
        prisma.todo.update.mock.calls[0][0].data.completedAt,
      ).toBeInstanceOf(Date);
      expect(cache.invalidate).toHaveBeenCalledWith([{ userId: 1, id: 7 }]);
    });

    it('прибирає дату, коли задачу повернуто в активні', async () => {
      prisma.todo.findUniqueOrThrow.mockResolvedValue({ ...todo, done: true });

      await service.update(1, 7, { done: false });

      expect(prisma.todo.update.mock.calls[0][0].data.completedAt).toBeNull();
    });

    it('не змінює дату, коли редагують лише текст', async () => {
      prisma.todo.findUniqueOrThrow.mockResolvedValue({ ...todo, done: true });

      await service.update(1, 7, { text: 'Інший' });

      expect(
        prisma.todo.update.mock.calls[0][0].data.completedAt,
      ).toBeUndefined();
    });
  });

  it('remove видаляє лише власну задачу і скидає кеш', async () => {
    await service.remove(1, 7);

    expect(prisma.todo.delete).toHaveBeenCalledWith({
      where: { id: 7, userId: 1 },
    });
    expect(cache.invalidate).toHaveBeenCalledWith([{ userId: 1, id: 7 }]);
  });
});
