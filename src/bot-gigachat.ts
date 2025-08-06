import { Telegraf, session } from 'telegraf';
import { message } from 'telegraf/filters';
import dotenv from 'dotenv';
import { GigaChatService } from './services/GigaChatService.js';
import type { BotContext, SessionData, ChatMessage } from './types/bot.js';

// Функция для безопасного форматирования HTML
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Функция для добавления сообщения в контекст чата
function addMessageToContext(ctx: BotContext, role: 'user' | 'assistant', content: string) {
  const message: ChatMessage = {
    role,
    content,
    timestamp: new Date()
  };
  
  ctx.session.chatContext.messages.push(message);
  ctx.session.chatContext.isActive = true;
  ctx.session.chatContext.lastActivity = new Date();
  
  // Ограничиваем количество сообщений в контексте (последние 10)
  if (ctx.session.chatContext.messages.length > 10) {
    ctx.session.chatContext.messages = ctx.session.chatContext.messages.slice(-10);
  }
}

// Функция для получения истории чата для GigaChat
function getChatHistory(ctx: BotContext): ChatMessage[] {
  return ctx.session.chatContext.messages.slice(-6); // Последние 6 сообщений
}

// Загружаем переменные окружения
dotenv.config();

// Инициализация (демо версия без БД)
const bot = new Telegraf<BotContext>(process.env.BOT_TOKEN!);

// Сервисы (упрощенная версия для демо)
const gigaChatConfig = {
  clientId: process.env.GIGACHAT_CLIENT_ID!,
  clientSecret: process.env.GIGACHAT_CLIENT_SECRET!,
  scope: process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS'
} as any;

if (process.env.GIGACHAT_BASE_URL) {
  gigaChatConfig.baseUrl = process.env.GIGACHAT_BASE_URL;
}

const gigaChatService = new GigaChatService(gigaChatConfig);

// Session middleware
bot.use(session({
  defaultSession(): SessionData {
    return {
      step: null,
      data: {},
      chatContext: {
        messages: [],
        isActive: false,
        createdAt: new Date(),
        lastActivity: new Date()
      }
    };
  }
}));

// AI middleware - добавляем GigaChat в контекст
bot.use(async (ctx, next) => {
  ctx.ai = gigaChatService;
  await next();
});

// Middleware для логирования
bot.use(async (ctx, next) => {
  const start = Date.now();
  console.log(`📨 Сообщение от ${ctx.from?.username || ctx.from?.id}`);
  
  await next();
  
  const duration = Date.now() - start;
  console.log(`⚡ Обработано за ${duration}ms`);
});

// Error handling
bot.catch((err, ctx) => {
  console.error('❌ Ошибка бота:', err);
  ctx.reply('Произошла ошибка. Попробуйте позже.');
});

// ==================== AI КОМАНДЫ ====================

// Команда для сброса контекста чата (перемещена выше для приоритета)
bot.command('new', async (ctx) => {
  try {
    console.log(`🔄 Пользователь ${ctx.from?.username || ctx.from.id} запросил сброс контекста чата`);
    
    // Сбрасываем контекст чата
    ctx.session.chatContext = {
      messages: [],
      isActive: false,
      createdAt: new Date(),
      lastActivity: new Date()
    };
    
    await ctx.reply('🔄 Контекст чата сброшен! Начинаем новый диалог.');
    console.log(`✅ Контекст чата успешно сброшен для пользователя ${ctx.from?.username || ctx.from.id}`);
  } catch (error) {
    console.error('❌ Ошибка сброса контекста:', error);
    await ctx.reply('❌ Ошибка при сбросе контекста.');
  }
});

// Команда /start
bot.start(async (ctx) => {
  try {
    console.log(`👋 Пользователь ${ctx.from?.username || ctx.from.id} запустил бота`);

    const welcomeMessage = `🚗 *Добро пожаловать в Car Service Bot с GigaChat!*

Я работаю на российской нейросети GigaChat! 🇷🇺

⚠️ *ВАЖНО: Я специализируюсь ТОЛЬКО на автомобильной тематике!*

*Мои возможности:*
🔧 Диагностика проблем с автомобилями и тракторами
💡 Консультации по техническому обслуживанию
🔔 Информация о регламенте ТО
🧠 Запоминаю контекст нашего разговора

*Задавайте вопросы только об автомобилях, тракторах и их обслуживании* - я с радостью помогу!

*Специальные команды:*
/new - Сбросить контекст чата и начать новый диалог
/test_gigachat - Тест подключения к GigaChat
/tokenRefresh - Принудительно обновить токен GigaChat

Попробуйте задать любой вопрос! 🤖`;

    await ctx.reply(welcomeMessage, { parse_mode: 'Markdown' });

  } catch (error) {
    console.error('❌ Ошибка в start:', error);
    await ctx.reply('Произошла ошибка при запуске. Попробуйте еще раз.');
  }
});

