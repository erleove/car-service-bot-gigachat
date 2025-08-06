#!/bin/bash

# 🤖 Скрипт настройки GigaChat вместо OpenAI
# Заменяет зависимости и обновляет конфигурацию

set -e

echo "🚀 Настройка GigaChat API..."

# Проверяем что SSL сертификаты настроены
if [ ! -d "./ssl" ]; then
    echo "❌ SSL сертификаты не настроены!"
    echo "💡 Сначала запустите: npm run ssl:setup"
    exit 1
fi

echo "✅ SSL сертификаты найдены"

# Удаляем OpenAI зависимость
echo "🗑️  Удаление OpenAI dependency..."
npm uninstall openai

# Устанавливаем необходимые пакеты для GigaChat
echo "📦 Установка зависимостей для GigaChat..."
npm install axios uuid @types/uuid

echo "✅ Зависимости обновлены"

# Обновляем .env файл с GigaChat настройками
echo "⚙️  Обновление конфигурации..."

# Удаляем старые OpenAI настройки
if [ -f ".env" ]; then
    sed -i.bak '/OPENAI_API_KEY=/d' .env
fi

# Добавляем GigaChat настройки
cat >> .env << 'EOF'

# GigaChat Configuration
GIGACHAT_CLIENT_ID=your_gigachat_client_id_here
GIGACHAT_CLIENT_SECRET=your_gigachat_client_secret_here
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_BASE_URL=https://gigachat.devices.sberbank.ru/api/v1
EOF

echo "✅ Файл .env обновлен"

# Обновляем env.example
if [ -f "env.example" ]; then
    sed -i.bak '/OPENAI_API_KEY=/d' env.example
    sed -i.bak '/# OpenAI Configuration/d' env.example
    
    cat >> env.example << 'EOF'

# GigaChat Configuration  
GIGACHAT_CLIENT_ID=your_gigachat_client_id_here
GIGACHAT_CLIENT_SECRET=your_gigachat_client_secret_here
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_BASE_URL=https://gigachat.devices.sberbank.ru/api/v1
EOF
    
    echo "✅ Файл env.example обновлен"
fi

# Создаем базовый GigaChatService
mkdir -p src/services

echo "🛠️  Создание GigaChatService..."

cat > src/services/GigaChatService.ts << 'EOF'
import axios, { AxiosInstance } from 'axios';
import { v4 as uuidv4 } from 'uuid';

export interface GigaChatConfig {
  clientId: string;
  clientSecret: string;
  scope: string;
  baseUrl?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  content: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface MessageClassification {
  category: 'oil_change' | 'filters' | 'brakes' | 'tire_rotation' | 'other';
  confidence: number;
  suggestions?: string[];
}

export interface VehicleInfo {
  make: string;
  model: string;
  year: number;
  currentMileage: number;
  lastService?: string;
}

export interface VinParseResult {
  make?: string;
  model?: string;
  year?: number;
  recommendations?: string[];
  error?: string;
}

export class GigaChatService {
  private client: AxiosInstance;
  private accessToken: string | null = null;
  private tokenExpiry: number = 0;
  private baseUrl: string;

