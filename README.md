# iiko Claude Toolkit

Насыщенный, но лёгкий SPA для работы с API iiko Claude без Postman. Интерфейс хранит несколько API ключей, позволяет быстро выбирать организацию и получать обзор по терминалам, типам оплат, меню, типам заказов и скидкам.

## Запуск проекта

```bash
npm install
npm run dev        # backend (http://localhost:4000) + frontend (http://localhost:5173)
```

В дев-режиме берётся `.env.development` (см. ниже), поэтому браузер обращается к API напрямую по `http://localhost:4000`. При необходимости можно запустить процессы отдельно: `npm run server:dev` и `npm run dev:client`.

Deploy на VDS:

```bash
npm install
npm run build      # сборка SPA
PORT=8080 npm start # поднимет API + раздачу dist/
```

По умолчанию Vite проксирует:

- `/iiko` → `https://api-ru.iiko.services` (запросы к iiko)
- `/api` → `http://localhost:4000` (API ключей)

## Настройка API базы

| Переменная                 | Значение по умолчанию | Назначение                                                                 |
| -------------------------- | --------------------- | -------------------------------------------------------------------------- |
| `VITE_IIKO_API_BASE`      | `/iiko`               | База для HTTP-клиента. Укажите ваш сервер/BFF в продакшене, если нужен BFF |
| `VITE_APP_API_BASE`       | `""` (текущий origin) | База для API хранилища ключей. В `.env.development` выставлено `http://localhost:4000`, на VDS оставьте пустым. |
| `PORT`                    | `4000`                | Порт backend-сервера (npm start / npm run server).                         |
| `DATA_DIR`                | `./data`              | Папка, где хранятся `api-keys.json`. Поддерживается при деплое на VDS.     |

При локальной разработке ничего настраивать не нужно: `vite.config.ts` уже поднимает прокси `/iiko -> https://api-ru.iiko.services`. В проде нужно раздать SPA с любым BFF (Cloudflare Worker, Nginx proxy и т. д.) и установить `VITE_IIKO_API_BASE` на URL этого BFF.

## Основные команды

| Скрипт         | Описание                          |
| -------------- | --------------------------------- |
| `npm run dev`  | Локальный dev-сервер Vite         |
| `npm run build`| Проверка типов и production build |
| `npm run preview` | Сборка + предпросмотр          |
| `npm run server` | API ключей + (при наличии dist) раздача SPA |
| `npm start`  | То же что `npm run server`, удобно для продакшена |
| `npm run server:dev` | Только backend (используется внутри `npm run dev`) |

## Структура

- `src/features/api-keys` — менеджер ключей, запросы к backend, выбор активного ключа
- `server/` — express-приложение для хранения ключей в `data/api-keys.json`
- `src/features/organizations` — загрузка и выбор организаций, подключение к global state
- `src/features/overview` — карточки с вложенными секциями и поиском
- `src/lib/iiko` — HTTP-клиент с кешированием токена
- `src/components/ui` — базовые элементы (кнопки, инпуты, copy-button)

## Дальнейшие шаги

- Реализовать реальные эндпоинты для терминалов/меню/скидок в `IikoClient`
- Добавить fallback на серверную авторизацию для продакшена (например, Cloudflare Worker)
- Покрыть ключевые компоненты unit-тестами (React Testing Library + Vitest)