// Умная обработка всех сообщений
bot.on(message('text'), async (ctx) => {
  const text = ctx.message.text.trim();
  
  // Пропускаем команды - они должны обрабатываться специальными обработчиками
  if (text.startsWith('/')) {
    console.log(`⚠️ Команда ${text} пропущена обработчиком текстовых сообщений`);
    return;
  }

  try {
    // Добавляем сообщение пользователя в контекст
    addMessageToContext(ctx, 'user', text);
    
    // Определяем намерение пользователя
    const intent = await detectUserIntent(text);
    
    switch (intent.type) {
      case 'off_topic':
        await handleOffTopicRequest(ctx, text);
        break;
        
      case 'service_classification':
        await handleServiceClassification(ctx, text);
        break;
        
      case 'reminder_request':
        await handleReminderRequest(ctx, text);
        break;
        
      case 'general_question':
        await handleGeneralQuestion(ctx, text);
        break;
        
      default:
        await handleGeneralQuestion(ctx, text);
    }
    
  } catch (error) {
    console.error('❌ Ошибка обработки сообщения:', error);
    await ctx.reply('❌ Произошла ошибка. Попробуйте еще раз.');
  }
});

// Функция определения намерения пользователя через GigaChat
async function detectUserIntent(text: string): Promise<{
  type: 'service_classification' | 'reminder_request' | 'general_question' | 'off_topic';
  confidence: number;
  reasoning?: string;
}> {
  try {
    // Используем GigaChat для определения намерения
    const response = await gigaChatService.chat([
      {
        role: 'system',
        content: `Ты эксперт по анализу намерений пользователей в автомобильном боте.
        СНАЧАЛА определи, связан ли вопрос с автомобилями, тракторами, спецтехникой или их обслуживанием.
        Если НЕ связан - верни "off_topic".
        
        Определи тип запроса пользователя и верни СТРОГО JSON:
        {
          "type": "service_classification|reminder_request|general_question|off_topic",
          "confidence": 0.95,
          "reasoning": "краткое объяснение"
        }
        
        Типы запросов:
        - off_topic: вопрос НЕ связан с автомобилями, техникой или их обслуживанием (готовка, спорт, погода, политика, личные вопросы и т.д.)
        - service_classification: пользователь описывает конкретную проблему с техникой (стук в двигателе, не заводится, течет масло)
        - reminder_request: вопросы о регламенте, периодичности ТО, что когда менять/проверять (например "регламент МТЗ-82", "когда менять масло")
        - general_question: общие вопросы, советы, рекомендации по выбору автомобильной техники, сравнения
        
        ВАЖНО: Если вопрос не про автомобили/технику - ОБЯЗАТЕЛЬНО выбирай "off_topic".`
      },
      {
        role: 'user',
        content: `Определи тип запроса: "${text}"`
      }
    ], { temperature: 0.1, maxTokens: 200 });

    // Извлекаем JSON из ответа
    const jsonMatch = response.content.match(/\{.*\}/s);
    if (jsonMatch) {
      const result = JSON.parse(jsonMatch[0]);
      return {
        type: result.type || 'general_question',
        confidence: result.confidence || 0.7,
        reasoning: result.reasoning
      };
    }
  } catch (error) {
    console.error('❌ Ошибка определения намерения:', error);
  }
  
  // Fallback - всё как общий вопрос
  return { type: 'general_question', confidence: 0.7 };
}

