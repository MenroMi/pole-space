// Stands in for api.resend.com during e2e runs (the SDK honours RESEND_BASE_URL), so no real email
// leaves the machine and tests can read the verification link.
import { randomUUID } from 'node:crypto';
import http from 'node:http';

export type CapturedEmail = { to: string[]; from: string; subject: string; html: string };

type SendBody = { to?: string | string[]; from?: string; subject?: string; html?: string };

function readJson(req: http.IncomingMessage): Promise<SendBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as SendBody);
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function reply(res: http.ServerResponse, status: number, body?: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

export function createFakeResend(): http.Server {
  const emails: CapturedEmail[] = [];

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://fake-resend');

    if (req.method === 'POST' && url.pathname === '/emails') {
      try {
        const body = await readJson(req);
        const to = Array.isArray(body.to) ? body.to : [body.to ?? ''];
        emails.push({
          to,
          from: body.from ?? '',
          subject: body.subject ?? '',
          html: body.html ?? '',
        });
        reply(res, 200, { id: randomUUID() });
      } catch {
        reply(res, 400, { message: 'invalid JSON' });
      }
      return;
    }

    if (req.method === 'GET' && url.pathname === '/emails') {
      const wanted = (url.searchParams.get('to') ?? '').toLowerCase();
      reply(
        res,
        200,
        emails.filter((email) => email.to.some((address) => address.toLowerCase() === wanted)),
      );
      return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      reply(res, 200, { ok: true });
      return;
    }

    reply(res, 404, { message: 'not found' });
  });
}
