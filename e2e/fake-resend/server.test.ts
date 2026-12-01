// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type http from 'node:http';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFakeResend } from './server';

let server: http.Server;
let base: string;

beforeEach(async () => {
  server = createFakeResend();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function send(to: string | string[]) {
  return fetch(`${base}/emails`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from: 'a@x.test', to, subject: 's', html: '<a href="h">x</a>' }),
  });
}

function inbox(to: string) {
  return fetch(`${base}/emails?to=${encodeURIComponent(to)}`).then((res) => res.json());
}

describe('fake Resend', () => {
  it('accepts a Resend-style send and returns an id', async () => {
    const res = await send('ewa@example.test');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: expect.any(String) });
  });

  it('finds an email by recipient whether `to` was a string or an array, ignoring case', async () => {
    await send('Ewa@Example.test');
    await send(['other@x.test', 'ewa@example.test']);
    const list = await inbox('ewa@example.test');
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({
      to: ['Ewa@Example.test'],
      from: 'a@x.test',
      subject: 's',
      html: '<a href="h">x</a>',
    });
    expect(list[1].to).toEqual(['other@x.test', 'ewa@example.test']);
  });

  it('returns [] for an unknown recipient', async () => {
    await send('ewa@example.test');
    expect(await inbox('nobody@x.test')).toEqual([]);
  });

  it('answers /health with 200 and unknown routes with 404', async () => {
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
