FROM rust:1.75-slim as builder

WORKDIR /app

# Установка зависимостей для компиляции
RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Копируем файлы зависимостей
COPY Cargo.toml ./

# Создаем фиктивный main.rs для кэширования зависимостей
RUN mkdir src && echo "fn main() {}" > src/main.rs

# Собираем зависимости (кэш)
RUN cargo build --release

# Удаляем фиктивный исходник
RUN rm src/main.rs

# Копируем реальный исходный код
COPY . .

# Собираем приложение
RUN cargo build --release

# Финальный образ
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y \
    libssl3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Копируем бинарник
COPY --from=builder /app/target/release/echo-backend .

# Копируем миграции
COPY --from=builder /app/migrations ./migrations

# Создаем директорию для данных
RUN mkdir -p /app/data

EXPOSE 3000

# healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/health || exit 1

CMD ["./echo-backend"]