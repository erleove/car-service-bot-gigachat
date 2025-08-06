import { Context } from 'telegraf';

// Основные типы для сессии
export interface SessionData {
  step: string | null;
  data: Record<string, any>;
  chatContext: ChatContext;
}

// Контекст чата для поддержки истории сообщений
export interface ChatContext {
  messages: ChatMessage[];
  isActive: boolean;
  createdAt: Date;
  lastActivity: Date;
}

// Сообщение в контексте чата
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

// Расширенный контекст бота с сессией
export interface BotContext extends Context {
  session: SessionData;
  ai?: import('../services/GigaChatService.js').GigaChatService;
}

// Типы для автомобиля
export interface VehicleData {
  make: string;
  model: string;
  year?: number;
  vin?: string;
  engineVolume?: number;
  fuelType?: string;
  currentMileage: number;
  purchaseDate?: Date;
}

// Типы для обслуживания
export interface ServiceRecord {
  vehicleId: number;
  serviceType: string;
  mileage: number;
  cost?: number;
  description?: string;
  receiptPhotoUrl?: string;
  serviceLocation?: string;
  performedAt?: Date;
}

// Типы для регламента обслуживания
export interface MaintenanceItem {
  id: number;
  serviceType: string;
  intervalKm?: number;
  intervalMonths?: number;
  lastServiceKm: number;
  lastServiceDate?: Date;
  nextServiceKm?: number;
  nextServiceDate?: Date;
  description?: string;
  isActive: boolean;
}

// Типы для напоминаний
export interface ReminderData {
  userId: number;
  vehicleId?: number;
  serviceType?: string;
  reminderType: 'mileage' | 'date' | 'custom';
  triggerValue?: number;
  message?: string;
  scheduledFor?: Date;
}

// Типы для аналитики
export interface AnalyticsEventData {
  eventType: string;
  eventData?: Record<string, any>;
  userId?: number;
  sessionId?: string;
}

// Типы для пользователя
export interface UserStats {
  total: number;
  active: number;
  premium: number;
  premiumRate: string;
}

// Enum для состояний сессии
export enum SessionSteps {
  // Регистрация автомобиля
  WAITING_MAKE = 'waiting_make',
  WAITING_MODEL = 'waiting_model',
  WAITING_YEAR = 'waiting_year',
  WAITING_MILEAGE = 'waiting_mileage',
  WAITING_VIN = 'waiting_vin',
  
  // Добавление ТО
  SELECTING_VEHICLE = 'selecting_vehicle',
  SELECTING_SERVICE_TYPE = 'selecting_service_type',
  WAITING_SERVICE_MILEAGE = 'waiting_service_mileage',
  WAITING_SERVICE_COST = 'waiting_service_cost',
  WAITING_SERVICE_DESCRIPTION = 'waiting_service_description',
  WAITING_SERVICE_PHOTO = 'waiting_service_photo',
  
  // Обратная связь
  COLLECTING_FEEDBACK = 'collecting_feedback',
  COLLECTING_BUG_REPORT = 'collecting_bug_report',
  
  // Настройки
  SETTING_TIMEZONE = 'setting_timezone',
  SETTING_REMINDER_INTERVAL = 'setting_reminder_interval'
}

// Enum для типов обслуживания
export enum ServiceTypes {
  OIL_CHANGE = 'oil_change',
  FILTERS = 'filters',
  BRAKES = 'brakes',
  TIRE_ROTATION = 'tire_rotation',
  TRANSMISSION = 'transmission',
  COOLANT = 'coolant',
  SPARK_PLUGS = 'spark_plugs',
  BATTERY = 'battery',
  AIR_CONDITIONING = 'air_conditioning',
  OTHER = 'other'
}

// Типы для клавиатур
export interface KeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface InlineKeyboard {
  inline_keyboard: KeyboardButton[][];
}

// Типы для форматирования
export interface FormatOptions {
  currency?: string;
  locale?: string;
  dateFormat?: string;
}

// Типы для конфигурации
export interface BotConfig {
  token: string;
  webhookUrl?: string;
  port: number;
  environment: 'development' | 'production' | 'test';
  database: {
    url: string;
  };
  gigachat?: {
    clientId: string;
    clientSecret: string;
    scope: string;
    baseUrl?: string;
  };
  sentry?: {
    dsn: string;
  };
  rateLimit: {
    window: number;
    max: number;
  };
}

// Типы для ошибок
export interface BotError extends Error {
  code?: string;
  userId?: number;
  context?: Record<string, any>;
}

// Типы для метрик
export interface Metrics {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  userRetention: {
    day1: number;
    day7: number;
    day30: number;
  };
  vehiclesPerUser: number;
  servicesPerVehicle: number;
  averageResponseTime: number;
  commandUsage: Record<string, number>;
  premiumConversion: number;
  averageRevenuePerUser: number;
  churnRate: number;
}

// Типы для экспорта данных
export interface ExportData {
  user: {
    id: number;
    username?: string;
    firstName?: string;
  };
  vehicles: VehicleData[];
  serviceHistory: ServiceRecord[];
  totalCost: number;
  exportedAt: Date;
}

// Типы для поиска
export interface SearchFilters {
  vehicleId?: number;
  serviceType?: string;
  dateFrom?: Date;
  dateTo?: Date;
  costMin?: number;
  costMax?: number;
  mileageFrom?: number;
  mileageTo?: number;
}

// Типы для статистики
export interface VehicleStats {
  totalCost: number;
  serviceCount: number;
  lastService?: Date;
  nextService?: Date;
  averageCostPerService: number;
  mostCommonService: string;
  costByCategory: Record<string, number>;
} 