import { Telegraf, Context, session } from 'telegraf';
import { message } from 'telegraf/filters';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import { UserService } from './services/UserService.js';
import { GigaChatService } from './services/GigaChatService.js';
// import { logger } from './utils/logger.js';
// import { createMainKeyboard, createVehicleKeyboard } from './utils/keyboards.js';
import type { BotContext, SessionData } from './types/bot.js';

// Загружаем переменные окружения
dotenv.config();

// Инициализация
const prisma = new PrismaClient();
const bot = new Telegraf<BotContext>(process.env.BOT_TwOKEN!);
const app = express();

// Сервисы
const userService = new UserService(prisma);
// const vehicleService = new VehicleService(prisma);
// const maintenanceService = new MaintenanceService(prisma);
// const notificationService = new NotificationService(prisma, bot);
// const analyticsService = new AnalyticsService(prisma);

// GigaChat сервис
const gigaChatService = new GigaChatService({
  clientId: process.env.GIGACHAT_CLIENT_ID!,
  clientSecret: process.env.GIGACHAT_CLIENT_SECRET!,
  scope: process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS',
  baseUrl: process.env.GIGACHAT_BASE_URL
});

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Session middleware
bot.use(session({
  defaultSession(): SessionData {
    return {
      step: null,
      data: {}
    };
  }
}));

// Middleware для логирования
bot.use(async (ctx, next) => {
  const start = Date.now();
  logger.info(`Incoming update from ${ctx.from?.username || ctx.from?.id}`, {
    updateType: ctx.updateType,
    chatType: ctx.chat?.type
  });
  
  await analyticsService.trackEvent(
    ctx.from?.id || 0,
    'COMMAND_USED',
    {
      command: 'text' in ctx.message ? ctx.message.text : ctx.updateType,
      chatType: ctx.chat?.type
    }
  );
  
  await next();
  
  const duration = Date.now() - start;
  logger.info(`Request processed in ${duration}ms`);
});

// Error handling
bot.catch((err, ctx) => {
  logger.error('Bot error occurred', {
    error: err.message,
    stack: err.stack,
    userId: ctx.from?.id,
    updateType: ctx.updateType
  });
  
  ctx.reply('Произошла ошибка. Попробуйте позже или обратитесь в поддержку.');
});

// ==================== КОМАНДЫ ====================

// Команда /start
bot.start(async (ctx) => {
  try {
    const user = await userService.findOrCreateUser({
      telegramId: BigInt(ctx.from.id),
      username: ctx.from.username,
      firstName: ctx.from.first_name,
      languageCode: ctx.from.language_code || 'ru'
    });

    await analyticsService.trackEvent(user.id, 'SESSION_STARTED');

    const welcomeMessage = `🚗 *Добро пожаловать в Car Service Bot!*

Я помогу вам следить за обслуживанием автомобиля:
• 📅 Напоминания о ТО по пробегу
• 📋 Ведение истории работ
• 💰 Учет расходов на обслуживание
• 📊 Статистика и аналитика

*Команды:*
/add_car - Добавить автомобиль
/my_cars - Мои автомобили
/add_service - Записать ТО
/schedule - График обслуживания
/stats - Статистика расходов
/help - Справка

Начните с добавления вашего автомобиля! 👇`;

    await ctx.reply(welcomeMessage, {
      parse_mode: 'Markdown',
      reply_markup: createMainKeyboard()
    });

  } catch (error) {
    logger.error('Error in start command', { error, userId: ctx.from.id });
    await ctx.reply('Произошла ошибка при запуске. Попробуйте еще раз.');
  }
});

// Команда /help
bot.help(async (ctx) => {
  const helpMessage = `🆘 *Справка по Car Service Bot*

*Основные команды:*
/start - Начать работу с ботом
/add_car - Добавить новый автомобиль
/my_cars - Посмотреть список автомобилей
/add_service - Записать выполненное ТО
/schedule - Посмотреть график обслуживания
/stats - Статистика расходов
/settings - Настройки профиля
/feedback - Обратная связь

*Как пользоваться:*
1. Добавьте свой автомобиль командой /add_car
2. Записывайте выполненные работы через /add_service
3. Получайте напоминания о приближающемся ТО
4. Просматривайте статистику расходов

*Поддержка:* @support_bot`;

  await ctx.reply(helpMessage, { parse_mode: 'Markdown' });
});

