import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { loadConfig } from './config.js';
import { FirestoreRepository } from './db/firestore.js';
import { MemoryRepository } from './db/memory.js';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const repo =
  config.STORE_MODE === 'memory'
    ? new MemoryRepository()
    : new FirestoreRepository(config.GOOGLE_CLOUD_PROJECT);

const clientDist = path.resolve(__dirname, '../../client/dist');
const app = createApp({ config, repo, staticDir: clientDist });

app.listen(config.PORT, '0.0.0.0', () => {
  console.log(
    `Personal Command Centre API listening on http://0.0.0.0:${config.PORT} (store=${config.STORE_MODE})`,
  );
});
