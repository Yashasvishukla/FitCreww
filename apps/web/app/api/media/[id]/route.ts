import { prisma } from '@fitcrew/db';
import { cleanMediaPipelineError, mintClientPhotoReadUrl, readClientPhoto } from '@fitcrew/db/media-pipeline';
import { photoStorage } from '@/lib/media-storage';
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const tenantId = query.get('tenantId');
  const uuid = z.string().uuid();
  if (!tenantId || !uuid.safeParse(tenantId).success || !uuid.safeParse(params.id).success) {
    return NextResponse.json({ error: 'Invalid photo request.' }, { status: 400 });
  }
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  try {
    if (!query.has('until')) {
      return NextResponse.json(await mintClientPhotoReadUrl(prisma, tenantId, session.user.id, params.id, photoStorage), { headers });
    }
    const bytes = await readClientPhoto(prisma, tenantId, session.user.id, params.id, Number(query.get('until')), photoStorage);
    return new Response(Uint8Array.from(bytes).buffer, { headers: { ...headers, 'Content-Type': 'image/jpeg' } });
  } catch (error) {
    return NextResponse.json({ error: cleanMediaPipelineError(error) }, { status: 403, headers });
  }
}
