// Downloads hand_landmarker.task to public/models and verifies SHA-256.
// First successful run on a machine with access prints the hash; paste it into EXPECTED_SHA256.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const URL_ = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const EXPECTED_SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const out = 'public/models/hand_landmarker.task';
const sha = (b) => createHash('sha256').update(b).digest('hex');

mkdirSync('public/models', { recursive: true });
if (existsSync(out) && (!EXPECTED_SHA256 || sha(readFileSync(out)) === EXPECTED_SHA256)) {
  console.log('model already present'); process.exit(0);
}
try {
  const res = await fetch(URL_);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const h = sha(buf);
  console.log('sha256 ' + h);
  if (EXPECTED_SHA256 && h !== EXPECTED_SHA256) throw new Error('SHA-256 mismatch');
  writeFileSync(out, buf);
  console.log('saved ' + out + ' (' + buf.length + ' bytes)');
} catch (e) {
  console.error('fetch-models failed: ' + e.message);
  process.exit(1);
}