// ==================== ДОБАВЛЕНИЕ АВТОМОБИЛЯ ====================

bot.command('add_car', async (ctx) => {
  ctx.session.step = 'waiting_make';
  ctx.session.data = {};
  
  await ctx.reply('🚙 *Добавление автомобиля*\n\nВведите марку автомобиля:', {
    parse_mode: 'Markdown'
  });
});

// ==================== МОИ АВТОМОБИЛИ ====================

bot.command('my_cars', async (ctx) => {
  try {
    const user = await userService.findByTelegramId(BigInt(ctx.from.id));
    if (!user) {
      await ctx.reply('Пользователь не найден. Выполните команду /start');
      return;
    }

    const vehicles = await vehicleService.getUserVehicles(user.id);
    
    if (vehicles.length === 0) {
      await ctx.reply('У вас пока нет добавленных автомобилей.\n\nДобавьте первый автомобиль командой /add_car');
      return;
    }

    let message = '🚗 *Ваши автомобили:*\n\n';
    
    for (const vehicle of vehicles) {
      const nextServices = await maintenanceService.getUpcomingServices(vehicle.id, 3);
      const nextServiceText = nextServices.length > 0 
        ? `\n🔧 Следующее ТО: ${nextServices[0].description} через ${nextServices[0].nextServiceKm - vehicle.currentMileage} км`
        : '\n✅ Все ТО выполнены';

      message += `*${vehicle.make} ${vehicle.model}* (${vehicle.year})\n`;
      message += `📊 Пробег: ${vehicle.currentMileage.toLocaleString()} км`;
      message += nextServiceText + '\n\n';
    }

    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: createVehicleKeyboard(vehicles)
    });

  } catch (error) {
    logger.error('Error in my_cars command', { error, userId: ctx.from.id });
    await ctx.reply('Произошла ошибка при получении списка автомобилей.');
  }
});

// ==================== ДОБАВЛЕНИЕ ЗАПИСИ ТО ====================

bot.command('add_service', async (ctx) => {
  try {
    const user = await userService.findByTelegramId(BigInt(ctx.from.id));
    if (!user) {
      await ctx.reply('Пользователь не найден. Выполните команду /start');
      return;
    }

    const vehicles = await vehicleService.getUserVehicles(user.id);
    
    if (vehicles.length === 0) {
      await ctx.reply('У вас нет автомобилей. Сначала добавьте автомобиль командой /add_car');
      return;
    }

    if (vehicles.length === 1) {
      ctx.session.step = 'selecting_service_type';
      ctx.session.data = { vehicleId: vehicles[0].id };
      
      await ctx.reply(`🔧 *Запись ТО для ${vehicles[0].make} ${vehicles[0].model}*\n\nВыберите тип работ:`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🛢 Замена масла', callback_data: 'service_oil_change' }],
            [{ text: '🔧 Замена фильтров', callback_data: 'service_filters' }],
            [{ text: '🚗 Тормозная система', callback_data: 'service_brakes' }],
            [{ text: '⚙️ Другое', callback_data: 'service_other' }]
          ]
        }
      });
    } else {
      ctx.session.step = 'selecting_vehicle';
      await ctx.reply('Выберите автомобиль:', {
        reply_markup: createVehicleKeyboard(vehicles, 'service')
      });
    }

  } catch (error) {
    logger.error('Error in add_service command', { error, userId: ctx.from.id });
    await ctx.reply('Произошла ошибка при добавлении записи ТО.');
  }
});

// ==================== ОБРАБОТКА ТЕКСТОВЫХ СООБЩЕНИЙ ====================

