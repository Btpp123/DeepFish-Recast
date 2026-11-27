import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TARGETS = ['dist', 'apps/web/dist', 'apps/server/dist', 'logs'];
const BINARY_EXTENSIONS = new Set([
  '.exe', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.otf', '.zip', '.gz',
]);

function readConfiguredKey() {
  const envPath = path.join(ROOT, '.env');
  if (!existsSync(envPath)) return '';

  const text = readFileSync(envPath, 'utf8');
  const match = /^DEEPSEEK_API_KEY=(.*)$/m.exec(text);
  return match?.[1]?.trim() ?? '';
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walk(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, files);
      continue;
    }
    if (!entry.isFile()) continue;
    if (BINARY_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;

    const stats = statSync(fullPath);
    if (stats.size > 10 * 1024 * 1024) continue;
    files.push(fullPath);
  }
  return files;
}

const configuredKey = readConfiguredKey();
const patterns = [/sk-[A-Za-z0-9_-]{12,}/g];
if (configuredKey) patterns.push(new RegExp(escapeRegExp(configuredKey), 'g'));

const existingTargets = TARGETS
  .map((target) => path.join(ROOT, target))
  .filter((target) => existsSync(target));

if (existingTargets.length === 0) {
  console.log('[check:secrets] no build artifacts or logs found; nothing to scan');
  process.exit(0);
}

const files = existingTargets.flatMap((target) => {
  const stats = statSync(target);
  return stats.isDirectory() ? walk(target) : [target];
});

const hits = [];

for (const file of files) {
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (content.includes('\u0000')) continue;

  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) {
      hits.push(path.relative(ROOT, file));
      break;
    }
  }
}

const scannedTargets = existingTargets.map((target) => path.relative(ROOT, target) || '.').join(', ');
console.log(`[check:secrets] scanned ${files.length} files in ${scannedTargets}`);

if (hits.length > 0) {
  console.error(`[check:secrets] ${hits.length} hit(s):`);
  for (const hit of hits.slice(0, 20)) console.error(`  - ${hit}`);
  process.exit(1);
}

console.log('[check:secrets] 0 hits');
