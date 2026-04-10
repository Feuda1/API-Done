# Запуск приложения в Docker

## Требования
- Docker
- Docker Compose

## Запуск приложения

1. Собрать и запустить контейнер:
```bash
docker-compose up --build
```

2. Запустить в фоновом режиме:
```bash
docker-compose up -d --build
```

3. Остановить контейнер:
```bash
docker-compose down
```

## Доступ к приложению

Приложение будет доступно по адресу: http://localhost:2000

## Полезные команды

- Просмотр логов:
```bash
docker-compose logs -f
```

- Пересборка образа:
```bash
docker-compose build --no-cache
```

- Перезапуск контейнера:
```bash
docker-compose restart
```

## Структура

- `Dockerfile` - конфигурация сборки образа
- `docker-compose.yml` - конфигурация запуска контейнера
- `.env` - переменные окружения для Docker
- `.dockerignore` - файлы, исключаемые из образа

## Тома данных

Директория `./data` монтируется в контейнер для сохранения API ключей между перезапусками.