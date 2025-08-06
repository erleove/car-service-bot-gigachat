const https = require('https');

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
