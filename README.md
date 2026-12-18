# todo-api

REST API для [todo-app](https://github.com/yap0nec/todo-app): NestJS, Prisma, PostgreSQL, JWT.

## Запуск

Потрібні Node.js 22.22 або новіший і Docker.

```
docker compose up -d
npm install
```

Скопіюйте `.env.example` у `.env`, потім:

```
npm run db:migrate
npm run start:dev
```

| Адреса | Що там |
|---|---|
| http://localhost:3000/api/docs | Swagger |
| http://localhost:8025 | Mailpit: сюди приходять листи з кодами |

## Маршрути

Усі маршрути мають префікс `/api/v1`.

| Маршрут | Опис |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Реєстрація, вхід, вихід |
| `POST /auth/refresh` | Новий access token за cookie |
| `GET /auth/me` | Поточний користувач |
| `PATCH /auth/password` | Зміна пароля |
| `POST /auth/forgot`, `/auth/reset` | Відновлення пароля кодом з email |
| `GET /todos?page=&limit=&status=&listId=` | Сторінка задач: `{ data, total, page, limit }` |
| `POST /todos`, `GET`, `PATCH`, `DELETE /todos/:id` | Робота із задачею |
| `GET`, `POST /lists`, `PATCH`, `DELETE /lists/:id` | Списки задач |
| `POST /maintenance/cleanup` | Ручний запуск очищення, заголовок `x-api-key` |

## Як це працює

- **Авторизація.** `JwtAuthGuard` підключений глобально, відкриті маршрути позначені `@Public()`. Access token живе 15 хвилин.
- **Refresh token.** Живе 7 днів, передається в `httpOnly` cookie, у базі є лише його хеш. Кожен токен працює один раз. Якщо старий токен надіслано повторно, закривається вся сесія.
- **Власність.** Кожен запит до бази містить `userId`. Чужа задача поводиться як неіснуюча: Prisma кидає `P2025`, фільтр повертає 404.
- **Відновлення пароля.** Код із 6 цифр діє 10 хвилин і має 5 спроб. Відповідь однакова для наявних і відсутніх email.
- **Помилки.** Формат єдиний: `{ statusCode, message, details?, path, timestamp }`.
- **Кеш.** `GET /todos/:id` кешується в пам'яті на хвилину і скидається після `PATCH` та `DELETE`.
- **Ліміти.** 100 запитів за хвилину, для входу, реєстрації та паролів - 10.
- **Очищення.** Щоночі о 03:00 видаляються задачі, виконані понад 30 днів тому.

## Тести

```
npm test
npm run test:e2e
```

e2e-тести працюють з окремою базою `todo_test` із `.env.test`. Вона створюється автоматично, але PostgreSQL має бути запущений.
