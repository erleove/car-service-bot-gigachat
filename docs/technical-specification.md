# 📋 Техническое задание - Car Service Bot MVP

## 🎯 Цель проекта

Создать Telegram-бота для автоматизации контроля технического обслуживания автомобилей с возможностью:
- Ведения регламента ТО
- Получения напоминаний
- Ведения истории работ
- Расчета стоимости владения

## 🏗️ Архитектура системы

### Высокоуровневая архитектура
```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Telegram      │    │   Node.js Bot   │    │   PostgreSQL    │
│   User          │◄──►│   (Telegraf)    │◄──►│   Database      │
│                 │    │                 │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │
                                ▼
                       ┌─────────────────┐
                       │   OpenAI API    │
                       │   (Future)      │
                       └─────────────────┘
```

### Компоненты системы

#### 1. Telegram Bot Layer
- **Telegraf.js** - основной фреймворк
- **Session Management** - состояние пользователя
- **Command Handlers** - обработка команд
- **Inline Keyboards** - интерактивное управление

#### 2. Business Logic Layer
- **UserService** - управление пользователями
- **VehicleService** - управление автомобилями
- **MaintenanceService** - логика обслуживания
- **NotificationService** - система напоминаний
- **AnalyticsService** - сбор метрик

#### 3. Data Layer
- **Prisma ORM** - взаимодействие с БД
- **PostgreSQL** - основная база данных
- **Redis** (будущее) - кеширование сессий

## 🗄️ Структура базы данных

### ER-диаграмма
```
┌─────────────┐    ┌─────────────────┐    ┌─────────────────────┐
│   users     │    │   vehicles      │    │ maintenance_schedule│
│─────────────│    │─────────────────│    │─────────────────────│
│ id (PK)     │    │ id (PK)         │    │ id (PK)             │
│ telegram_id │◄──┤│ user_id (FK)    │◄──┤│ vehicle_id (FK)     │
│ username    │   ││ make            │   ││ service_type        │
│ created_at  │   ││ model           │   ││ interval_km         │
└─────────────┘   ││ year            │   ││ last_service_km     │
                  ││ vin             │   ││ next_service_km     │
                  ││ current_mileage │   ││ description         │
                  ││ created_at      │   │└─────────────────────┘
                  │└─────────────────┘   │
                  │                      │
                  │ ┌─────────────────────┐
                  │ │ service_history     │
                  │ │─────────────────────│
                  │ │ id (PK)             │
                  └►│ vehicle_id (FK)     │
                    │ service_type        │
                    │ mileage             │
                    │ cost                │
                    │ description         │
                    │ performed_at        │
                    └─────────────────────┘
```

### SQL Schema
```sql
-- Пользователи
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username VARCHAR(100),
  first_name VARCHAR(100),
  language_code VARCHAR(10) DEFAULT 'ru',
  timezone VARCHAR(50) DEFAULT 'Europe/Moscow',
  premium_until TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Автомобили
CREATE TABLE vehicles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  make VARCHAR(50) NOT NULL,
  model VARCHAR(50) NOT NULL,
  year INTEGER CHECK (year >= 1900 AND year <= 2030),
  vin VARCHAR(17),
  engine_volume DECIMAL(3,1),
  fuel_type VARCHAR(20) DEFAULT 'gasoline',
  current_mileage INTEGER CHECK (current_mileage >= 0),
  purchase_date DATE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Регламент обслуживания
CREATE TABLE maintenance_schedule (
  id SERIAL PRIMARY KEY,
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type VARCHAR(100) NOT NULL,
  interval_km INTEGER CHECK (interval_km > 0),
  interval_months INTEGER,
  last_service_km INTEGER DEFAULT 0,
  last_service_date DATE,
  next_service_km INTEGER,
  next_service_date DATE,
  description TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);

-- История обслуживания
CREATE TABLE service_history (
  id SERIAL PRIMARY KEY,
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type VARCHAR(100) NOT NULL,
  mileage INTEGER CHECK (mileage >= 0),
  cost DECIMAL(10,2) CHECK (cost >= 0),
  description TEXT,
  receipt_photo_url VARCHAR(500),
  service_location VARCHAR(200),
  performed_at TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Напоминания
CREATE TABLE reminders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type VARCHAR(100),
  reminder_type VARCHAR(50), -- 'mileage', 'date', 'custom'
  trigger_value INTEGER, -- km or days
  message TEXT,
  is_sent BOOLEAN DEFAULT FALSE,
  scheduled_for TIMESTAMP,
  sent_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Аналитика
CREATE TABLE analytics_events (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  event_type VARCHAR(100) NOT NULL,
  event_data JSONB,
  session_id VARCHAR(100),
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Индексы для производительности
CREATE INDEX idx_users_telegram_id ON users(telegram_id);
CREATE INDEX idx_vehicles_user_id ON vehicles(user_id);
CREATE INDEX idx_maintenance_vehicle_id ON maintenance_schedule(vehicle_id);
CREATE INDEX idx_service_history_vehicle_id ON service_history(vehicle_id);
CREATE INDEX idx_reminders_user_id ON reminders(user_id);
CREATE INDEX idx_analytics_user_id ON analytics_events(user_id);
CREATE INDEX idx_analytics_timestamp ON analytics_events(timestamp);
```

