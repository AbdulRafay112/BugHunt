import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5500,http://127.0.0.1:5500')
  .split(',').map(origin => origin.trim()).filter(Boolean);

createApp({ origins }).listen(port, '127.0.0.1', () => {
  console.log(`Bug Hunt mock API at http://127.0.0.1:${port}`);
});
