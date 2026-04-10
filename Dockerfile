# Используем многоэтапную сборку для оптимизации размера образа
FROM node:20-alpine AS builder

# Устанавливаем рабочую директорию
WORKDIR /app

# Копируем файлы управления зависимостями
COPY package*.json ./

# Устанавливаем все зависимости (включая devDependencies для сборки)
RUN npm install

# Устанавливаем права выполнения для бинарных файлов
RUN chmod +x node_modules/.bin/*

# Копируем исходный код
COPY . .

# Собираем фронтенд без проверки TypeScript
RUN npx vite build --mode production

# Этап production
FROM node:20-alpine AS production

# Устанавливаем рабочую директорию
WORKDIR /app

# Копируем файлы управления зависимостями
COPY package*.json ./

# Устанавливаем только production зависимости
RUN npm install --omit=dev

# Копируем собранный фронтенд из builder этапа
COPY --from=builder /app/dist ./dist

# Копируем серверный код и остальные файлы
COPY server ./server
COPY data ./data

# Создаем директорию для данных если ее нет
RUN mkdir -p data

# Открываем порт
EXPOSE 2000

# Устанавливаем переменные окружения
ENV NODE_ENV=production
ENV PORT=2000
ENV HOST=0.0.0.0

# Запускаем сервер
CMD ["npm", "run", "start"]