## 🔄 Пользовательские сценарии (User Stories)

### 1. Регистрация первого автомобиля
```
Как новый пользователь
Я хочу добавить свой автомобиль
Чтобы начать отслеживать его обслуживание

Сценарий:
1. Пользователь вводит /start
2. Бот предлагает добавить автомобиль
3. Последовательно спрашивает: марку, модель, год, пробег
4. Создает базовый регламент обслуживания
5. Показывает следующие запланированные работы
```

### 2. Добавление записи о ТО
```
Как владелец автомобиля
Я хочу записать выполненное обслуживание
Чтобы обновить график следующих работ

Сценарий:
1. Пользователь выбирает /add_service
2. Выбирает автомобиль (если их несколько)
3. Выбирает тип работ или вводит свой
4. Указывает пробег и стоимость
5. Может добавить фото чека
6. Система обновляет график ТО
```

### 3. Получение напоминаний
```
Как владелец автомобиля
Я хочу получать напоминания о ТО
Чтобы не пропустить важные работы

Автоматический сценарий:
1. Система ежедневно проверяет все автомобили
2. Находит приближающиеся ТО (за 500км или 30 дней)
3. Отправляет персонализированное напоминание
4. Предлагает записать выполнение или отложить
```

### 4. Просмотр статистики
```
Как владелец автомобиля
Я хочу видеть статистику расходов
Чтобы планировать бюджет на обслуживание

Сценарий:
1. Пользователь выбирает /stats
2. Выбирает период (месяц, квартал, год)
3. Видит общие расходы, самые дорогие работы
4. Может экспортировать отчет
```

## 🎛️ API и интерфейсы

### Telegram Bot Commands
```typescript
interface BotCommands {
  // Основные команды
  '/start': 'Начало работы и онбординг',
  '/help': 'Справка по командам',
  '/settings': 'Настройки пользователя',
  
  // Управление автомобилями
  '/add_car': 'Добавить автомобиль',
  '/my_cars': 'Список автомобилей',
  '/edit_car': 'Редактировать автомобиль',
  '/delete_car': 'Удалить автомобиль',
  
  // Обслуживание
  '/add_servGice': 'Записать ТО',
  '/schedule': 'График обслуживания',
  '/history': 'История работ',
  '/reminders': 'Настройка напоминаний',
  
  // Аналитика
  '/stats': 'Статистика расходов',
  '/export': 'Экспорт данных',
  
  // Прочее
  '/feedback': 'Обратная связь',
  '/premium': 'Премиум подписка'
}
```

### Session States
```typescript
interface SessionStates {
  // Регистрация автомобиля
  'waiting_make': 'Ожидание марки',
  'waiting_model': 'Ожидание модели', 
  'waiting_year': 'Ожидание года',
  'waiting_mileage': 'Ожидание пробега',
  'waiting_vin': 'Ожидание VIN (опционально)',
  
  // Добавление ТО
  'selecting_vehicle': 'Выбор автомобиля',
  'selecting_service_type': 'Выбор типа работ',
  'waiting_service_mileage': 'Ожидание пробега ТО',
  'waiting_service_cost': 'Ожидание стоимости',
  'waiting_service_photo': 'Ожидание фото чека',
  
  // Обратная связь
  'collecting_feedback': 'Сбор отзыва',
  'collecting_bug_report': 'Сбор багрепорта'
}
```

## 🔧 Техническая реализация