// Обработка вопросов не по теме
async function handleOffTopicRequest(ctx: any, text: string) {
  console.log(`🚫 Вопрос не по теме от ${ctx.from?.username || ctx.from.id}: "${text}"`);
  
  const offTopicResponses = [
    `🚗 Извините, но я специализируюсь только на вопросах, связанных с обслуживанием автомобилей, тракторов и другой техники!
    
📋 Я могу помочь с:
• Диагностикой неисправностей
• Регламентом технического обслуживания  
• Ремонтом и заменой запчастей
• Рекомендациями по эксплуатации техники

❓ Задайте вопрос об автомобилях или технике, и я с радостью помогу!`,

    `🔧 Я автомобильный помощник и отвечаю только на вопросы о техническом обслуживании транспорта!
    
🚙 Спросите меня о:
• Проблемах с двигателем, трансмиссией, тормозами
• Сроках замены масла, фильтров, ремней
• Регламенте ТО для любой техники
• Советах по ремонту и эксплуатации

💡 Давайте поговорим об автомобилях!`,

    `🚗 Мои знания ограничены автомобильной тематикой! 
    
Я эксперт по:
🔹 Техническому обслуживанию авто
🔹 Диагностике неисправностей  
🔹 Ремонту и замене деталей
🔹 Регламенту ТО для всех типов техники

🤔 Есть вопросы по автомобилям или тракторам? Задавайте!`
  ];
  
  // Выбираем случайный ответ для разнообразия
  const randomResponse = offTopicResponses[Math.floor(Math.random() * offTopicResponses.length)];
  
  await ctx.reply(randomResponse);
}

// Обработка классификации сервиса
async function handleServiceClassification(ctx: any, text: string) {
  await ctx.reply('🤖 Анализирую сообщение...');
  
  try {
    const classification = await gigaChatService.classifyMessage(text);
    
    let response = `🤖 <b>AI Анализ сообщения</b>\n\n`;
    response += `📝 <b>Текст:</b> ${escapeHtml(text)}\n\n`;
    response += `📊 <b>Категория:</b> ${escapeHtml(classification.category)}\n`;
    response += `🎯 <b>Уверенность:</b> ${(classification.confidence * 100).toFixed(1)}%\n`;
    
    if (classification.suggestions && classification.suggestions.length > 0) {
      response += `\n💡 <b>Рекомендации:</b>\n`;
      classification.suggestions.forEach((suggestion, index) => {
        response += `${index + 1}. ${escapeHtml(suggestion)}\n`;
      });
    }

    await ctx.reply(response, { parse_mode: 'HTML' });
  } catch (error) {
    console.error('❌ Ошибка AI классификации:', error);
    await ctx.reply('❌ Ошибка при анализе сообщения. Проверьте настройки GigaChat.');
  }
}

// Обработка запроса напоминания
async function handleReminderRequest(ctx: any, userText: string) {
  await ctx.reply('🔧 Анализирую запрос о регламенте обслуживания...');
  
  try {
    // Используем GigaChat для ответа на вопросы о регламенте, без хардкода демо-данных
    const messages: Array<{role: 'system' | 'user' | 'assistant', content: string}> = [
      {
        role: 'system',
        content: `Ты эксперт по техническому обслуживанию различной техники: автомобилей, тракторов, спецтехники.
        Отвечай на вопросы о регламенте обслуживания конкретно и подробно.
        Если не знаешь точной информации о конкретной модели, честно скажи об этом и дай общие рекомендации.
        Используй эмодзи для наглядности.`
      },
      {
        role: 'user',
        content: userText
      }
    ];
    
    const response = await gigaChatService.chat(messages, { temperature: 0.7, maxTokens: 600 });
    
    await ctx.reply(`🔧 <b>Регламент обслуживания</b>\n\n${escapeHtml(response.content)}`, { parse_mode: 'HTML' });
  } catch (error) {
    console.error('❌ Ошибка генерации информации о регламенте:', error);
    await ctx.reply('❌ Ошибка при получении информации о регламенте обслуживания.');
  }
}

// Обработка общего вопроса
async function handleGeneralQuestion(ctx: BotContext, userText: string) {
  await ctx.reply('🤖 Думаю...');
  
  try {
    // Получаем историю чата
    const chatHistory = getChatHistory(ctx);
    
    // Формируем сообщения для GigaChat
    const messages: Array<{role: 'system' | 'user' | 'assistant', content: string}> = [
      {
        role: 'system',
        content: `Ты профессиональный помощник по автомобильному обслуживанию. 
        Отвечай дружелюбно, кратко и по делу. Используй эмодзи.
        Если не знаешь точный ответ, честно скажи об этом и предложи обратиться к специалисту.
        Учитывай контекст предыдущих сообщений в диалоге.`
      }
    ];
    
    // Добавляем историю чата (только последние сообщения)
    chatHistory.forEach(msg => {
      messages.push({
        role: msg.role,
        content: msg.content
      });
    });
    
    // Добавляем текущее сообщение пользователя
    messages.push({
      role: 'user',
      content: userText
    });
    
    const response = await gigaChatService.chat(messages, { temperature: 0.7, maxTokens: 500 });

    // Добавляем ответ бота в контекст
    addMessageToContext(ctx, 'assistant', response.content);
    
    // Отправляем без Markdown форматирования для безопасности
    await ctx.reply(`🤖 ${response.content}`);
  } catch (error) {
    console.error('❌ Ошибка AI ответа:', error);
    await ctx.reply('❌ Не могу ответить сейчас. Проверьте настройки GigaChat.');
  }
}