  constructor(private config: GigaChatConfig) {
    this.baseUrl = config.baseUrl || 'https://gigachat.devices.sberbank.ru/api/v1';
    
    this.client = axios.create({
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  }

  private async ensureToken(): Promise<void> {
    if (!this.accessToken || Date.now() > this.tokenExpiry) {
      await this.refreshToken();
    }
  }

  private async refreshToken(): Promise<void> {
    try {
      const authString = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');
      
      const response = await this.client.post(
        'https://ngw.devices.sberbank.ru:9443/api/v2/oauth',
        `scope=${this.config.scope}`,
        {
          headers: {
            'Authorization': `Basic ${authString}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            'RqUID': uuidv4()
          }
        }
      );

      this.accessToken = response.data.access_token;
      // Токен действует немного меньше указанного времени для безопасности
      this.tokenExpiry = Date.now() + (response.data.expires_in * 1000) - 60000;
      
      console.log('✅ GigaChat токен обновлен');
    } catch (error) {
      console.error('❌ Ошибка получения токена GigaChat:', error);
      throw new Error(`Не удалось получить токен: ${error}`);
    }
  }

  async chat(messages: ChatMessage[], options?: {
    maxTokens?: number;
    temperature?: number;
    model?: string;
  }): Promise<ChatResponse> {
    await this.ensureToken();

    try {
      const response = await this.client.post(
        `${this.baseUrl}/chat/completions`,
        {
          model: options?.model || 'GigaChat:latest',
          messages: messages.map(msg => ({
            role: msg.role,
            content: msg.content
          })),
          max_tokens: options?.maxTokens || 2048,
          temperature: options?.temperature || 0.7,
          n: 1,
          stream: false
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'RqUID': uuidv4()
          }
        }
      );

      const choice = response.data.choices[0];
      return {
        content: choice.message.content,
        usage: response.data.usage ? {
          promptTokens: response.data.usage.prompt_tokens,
          completionTokens: response.data.usage.completion_tokens,
          totalTokens: response.data.usage.total_tokens
        } : undefined
      };
    } catch (error) {
      console.error('❌ Ошибка GigaChat API:', error);
      throw new Error(`Ошибка при обращении к GigaChat: ${error}`);
    }
  }

  async classifyMessage(text: string): Promise<MessageClassification> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `Ты помощник по классификации сообщений для автомобильного сервиса.
        Определи к какой категории относится сообщение пользователя:
        - oil_change: замена масла
        - filters: замена фильтров  
        - brakes: тормозная система
        - tire_rotation: ротация шин
        - other: другое
        
        Ответь СТРОГО в формате JSON: {"category": "название", "confidence": 0.95, "suggestions": ["совет1", "совет2"]}`
      },
      {
        role: 'user',
        content: text
      }
    ];

    try {
      const response = await this.chat(messages, { temperature: 0.1 });
      
      // Извлекаем JSON из ответа
      const jsonMatch = response.content.match(/\{.*\}/s);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      
      throw new Error('Не удалось извлечь JSON из ответа');
    } catch (error) {
      console.error('❌ Ошибка классификации:', error);
      return {
        category: 'other',
        confidence: 0.5,
        suggestions: ['Не удалось определить категорию автоматически']
      };
    }
  }

  async generateReminder(vehicleInfo: VehicleInfo): Promise<string> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `Ты помощник по автомобильному обслуживанию. 
        Создай персонализированное напоминание о техобслуживании на основе данных автомобиля.
        Используй дружелюбный тон и дай практические советы. Пиши кратко, до 200 слов.`
      },
      {
        role: 'user',
        content: `Автомобиль: ${vehicleInfo.make} ${vehicleInfo.model} ${vehicleInfo.year}
        Пробег: ${vehicleInfo.currentMileage} км
        ${vehicleInfo.lastService ? `Последнее ТО: ${vehicleInfo.lastService}` : 'Данных о последнем ТО нет'}
        
        Создай напоминание о необходимом техобслуживании.`
      }
    ];

    try {
      const response = await this.chat(messages, { temperature: 0.8 });
      return response.content;
    } catch (error) {
      console.error('❌ Ошибка генерации напоминания:', error);
      return `🔧 Время для техобслуживания ${vehicleInfo.make} ${vehicleInfo.model}!\n\nПри пробеге ${vehicleInfo.currentMileage} км рекомендуется проверить основные системы автомобиля.`;
    }
  }

  async parseVinInfo(vin: string): Promise<VinParseResult> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `Ты эксперт по VIN-кодам автомобилей. 
        Проанализируй VIN и верни информацию об автомобиле в JSON формате:
        {"make": "марка", "model": "модель", "year": год, "recommendations": ["рекомендация1", "рекомендация2"]}
        
        Если VIN некорректный, верни {"error": "описание ошибки"}`
      },
      {
        role: 'user',
        content: `VIN: ${vin}`
      }
    ];

    try {
      const response = await this.chat(messages, { temperature: 0.1 });
      
      // Извлекаем JSON из ответа
      const jsonMatch = response.content.match(/\{.*\}/s);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      
      throw new Error('Не удалось извлечь JSON из ответа');
    } catch (error) {
      console.error('❌ Ошибка парсинга VIN:', error);
      return {
        error: 'Не удалось распознать VIN автоматически'
      };
    }
  }

  // Простой тест подключения
  async testConnection(): Promise<boolean> {
    try {
      await this.ensureToken();
      const response = await this.chat([
        { role: 'user', content: 'Привет!' }
      ]);
      return response.content.length > 0;
    } catch (error) {
      console.error('❌ Тест подключения не пройден:', error);
      return false;
    }
  }
}
EOF

echo "✅ GigaChatService создан"

# Создаем тестовый скрипт
cat > test-gigachat.js << 'EOF'
const { GigaChatService } = require('./dist/services/GigaChatService.js');
require('dotenv').config();

async function testGigaChat() {
  console.log('🧪 Тестирование GigaChat...');
  
  if (!process.env.GIGACHAT_CLIENT_ID || !process.env.GIGACHAT_CLIENT_SECRET) {
    console.log('❌ Не настроены учетные данные GigaChat');
    console.log('💡 Обновите .env файл с вашими CLIENT_ID и CLIENT_SECRET');
    process.exit(1);
  }

  const gigaChat = new GigaChatService({
    clientId: process.env.GIGACHAT_CLIENT_ID,
    clientSecret: process.env.GIGACHAT_CLIENT_SECRET,
    scope: process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS'
  });

  try {
    console.log('🔗 Тест подключения...');
    const success = await gigaChat.testConnection();
    
    if (success) {
      console.log('✅ GigaChat настроен успешно!');
      
      console.log('🤖 Тест классификации...');
      const classification = await gigaChat.classifyMessage('Нужно поменять масло');
      console.log('📊 Результат:', classification);
      
    } else {
      console.log('❌ Подключение не удалось');
    }
  } catch (error) {
    console.log('❌ Ошибка:', error.message);
  }
}

testGigaChat();
EOF

echo ""
echo "🎉 Настройка GigaChat завершена!"
echo ""
echo "📋 Что сделано:"
echo "  ✅ Удалена зависимость OpenAI"
echo "  ✅ Установлены пакеты для GigaChat" 
echo "  ✅ Обновлена конфигурация"
echo "  ✅ Создан GigaChatService"
echo "  ✅ Создан тест подключения"
echo ""
echo "📝 Следующие шаги:"
echo "  1. Получите учетные данные на https://developers.sber.ru"
echo "  2. Обновите .env файл с вашими CLIENT_ID и CLIENT_SECRET"  
echo "  3. Запустите: npm run test:gigachat"
echo ""
echo "🔗 Полезные ссылки:"
echo "  📖 https://developers.sber.ru/docs/ru/gigachat/overview"
echo "  🔧 https://developers.sber.ru/studio/login" 