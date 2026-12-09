import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createApiRouter } from './server/apiRouter.js';
import { createAuthRouter } from './src-server/authRoutes.js';
import { createGlobalApiAuthGuard, resolveSessionUser } from './src-server/authMiddleware.js';
import { ensureAuthInitialized } from './src-server/authDb.js';
import { refreshMacroData } from './src-server/macroData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env manually without dotenv dependency
function loadEnvFile() {
  const envPaths = [
    path.resolve(__dirname, '.env.local'),
    path.resolve(__dirname, '.env'),
    path.resolve(process.cwd(), '.env')
  ];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, 'utf-8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const [key, ...vals] = trimmed.split('=');
            const k = key.trim();
            const v = vals.join('=').trim().replace(/^["']|["']$/g, '');
            if (!process.env[k]) {
              process.env[k] = v;
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }
  }
}
loadEnvFile();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

const distDir = path.resolve(__dirname, 'dist');
const PORT = parseInt(process.env.PORT || '80', 10);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.set('trust proxy', 1);

// CORS headers (same-origin / credential-safe)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

// 1. Auth & Admin User Management routes (/api/auth/*, /api/admin/*)
app.use('/api', createAuthRouter());

// 2. Global API session gate (every other /api/* route requires an active authenticated session)
app.use('/api', createGlobalApiAuthGuard());

// 3. Mount /api/macro, /api/plans, /api/sources, and /api/kam Express router
app.use('/api', createApiRouter());

// 4. Existing dynamic Vercel-style /api/* function handlers
app.use('/api', express.json({ limit: '5mb' }), async (req, res, next) => {
  try {
    const cleanPath = (req.path || '').replace(/^\/+/, '');
    if (!cleanPath) return next();

    const moduleRel = `api/${cleanPath}`;
    const candidatePaths = [
      path.resolve(__dirname, moduleRel + '.js'),
      path.resolve(process.cwd(), moduleRel + '.js')
    ];
    const modulePath = candidatePaths.find(p => fs.existsSync(p));

    if (!modulePath) {
      return res.status(404).json({ error: `API route not found: /api/${cleanPath}` });
    }

    const moduleUrl = pathToFileURL(modulePath).href + '?t=' + Date.now();
    const { default: handler } = await import(moduleUrl);
    await handler(req, res);
  } catch (err) {
    console.error(`[server.js] Error in /api${req.path}:`, err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message || 'Internal Server Error' });
    }
  }
});

// 5. Direct data folder serving (block /data-source/uploads and /data-source/plans, require auth for data files)
app.use(async (req, res, next) => {
  const pathname = decodeURIComponent(req.path || '/');
  if (pathname.startsWith('/data-source/uploads') || pathname.startsWith('/data-source/plans')) {
    return res.status(403).json({ error: 'Direct access forbidden' });
  }
  if (pathname.startsWith('/data-source/') || pathname.startsWith('/data-cache/') || pathname.startsWith('/data/')) {
    const sess = await resolveSessionUser(req);
    if (!sess.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const rel = pathname.replace(/^\//, '');
    const dataCandidates = [
      path.resolve(__dirname, rel),
      path.resolve(__dirname, 'public', rel),
      path.resolve(distDir, rel)
    ];
    for (const cand of dataCandidates) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        const ext = path.extname(cand).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        return fs.createReadStream(cand).pipe(res);
      }
    }
  }
  next();
});

// 4. Static files from dist/ + SPA fallback
app.use((req, res) => {
  const pathname = decodeURIComponent(req.path || '/');
  const filePath = path.join(distDir, pathname === '/' ? 'index.html' : pathname);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    return fs.createReadStream(filePath).pipe(res);
  }

  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return fs.createReadStream(indexPath).pipe(res);
  }

  res.status(404).send('Not found. Please run "npm run build" first to generate the production dist/ bundle.');
});

app.listen(PORT, HOST, () => {
  console.log(`====================================================`);
  console.log(` Mobileum Telecom Intelligence Platform`);
  console.log(` Running on: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(` Environment: DATA_SOURCE=${process.env.DATA_SOURCE || 'json'}`);
  console.log(` Serving static bundle from: ${distDir}`);
  console.log(`====================================================`);
  // Initialize auth tables & permanent OWNER_EMAILS rows on server start (non-blocking)
  ensureAuthInitialized().catch(err => {
    console.warn('[server.js] Initial auth DB sync failed (will retry on first request):', err.message);
  });
  // Refresh live macro demographics cache on server start (non-blocking)
  refreshMacroData().catch(err => {
    console.warn('[server.js] Initial macro refresh failed (will use cache if available):', err.message);
  });
});
