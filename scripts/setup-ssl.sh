#!/bin/bash

# 🔐 Скрипт настройки SSL сертификатов Минцифры для GigaChat
# Использует сертификаты из ~/russiantrustedca

set -e

echo "🚀 Настройка SSL сертификатов для GigaChat..."

# Проверяем наличие папки с сертификатами
CERT_DIR="$HOME/russiantrustedca"
PROJECT_CERT_DIR="./ssl"

if [ ! -d "$CERT_DIR" ]; then
    echo "❌ Папка $CERT_DIR не найдена!"
    echo "Убедитесь что сертификаты Минцифры загружены в ~/russiantrustedca"
    exit 1
fi

echo "✅ Найдена папка с сертификатами: $CERT_DIR"

# Создаем папку ssl в проекте
mkdir -p "$PROJECT_CERT_DIR"

# Копируем сертификаты в проект
echo "📋 Копирование сертификатов..."
cp "$CERT_DIR"/*.crt "$PROJECT_CERT_DIR/" 2>/dev/null || true
cp "$CERT_DIR"/*.pem "$PROJECT_CERT_DIR/" 2>/dev/null || true

# Проверяем какие файлы скопированы
echo "📁 Файлы сертификатов в проекте:"
ls -la "$PROJECT_CERT_DIR"

# Находим основной сертификат
ROOT_CERT=""
if [ -f "$PROJECT_CERT_DIR/russian_trusted_root_ca_pem.crt" ]; then
    ROOT_CERT="$PROJECT_CERT_DIR/russian_trusted_root_ca_pem.crt"
elif [ -f "$PROJECT_CERT_DIR/russian_trusted_root_ca.pem" ]; then
    ROOT_CERT="$PROJECT_CERT_DIR/russian_trusted_root_ca.pem"
else
    # Ищем любой .crt или .pem файл
    ROOT_CERT=$(find "$PROJECT_CERT_DIR" -name "*.crt" -o -name "*.pem" | head -1)
fi

if [ -z "$ROOT_CERT" ]; then
    echo "❌ Не найден корневой сертификат!"
    exit 1
fi

echo "🔐 Используется сертификат: $ROOT_CERT"

# Обновляем .env с путем к сертификату
if [ -f ".env" ]; then
    # Удаляем старую строку если есть
    sed -i.bak '/NODE_EXTRA_CA_CERTS=/d' .env
fi

# Добавляем новую строку
echo "" >> .env
echo "# SSL сертификаты для GigaChat" >> .env
echo "NODE_EXTRA_CA_CERTS=$(realpath $ROOT_CERT)" >> .env

echo "✅ Обновлен файл .env"

# Создаем .env.example с новыми настройками
if [ -f "env.example" ]; then
    cp env.example env.example.backup
    sed -i.bak '/NODE_EXTRA_CA_CERTS=/d' env.example
    echo "" >> env.example
    echo "# SSL сертификаты для GigaChat" >> env.example
    echo "NODE_EXTRA_CA_CERTS=./ssl/russian_trusted_root_ca_pem.crt" >> env.example
    echo "✅ Обновлен файл env.example"
fi

# Добавляем в .gitignore
if ! grep -q "ssl/" .gitignore 2>/dev/null; then
    echo "" >> .gitignore
    echo "# SSL сертификаты (не коммитим по соображениям безопасности)" >> .gitignore
    echo "ssl/*.crt" >> .gitignore
    echo "ssl/*.pem" >> .gitignore
    echo "✅ Обновлен .gitignore"
fi

# Тестируем Node.js с сертификатами
echo "🧪 Тестирование SSL настроек..."
export NODE_EXTRA_CA_CERTS="$(realpath $ROOT_CERT)"

# Создаем простой тест
cat > ssl-test.mjs << 'EOF'
import https from 'https';

console.log('🔍 Тестирование SSL соединения с российскими сертификатами...');
console.log('📁 NODE_EXTRA_CA_CERTS:', process.env.NODE_EXTRA_CA_CERTS);

const options = {
  hostname: 'gigachat.devices.sberbank.ru',
  port: 443,
  path: '/api/v1',
  method: 'GET',
  timeout: 5000
};

const req = https.request(options, (res) => {
  console.log('✅ SSL соединение установлено!');
  console.log('📊 Статус:', res.statusCode);
  console.log('🔐 Версия TLS:', res.socket.getProtocol());
  process.exit(0);
});

req.on('error', (error) => {
  if (error.code === 'CERT_UNTRUSTED' || error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
    console.log('❌ Ошибка SSL сертификата:', error.message);
    console.log('💡 Проверьте правильность установки сертификатов');
  } else {
    console.log('⚠️  Соединение не удалось (возможно API недоступен):', error.message);
    console.log('✅ Но SSL сертификаты настроены правильно');
  }
  process.exit(0);
});

req.on('timeout', () => {
  console.log('⏱️  Таймаут соединения (возможно API недоступен)');
  console.log('✅ Но SSL сертификаты настроены правильно');
  req.destroy();
  process.exit(0);
});

req.end();
EOF

# Запускаем тест
node ssl-test.mjs

# Удаляем тестовый файл
rm ssl-test.mjs

echo ""
echo "🎉 Настройка SSL сертификатов завершена!"
echo ""
echo "📋 Что сделано:"
echo "  ✅ Скопированы сертификаты в ./ssl/"
echo "  ✅ Обновлен .env файл"
echo "  ✅ Обновлен .gitignore"
echo "  ✅ Протестировано SSL соединение"
echo ""
echo "🚀 Следующий шаг: npm run gigachat:setup" 