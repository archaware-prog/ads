import express from 'express';
import type { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function validateExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid VAST URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// VAST URLs are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }
  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Private IP addresses are not permitted.');
  }
  try {
    const resolved = await dns.lookup(hostname);
    if (isPrivateIp(resolved.address)) {
      throw new Error('Resolved IP address is in a restricted range.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted range')) {
      throw err;
    }
    // Allow fetch to surface DNS error naturally if external DNS lookup fails transiently
  }
  return parsed;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/vast', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing required "url" query parameter.' });
      return;
    }

    let targetUrl: URL;
    try {
      targetUrl = await validateExternalUrl(rawUrl);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid VAST URL.',
      });
      return;
    }

    const clientUa = req.get('user-agent') || '';
    const isAutomatedUa =
      !clientUa ||
      /headlesschrome|node|curl|playwright|puppeteer/i.test(clientUa);
    const ua = isAutomatedUa ? DEFAULT_USER_AGENT : clientUa;

    try {
      const upstream = await fetch(targetUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': ua,
          Accept: 'application/xml, text/xml, application/xhtml+xml, */*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(10000),
      });

      const bodyText = await upstream.text();
      const contentType = upstream.headers.get('content-type') || '';

      res.status(200).json({
        ok: upstream.ok && bodyText.trim().length > 0,
        status: upstream.status,
        finalUrl: upstream.url || targetUrl.toString(),
        contentType,
        xml: bodyText,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        status: 0,
        finalUrl: targetUrl.toString(),
        contentType: '',
        xml: '',
        error: err instanceof Error ? err.message : 'Failed to fetch VAST tag.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VASTframe server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
