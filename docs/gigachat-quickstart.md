# ⚡ GigaChat - Быстрый старт миграции

## 🎯 **Основные команды**

### 1. Подготовка SSL сертификатов
```bash
# Скачать российские сертификаты
wget https://gu-st.ru/content/Other/doc/russian_trusted_root_ca_pem.crt
wget https://gu-st.ru/content/Other/doc/russian_trusted_sub_ca_pem.crt

# Установить в систему (Linux/Mac)
export NODE_EXTRA_CA_CERTS=$(pwd)/russian_trusted_root_ca_pem.crt
```

### 2. Замена зависимостей
```bash
# Удалить OpenAI
npm uninstall openai

# Установить GigaChat клиент
npm install axios uuid
# или официальный SDK (если доступен)
npm install @sber-ai/gigachat-api
```

### 3. Обновление переменных окружения
```bash
# Добавить в .env
GIGACHAT_CLIENT_ID=your_client_id_here
GIGACHAT_CLIENT_SECRET=your_client_secret_here
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_BASE_URL=https://gigachat.devices.sberbank.ru/api/v1
NODE_EXTRA_CA_CERTS=/path/to/russian_trusted_root_ca_pem.crt
```

---

## 🔗 **Важные ссылки**

- **Регистрация GigaChat**: https://developers.sber.ru
- **Документация API**: https://developers.sber.ru/docs/ru/gigachat/overview
- **Российские сертификаты**: https://www.gosuslugi.ru/crt
- **План миграции**: [./gigachat-migration-plan.md](./gigachat-migration-plan.md)

---

## 🚀 **Первые шаги**

1. ✅ Получить учетные данные на [developers.sber.ru](https://developers.sber.ru)
2. ✅ Скачать и настроить SSL сертификаты
3. ✅ Обновить dependencies в package.json
4. ✅ Создать GigaChatService
5. ✅ Протестировать подключение

---

## 🤖 **Пример использования**

```typescript
// Простой тест подключения
const gigaChat = new GigaChatService({
  clientId: process.env.GIGACHAT_CLIENT_ID!,
  clientSecret: process.env.GIGACHAT_CLIENT_SECRET!,
  scope: 'GIGACHAT_API_PERS'
});

const response = await gigaChat.chat([
  { role: 'user', content: 'Привет! Расскажи о замене масла в автомобиле.' }
]);

console.log(response.content);
```

---

## ⚠️ **Частые проблемы**

### SSL сертификаты
```bash
# Ошибка: certificate verify failed
export NODE_TLS_REJECT_UNAUTHORIZED=0  # только для тестов!
# Правильное решение: установить российские сертификаты
```

### Аутентификация
```bash
# Проверить scope для персональных аккаунтов
GIGACHAT_SCOPE=GIGACHAT_API_PERS

# Для корпоративных
GIGACHAT_SCOPE=GIGACHAT_API_CORP
```

### Rate Limits
```typescript
// Добавить retry логику
const response = await retry(() => 
  gigaChat.chat(messages), 
  { maxRetries: 3, delay: 1000 }
);
```

---

**💪 Удачи в миграции! GigaChat ждет.** 🇷🇺 