### Структура проекта
```
src/
├── bot.ts                 # Точка входа бота
├── config/
│   ├── database.ts        # Конфигурация БД
│   ├── bot.ts            # Конфигурация бота
│   └── constants.ts      # Константы приложения
├── handlers/
│   ├── commands.ts       # Обработчики команд
│   ├── callbacks.ts      # Обработчики кнопок
│   ├── messages.ts       # Обработчики сообщений
│   └── errors.ts         # Обработка ошибок
├── services/
│   ├── UserService.ts    # Работа с пользователями
│   ├── VehicleService.ts # Работа с автомобилями
│   ├── MaintenanceService.ts # Логика ТО
│   ├── NotificationService.ts # Напоминания
│   ├── AnalyticsService.ts   # Аналитика
│   └── ExportService.ts     # Экспорт данных
├── utils/
│   ├── keyboards.ts      # Клавиатуры Telegram
│   ├── formatters.ts     # Форматирование сообщений
│   ├── validators.ts     # Валидация данных
│   └── helpers.ts        # Вспомогательные функции
├── types/
│   ├── bot.ts           # Типы для бота
│   ├── database.ts      # Типы для БД
│   └── services.ts      # Типы для сервисов
└── middleware/
    ├── auth.ts          # Аутентификация
    ├── session.ts       # Управление сессиями
    ├── logging.ts       # Логирование
    └── rateLimit.ts     # Ограничение запросов
```

### Основные сервисы

#### VehicleService
```typescript
class VehicleService {
  async addVehicle(userId: number, vehicleData: VehicleData): Promise<Vehicle>
  async getUserVehicles(userId: number): Promise<Vehicle[]>
  async updateMileage(vehicleId: number, mileage: number): Promise<void>
  async deleteVehicle(vehicleId: number): Promise<void>
}
```

#### MaintenanceService
```typescript
class MaintenanceService {
  async createSchedule(vehicleId: number): Promise<MaintenanceSchedule[]>
  async addServiceRecord(record: ServiceRecord): Promise<void>
  async getUpcomingServices(vehicleId: number): Promise<MaintenanceItem[]>
  async updateSchedule(vehicleId: number, serviceType: string): Promise<void>
}
```

#### NotificationService
```typescript
class NotificationService {
  async checkDailyReminders(): Promise<void>
  async scheduleReminder(reminder: ReminderData): Promise<void>
  async sendImmediateNotification(userId: number, message: string): Promise<void>
}
```

## 📊 Метрики и мониторинг

### Ключевые метрики
```typescript
interface Metrics {
  // Пользовательские метрики
  totalUsers: number;
  activeUsers: number; // последние 30 дней
  newUsersToday: number;
  userRetention: {
    day1: number;
    day7: number;
    day30: number;
  };
  
  // Метрики использования
  vehiclesPerUser: number;
  servicesPerVehicle: number;
  averageResponseTime: number;
  commandUsage: Record<string, number>;
  
  // Бизнес-метрики
  premiumConversion: number;
  averageRevenuePerUser: number;
  churnRate: number;
}
```

### События для отслеживания
```typescript
enum AnalyticsEvents {
  USER_REGISTERED = 'user_registered',
  VEHICLE_ADDED = 'vehicle_added',
  SERVICE_RECORDED = 'service_recorded',
  REMINDER_SENT = 'reminder_sent',
  PREMIUM_PURCHASED = 'premium_purchased',
  ERROR_OCCURRED = 'error_occurred'
}
```

## 🚀 План развертывания

### Development
```yaml
# docker-compose.dev.yml
version: '3.8'
services:
  bot:
    build: .
    environment:
      - NODE_ENV=development
    volumes:
      - .:/app
    command: npm run dev
  
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: car_service_bot
      POSTGRES_USER: dev
      POSTGRES_PASSWORD: dev
    ports:
      - "5432:5432"
```

### Production (Railway.app)
```json
{
  "build": {
    "builder": "NIXPACKS"
  },
  "deploy": {
    "startCommand": "npm start",
    "healthcheckPath": "/health"
  },
  "env": {
    "NODE_ENV": "production"
  }
}
```

## 🔒 Безопасность

### Защита данных
- Шифрование чувствительных данных (VIN, персональная информация)
- Rate limiting для предотвращения спама
- Валидация всех входящих данных
- Логирование подозрительной активности

### Конфиденциальность
- Соблюдение GDPR для европейских пользователей
- Возможность удаления всех данных пользователя
- Анонимизация аналитических данных
- Прозрачная политика конфиденциальности

## 🧪 Тестирование

### Типы тестов
- **Unit tests** - тестирование отдельных функций
- **Integration tests** - тестирование взаимодействия компонентов
- **E2E tests** - тестирование пользовательских сценариев
- **Load tests** - тестирование производительности

### Покрытие тестами
- Минимум 80% покрытие кода
- 100% покрытие критических путей
- Автоматические тесты в CI/CD

---

**Документ обновлен:** 2024-01-XX  
**Версия:** 1.0  
**Автор:** Development Team 