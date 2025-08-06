import dotenv from 'dotenv';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import https from 'https';
import fs from 'fs';

dotenv.config();

console.log('🧪 Тестирование GigaChat API...');
console.log('🔐 SSL сертификат:', process.env.NODE_EXTRA_CA_CERTS);

// Простая реализация GigaChat клиента для тестирования
class SimpleGigaChatTest {
  constructor(config) {
    this.config = config;
    
    // Настраиваем SSL сертификаты
    let httpsAgent;
    if (process.env.NODE_EXTRA_CA_CERTS && fs.existsSync(process.env.NODE_EXTRA_CA_CERTS)) {
      console.log('🔐 Загружаю российские SSL сертификаты...');
      const caCert = fs.readFileSync(process.env.NODE_EXTRA_CA_CERTS);
      httpsAgent = new https.Agent({
        ca: caCert,
        rejectUnauthorized: true
      });
      console.log('✅ SSL сертификаты загружены');
    } else {
      console.log('⚠️  SSL сертификаты не найдены, отключаю проверку SSL');
      httpsAgent = new https.Agent({
        rejectUnauthorized: false
      });
    }
    
    this.client = axios.create({
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json'
      },
      httpsAgent: httpsAgent
    });
    this.accessToken = null;
    this.tokenExpiry = 0;
  }

  async getToken() {
    try {
      console.log('🔑 Получение токена авторизации...');
      console.log('📋 Debug info:');
      console.log('  Client ID длина:', this.config.clientId?.length);
      console.log('  Client Secret длина:', this.config.clientSecret?.length);
      console.log('  Client ID:', this.config.clientId);
      console.log('  Client Secret:', this.config.clientSecret?.substring(0, 8) + '...');
      
      const credentials = `${this.config.clientId}:${this.config.clientSecret}`;
      console.log('  Credentials строка длина:', credentials.length);
      
      const authString = Buffer.from(credentials).toString('base64');
      console.log('  Base64 длина:', authString.length);
      console.log('  Base64 начало:', authString.substring(0, 20) + '...');
      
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
      this.tokenExpiry = Date.now() + (response.data.expires_in * 1000) - 60000;
      
      console.log('✅ Токен получен успешно!');
      console.log('⏰ Токен действует до:', new Date(this.tokenExpiry).toLocaleString());
      return true;
    } catch (error) {
      console.error('❌ Ошибка получения токена:', error.response?.data || error.message);
      return false;
    }
  }

  async testChat() {
    try {
      console.log('💬 Тестирование chat API...');
      
      const response = await this.client.post(
        `${this.config.baseUrl}/chat/completions`,
        {
          model: 'GigaChat:latest',
          messages: [
            {
              role: 'user',
              content: 'Привет! Расскажи кратко что ты умеешь.'
            }
          ],
          max_tokens: 100,
          temperature: 0.7,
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

      const answer = response.data.choices[0].message.content;
      console.log('✅ Chat API работает!');
      console.log('🤖 Ответ GigaChat:', answer);
      console.log('📊 Использовано токенов:', response.data.usage?.total_tokens || 'не указано');
      
      return true;
    } catch (error) {
      console.error('❌ Ошибка chat API:', error.response?.data || error.message);
      return false;
    }
  }

  async runFullTest() {
    console.log('\n=== ПОЛНЫЙ ТЕСТ GIGACHAT ===\n');
    
    // Проверяем настройки
    if (!this.config.clientId || !this.config.clientSecret) {
      console.log('❌ Не настроены учетные данные GigaChat');
      console.log('💡 Обновите .env файл:');
      console.log('   GIGACHAT_CLIENT_ID=your_client_id');
      console.log('   GIGACHAT_CLIENT_SECRET=your_client_secret');
      return false;
    }

    console.log('📋 Конфигурация:');
    console.log('  Client ID:', this.config.clientId.substring(0, 8) + '...');
    console.log('  Scope:', this.config.scope);
    console.log('  Base URL:', this.config.baseUrl);
    console.log('');

    // Тест 1: Получение токена
    const tokenSuccess = await this.getToken();
    if (!tokenSuccess) {
      console.log('\n❌ Тест провален на этапе авторизации');
      return false;
    }

    // Тест 2: Chat API
    const chatSuccess = await this.testChat();
    if (!chatSuccess) {
      console.log('\n❌ Тест провален на этапе chat API');
      return false;
    }

    console.log('\n🎉 ВСЕ ТЕСТЫ ПРОШЛИ УСПЕШНО!');
    console.log('✅ GigaChat настроен корректно и готов к использованию');
    return true;
  }
}

// Запускаем тест
async function runTest() {
  const gigaChat = new SimpleGigaChatTest({
    clientId: process.env.GIGACHAT_CLIENT_ID,
    clientSecret: process.env.GIGACHAT_CLIENT_SECRET,
    scope: process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS',
    baseUrl: process.env.GIGACHAT_BASE_URL || 'https://gigachat.devices.sberbank.ru/api/v1'
  });

  try {
    await gigaChat.runFullTest();
  } catch (error) {
    console.error('❌ Критическая ошибка:', error);
    process.exit(1);
  }
}

runTest(); 