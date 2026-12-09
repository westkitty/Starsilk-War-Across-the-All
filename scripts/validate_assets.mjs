import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const failures = [];
const ok = (msg) => console.log(`PASS  ${msg}`);
const fail = (msg) => {
  console.error(`FAIL  ${msg}`);
  failures.push(msg);
};

// 1. Validate ASSET_MANIFEST.json entries, SHA-256 hashes, and glTF 2.0 binary magic
const manifestPath = path.join(ROOT, 'ASSET_MANIFEST.json');
if (!fs.existsSync(manifestPath)) {
  fail('Missing ASSET_MANIFEST.json');
} else {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const asset of manifest.assets || []) {
    const filePath = path.join(ROOT, asset.runtimeUri);
    if (!fs.existsSync(filePath)) {
      fail(`Missing manifest runtimeUri: ${asset.runtimeUri}`);
      continue;
    }
    const buf = fs.readFileSync(filePath);
    if (asset.category === 'drakken-glb') {
      const magic = buf.readUInt32LE(0);
      const version = buf.readUInt32LE(4);
      if (magic !== 0x46546c67 || version !== 2) {
        fail(`Invalid glTF 2.0 binary header in ${asset.runtimeUri}`);
      } else {
        ok(`glTF 2.0 binary header valid: ${asset.runtimeUri}`);
      }
    }
    if (asset.runtimeSha256) {
      const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
      if (actualSha !== asset.runtimeSha256) {
        fail(`SHA-256 mismatch for ${asset.runtimeUri}: expected ${asset.runtimeSha256}, got ${actualSha}`);
      } else {
        ok(`SHA-256 verified: ${asset.runtimeUri} (${buf.length} B)`);
      }
    }
  }
}

// 2. Validate public/assets/draxis/registry.json completeness and canon breakdown
const registryPath = path.join(ROOT, 'public/assets/draxis/registry.json');
if (!fs.existsSync(registryPath)) {
  fail('Missing public/assets/draxis/registry.json');
} else {
  const reg = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const entries = reg.entries || [];
  if (entries.length !== 65) {
    fail(`Expected 65 DRAXIS entries, found ${entries.length}`);
  } else {
    ok('DRAXIS registry has 65 entries');
  }
  const counts = {};
  for (const e of entries) {
    counts[e.canonStatus] = (counts[e.canonStatus] || 0) + 1;
    if (e.runtimeStatus === 'RUNTIME_PACKAGED') {
      const rel = e.glbPath.replace(/^\.\//, 'public/');
      if (!fs.existsSync(path.join(ROOT, rel))) {
        fail(`Packaged entry ${e.id} missing GLB at ${rel}`);
      }
    }
  }
  const expected = {
    'canon-core-35': 35,
    'canon-locked-expansion': 2,
    'origin-companion': 2,
    'provisional-expansion': 21,
    'experimental-variant': 5,
  };
  for (const [k, v] of Object.entries(expected)) {
    if (counts[k] !== v) {
      fail(`Registry canonStatus ${k}: expected ${v}, got ${counts[k] || 0}`);
    }
  }
  ok(`DRAXIS canonStatus counts verified: ${JSON.stringify(counts)}`);
}

// 3. Public-repository privacy & canon guard scan
const PRIVATE_PATTERNS = [
  /drive\.google\.com/i,
  /docs\.google\.com/i,
  /17qynFBnVGxZLR61F/,
  /1yTT96WEY2Ia6a40g/,
  /1mSC7OBpwn1GtrimK/,
  /1mzt0OBuUEAfhT7_0/,
  /17a7rJo0dgvzkpoKj/,
  /1VDYOL_gqsL_ou4MF/,
  /1Hibi97ZYky9rhI0W/,
  /1Cdni6r4ugk7aOCsN/,
  /15F12uiOAx3T55qAB/,
  /1NJ0mD-qEDE8o2_cw/,
  /10IDvj1eS_Uv7R_Mg/,
  /1fgw97pIynbJgfCDx/,
  /digitalghosts269/i,
];

const FORBIDDEN_RUNTIME_STRINGS = [
  /WordStreamer/,
  /\b17-year\b/i,
  /\bseventeen-year\b/i,
  /\bDexter\b/,
  /\bSmudge\b/,
];

const IGNORE_DIRS = new Set(['node_modules', 'dist', '.git', 'e2e-output', 'private-intake', 'quarantine']);
const TEXT_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.html', '.css', '.yml', '.yaml']);

function walk(dir, files = []) {
  for (const name of fs.readdirSync(dir)) {
    if (IGNORE_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, files);
    else if (TEXT_EXTS.has(path.extname(name))) files.push(full);
  }
  return files;
}

const repoFiles = walk(ROOT);
let privacyHits = 0;
let runtimeCanonHits = 0;
for (const file of repoFiles) {
  const rel = path.relative(ROOT, file);
  if (rel === 'scripts/validate_assets.mjs' || rel === 'package-lock.json') continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const rx of PRIVATE_PATTERNS) {
    if (rx.test(text)) {
      fail(`Private archive URL/ID leak (${rx}) detected in ${rel}`);
      privacyHits++;
    }
  }
  const inRuntime =
    rel === 'index.html' ||
    rel.startsWith('src/') ||
    rel.startsWith('public/') ||
    rel.startsWith('.agents/');
  if (inRuntime) {
    for (const rx of FORBIDDEN_RUNTIME_STRINGS) {
      if (rx.test(text)) {
        fail(`Forbidden runtime canon/mascot token (${rx}) detected in ${rel}`);
        runtimeCanonHits++;
      }
    }
  }
}
if (privacyHits === 0) ok(`Public privacy scan clean across ${repoFiles.length} repository files`);
if (runtimeCanonHits === 0) ok('Runtime canon/mascot scan clean');

if (failures.length > 0) {
  console.error(`\nAsset/Privacy Validation FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log('\nAsset/Privacy Validation PASSED');
