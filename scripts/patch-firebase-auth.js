import fs from 'fs';
import path from 'path';

function patchFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf-8');
  let changed = false;

  const patterns = [
    /debugAssert\(this\.pendingPromise,\s*['"]Pending promise was never set['"]\);/g,
    /index\.debugAssert\(this\.pendingPromise,\s*['"]Pending promise was never set['"]\);/g,
    /totp\.debugAssert\(this\.pendingPromise,\s*['"]Pending promise was never set['"]\);/g,
    /register\.debugAssert\(this\.pendingPromise,\s*['"]Pending promise was never set['"]\);/g,
  ];

  for (const pattern of patterns) {
    if (pattern.test(content)) {
      content = content.replace(pattern, 'if (!this.pendingPromise) return;');
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf-8');
    console.log(`[Patch] Successfully patched: ${filePath}`);
  }
}

function walkDir(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath);
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      patchFile(fullPath);
    }
  }
}

const authDir = path.resolve('node_modules/@firebase/auth');
walkDir(authDir);

// Also remove vite cache so prebundled vite deps pick up the patch
const viteCacheDir = path.resolve('node_modules/.vite');
if (fs.existsSync(viteCacheDir)) {
  fs.rmSync(viteCacheDir, { recursive: true, force: true });
  console.log('[Patch] Cleared node_modules/.vite cache');
}

console.log('[Patch] Firebase Auth patch applied successfully');