// Команда для принудительного обновления токена GigaChat
bot.command('tokenRefresh', async (ctx) => {
  try {
    await ctx.reply('🔄 Обновляю токен GigaChat...');
    
    // Получаем информацию о текущем токене
    const tokenInfo = gigaChatService.getTokenInfo();
    let statusMessage = `📊 <b>Статус токена до обновления:</b>\n`;
    statusMessage += `• Токен есть: ${tokenInfo.hasToken ? '✅' : '❌'}\n`;
    statusMessage += `• Истек: ${tokenInfo.isExpired ? '❌' : '✅'}\n`;
    if (tokenInfo.expiresAt) {
      statusMessage += `• Истекает: ${tokenInfo.expiresAt.toLocaleString('ru-RU')}\n`;
    }
    
    await ctx.reply(statusMessage, { parse_mode: 'HTML' });
    
    // Принудительно обновляем токен
    const success = await gigaChatService.forceRefreshToken();
    
    if (success) {
      const newTokenInfo = gigaChatService.getTokenInfo();
      let successMessage = `✅ <b>Токен успешно обновлен!</b>\n\n`;
      successMessage += `📊 <b>Новый статус:</b>\n`;
      successMessage += `• Токен есть: ${newTokenInfo.hasToken ? '✅' : '❌'}\n`;
      successMessage += `• Истек: ${newTokenInfo.isExpired ? '❌' : '✅'}\n`;
      if (newTokenInfo.expiresAt) {
        successMessage += `• Истекает: ${newTokenInfo.expiresAt.toLocaleString('ru-RU')}\n`;
      }
      
      await ctx.reply(successMessage, { parse_mode: 'HTML' });
    } else {
      await ctx.reply('❌ Не удалось обновить токен.\n\n💡 Проверьте:\n- CLIENT_ID и CLIENT_SECRET в .env\n- Интернет соединение\n- SSL сертификаты');
    }
  } catch (error) {
    console.error('❌ Ошибка обновления токена:', error);
    await ctx.reply('❌ Ошибка при обновлении токена GigaChat.');
  }
});

// Тест GigaChat подключения (оставляем как команду)
bot.command('test_gigachat', async (ctx) => {
  try {
    await ctx.reply('🧪 Тестирую подключение к GigaChat...');
    
    const success = await gigaChatService.testConnection();
    
    if (success) {
      await ctx.reply('✅ GigaChat работает отлично! 🇷🇺\n\nМожете использовать все AI команды.');
    } else {
      await ctx.reply('❌ Подключение к GigaChat не удалось.\n\n💡 Проверьте:\n- CLIENT_ID и CLIENT_SECRET в .env\n- Интернет соединение\n- SSL сертификаты');
    }
  } catch (error) {
    console.error('❌ Ошибка теста:', error);
    await ctx.reply('❌ Ошибка при тестировании GigaChat.');
  }
});

// ==================== ЗАПУСК ====================

async function start() {
  try {
    // Демо режим - без БД
    console.log('🧪 Демо режим: база данных отключена');

    // Тест GigaChat
    console.log('🧪 Тестирую GigaChat...');
    const gigaChatWorks = await gigaChatService.testConnection();
    if (gigaChatWorks) {
      console.log('✅ GigaChat подключен успешно!');
    } else {
      console.log('⚠️  GigaChat недоступен, проверьте настройки');
    }

    // Запуск бота
    await bot.launch();
    console.log('🚀 Бот с GigaChat запущен!');

    // Graceful shutdown
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));

  } catch (error) {
    console.error('❌ Ошибка запуска:', error);
    process.exit(1);
  }
}

start(); 