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
