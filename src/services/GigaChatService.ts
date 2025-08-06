import axios, { AxiosInstance } from 'axios';
import { v4 as uuidv4 } from 'uuid';
import https from 'https';
import fs from 'fs';

export interface GigaChatConfig {
  clientId: string;
  clientSecret: string;
  scope: string;
  baseUrl?: string | undefined;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  content: string;
  usage: {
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
    
    // Настраиваем SSL сертификаты
    let httpsAgent;
    if (process.env.NODE_EXTRA_CA_CERTS && fs.existsSync(process.env.NODE_EXTRA_CA_CERTS)) {
      console.log('🔐 GigaChatService: Загружаю российские SSL сертификаты...');
      const caCert = fs.readFileSync(process.env.NODE_EXTRA_CA_CERTS);
      httpsAgent = new https.Agent({
        ca: caCert,
        rejectUnauthorized: true
      });
      console.log('✅ GigaChatService: SSL сертификаты загружены');
    } else {
      console.log('⚠️  GigaChatService: SSL сертификаты не найдены, отключаю проверку SSL');
      httpsAgent = new https.Agent({
        rejectUnauthorized: false
      });
    }
    
    this.client = axios.create({
      timeout: 30000,
      httpsAgent: httpsAgent,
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

  async refreshToken(): Promise<void> {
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

  // Универсальный метод для выполнения запросов с автообновлением токена при 401
  private async makeRequest<T>(request: () => Promise<T>, maxRetries: number = 1): Promise<T> {
    await this.ensureToken();

    try {
      return await request();
    } catch (error: any) {
      // Проверяем, является ли это ошибкой 401 (истекший токен)
      if (error?.response?.status === 401 && maxRetries > 0) {
        console.log('🔄 Токен истек, обновляю автоматически...');
        try {
          // Принудительно обновляем токен
          this.tokenExpiry = 0; // Сбрасываем время истечения
          await this.refreshToken();
          
          // Повторяем запрос с новым токеном
          return await request();
        } catch (refreshError) {
          console.error('❌ Не удалось обновить токен:', refreshError);
          throw new Error(`Ошибка обновления токена: ${refreshError}`);
        }
      }
      
      console.error('❌ Ошибка GigaChat API:', error);
      throw new Error(`Ошибка при обращении к GigaChat: ${error}`);
    }
  }

  async chat(messages: ChatMessage[], options?: {
    maxTokens?: number;
    temperature?: number;
    model?: string;
  }): Promise<ChatResponse> {
    return this.makeRequest(async () => {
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
        } : {
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0
        }
      };
    });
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

  // Публичный метод для принудительного обновления токена
  async forceRefreshToken(): Promise<boolean> {
    try {
      console.log('🔄 Принудительное обновление токена...');
      this.tokenExpiry = 0; // Сбрасываем время истечения
      await this.refreshToken();
      return true;
    } catch (error) {
      console.error('❌ Не удалось принудительно обновить токен:', error);
      return false;
    }
  }

  // Получение информации о состоянии токена
  getTokenInfo(): { hasToken: boolean; expiresAt: Date | null; isExpired: boolean } {
    return {
      hasToken: !!this.accessToken,
      expiresAt: this.tokenExpiry ? new Date(this.tokenExpiry) : null,
      isExpired: this.tokenExpiry ? Date.now() > this.tokenExpiry : true
    };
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
