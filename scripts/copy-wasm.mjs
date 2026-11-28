// Copies the MediaPipe wasm runtime into public/mediapipe/wasm (self-hosted, no CDN at runtime).
import { cpSync, mkdirSync, existsSync } from 'node:fs';

const src = 'node_modules/@mediapipe/tasks-vision/wasm';
const dst = 'public/mediapipe/wasm';
if (!existsSync(src)) { console.error('Missing ' + src + '. Run npm ci first.'); process.exit(1); }
mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log('wasm copied to ' + dst);
