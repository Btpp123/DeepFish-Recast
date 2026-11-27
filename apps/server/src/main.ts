import { createApp } from './app.js';
import { getRuntimeConfig, loadEnv } from './config/env.js';
import { closeEngine, getEngine } from './engine/index.js';
import { getLlmStatus } from './llm/status.js';

loadEnv();

const config = getRuntimeConfig();
const engine = getEngine();
const app = createApp({ engine });

const server = app.listen(config.port, config.host, () => {
  console.log(`[deepfish] API  http://${config.host}:${config.port}`);
  console.log(`[deepfish] engine ${engine.isAvailable() ? 'ready' : 'missing'}`);
  console.log(`[deepfish] llm ${getLlmStatus().configured ? 'configured' : 'not configured'}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    closeEngine();
    server.close(() => process.exit(0));
  });
}