bot.on(message('text'), async (ctx) => {
  const text = ctx.message.text;
  const session = ctx.session;

  try {
    switch (session.step) {
      case 'waiting_make':
        session.data.make = text;
        session.step = 'waiting_model';
        await ctx.reply('📝 Введите модель автомобиля:');
        break;

      case 'waiting_model':
        session.data.model = text;
        session.step = 'waiting_year';
        await ctx.reply('📅 Введите год выпуска:');
        break;

      case 'waiting_year':
        const year = parseInt(text);
        if (isNaN(year) || year < 1900 || year > new Date().getFullYear() + 1) {
          await ctx.reply('❌ Некорректный год. Введите год от 1900 до текущего:');
          return;
        }
        session.data.year = year;
        session.step = 'waiting_mileage';
        await ctx.reply('🛣 Введите текущий пробег (км):');
        break;

      case 'waiting_mileage':
        const mileage = parseInt(text.replace(/[^\d]/g, ''));
        if (isNaN(mileage) || mileage < 0) {
          await ctx.reply('❌ Некорректный пробег. Введите число больше 0:');
          return;
        }
        session.data.currentMileage = mileage;
        
        // Сохраняем автомобиль
        const user = await userService.findByTelegramId(BigInt(ctx.from.id));
        const vehicle = await vehicleService.addVehicle(user!.id, session.data);
        
        // Создаем базовый регламент
        await maintenanceService.createDefaultSchedule(vehicle.id, session.data.make, session.data.model);
        
        await analyticsService.trackEvent(user!.id, 'VEHICLE_ADDED', {
          make: session.data.make,
          model: session.data.model,
          year: session.data.year
        });

        session.step = null;
        session.data = {};

        await ctx.reply(`✅ *Автомобиль добавлен!*\n\n🚗 ${session.data.make} ${session.data.model} ${session.data.year}\n📊 Пробег: ${mileage.toLocaleString()} км\n\nБазовый регламент обслуживания создан. Используйте /schedule чтобы посмотреть график ТО.`, {
          parse_mode: 'Markdown',
          reply_markup: createMainKeyboard()
        });
        break;

      case 'waiting_service_cost':
        const cost = parseFloat(text.replace(/[^\d.,]/g, '').replace(',', '.'));
        if (isNaN(cost) || cost < 0) {
          await ctx.reply('❌ Некорректная стоимость. Введите число:');
          return;
        }
        session.data.cost = cost;
        session.step = 'waiting_service_description';
        await ctx.reply('📝 Введите описание работ (необязательно) или отправьте /skip:');
        break;

      case 'waiting_service_description':
        session.data.description = text === '/skip' ? null : text;
        
        // Сохраняем запись ТО
        await maintenanceService.addServiceRecord({
          vehicleId: session.data.vehicleId,
          serviceType: session.data.serviceType,
          mileage: session.data.mileage,
          cost: session.data.cost,
          description: session.data.description
        });

        session.step = null;
        session.data = {};

        await ctx.reply('✅ Запись о техобслуживании добавлена!\n\nГрафик следующих ТО обновлен.', {
          reply_markup: createMainKeyboard()
        });
        break;

      default:
        await ctx.reply('Команда не распознана. Используйте /help для получения списка команд.');
    }

  } catch (error) {
    logger.error('Error processing text message', { error, text, userId: ctx.from.id });
    await ctx.reply('Произошла ошибка при обработке сообщения.');
  }
});

// ==================== CALLBACK HANDLERS ====================

bot.action(/^service_(.+)$/, async (ctx) => {
  const serviceType = ctx.match[1];
  ctx.session.data.serviceType = serviceType;
  ctx.session.step = 'waiting_service_mileage';
  
  await ctx.editMessageText('📊 Введите пробег на момент выполнения работ:');
});

// ==================== CRON ЗАДАЧИ ====================

// Проверка напоминаний каждый день в 9:00
import { CronJob } from 'cron';

const reminderJob = new CronJob('0 9 * * *', async () => {
  logger.info('Running daily reminder check');
  await notificationService.checkDailyReminders();
}, null, true, 'Europe/Moscow');

// ==================== EXPRESS СЕРВЕР ====================

app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.get('/stats', async (req, res) => {
  try {
    const stats = await analyticsService.getBasicStats();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== ЗАПУСК ====================

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    // Подключение к БД
    await prisma.$connect();
    logger.info('Database connected');

    // Запуск бота
    await bot.launch();
    logger.info('Bot started');

    // Запуск веб-сервера
    app.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
    });

    // Graceful shutdown
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));

  } catch (error) {
    logger.error('Failed to start application', { error });
    process.exit(1);
  }
}

start(); 