import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Fallback when the service worker has not intercepted the share POST.
  // Discard body without logging or storing on the server.
  try {
    await req.arrayBuffer();
  } catch {
    // Ignore body read errors
  }
  return NextResponse.redirect(new URL('/?share_fallback=1', req.url), 303);
}

export function GET(req: NextRequest): NextResponse {
  return NextResponse.redirect(new URL('/', req.url), 303);
}
