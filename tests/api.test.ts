import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const generateContentMock = vi.fn();

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: vi.fn().mockImplementation(() => ({
      models: {
        generateContent: generateContentMock,
      },
    })),
  };
});

import { POST, resetRateLimitForTests } from '@/app/api/analyze/route';

function makeRequest(body: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost:3000/api/analyze', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      ...headers,
    },
    body,
  });
}

describe('POST /api/analyze', () => {
  beforeEach(() => {
    resetRateLimitForTests();
    generateContentMock.mockReset();
    process.env.GEMINI_API_KEY = 'test-key';
  });

  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it('rejects invalid input with 400', async () => {
    const res = await POST(makeRequest(JSON.stringify({ text: '', channel: 'paste' })));
    expect(res.status).toBe(400);
  });

  it('rejects oversized body with 413', async () => {
    const bigText = 'a'.repeat(20_000);
    const res = await POST(
      makeRequest(JSON.stringify({ text: bigText, channel: 'paste' }), {
        'content-length': '20100',
      }),
    );
    expect(res.status).toBe(413);
  });

  it('enforces 10 requests per minute per IP rate limit', async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        risk: 70,
        playbook: 'kyc_bank',
        stageId: 'link',
        signals: [{ id: 'suspicious_link', evidence: 'bit.ly/test' }],
        explanation: 'Suspicious link.',
      }),
    });

    for (let i = 0; i < 10; i++) {
      const res = await POST(
        makeRequest(JSON.stringify({ text: 'Check this link', channel: 'paste' }), {
          'x-forwarded-for': '203.0.113.5',
        }),
      );
      expect(res.status).toBe(200);
    }

    const limited = await POST(
      makeRequest(JSON.stringify({ text: 'Check this link', channel: 'paste' }), {
        'x-forwarded-for': '203.0.113.5',
      }),
    );
    expect(limited.status).toBe(429);
  });

  it('handles malformed model output gracefully', async () => {
    generateContentMock.mockResolvedValue({ text: 'not valid json {' });
    const res = await POST(
      makeRequest(JSON.stringify({ text: 'Check this message', channel: 'paste' })),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ai: unknown; reason?: string };
    expect(json.ai).toBeNull();
    expect(json.reason).toBe('error');
  });

  it('handles model timeout', async () => {
    vi.useFakeTimers();
    generateContentMock.mockImplementation(
      () => new Promise(() => {}), // never resolves
    );

    const promise = POST(
      makeRequest(JSON.stringify({ text: 'Check this message', channel: 'paste' })),
    );
    await vi.advanceTimersByTimeAsync(8_100);
    const res = await promise;
    const json = (await res.json()) as { ai: unknown; reason?: string };
    expect(json.ai).toBeNull();
    expect(json.reason).toBe('timeout');
    vi.useRealTimers();
  });
});
