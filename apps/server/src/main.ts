import { createApp } from './app.js';
import { engineAvailable, getRuntimeConfig, loadEnv } from './config/env.js';

loadEnv();

const config = getRuntimeConfig();
const app = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`[deepfish] API  http://${config.host}:${config.port}`);
  console.log(`[deepfish] engine ${engineAvailable() ? 'ready' : 'missing'}`);
  console.log(`[deepfish] llm ${config.llmConfigured ? 'configured' : 'not configured'}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
