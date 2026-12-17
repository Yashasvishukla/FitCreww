import { auth } from '@/auth';
import { photoStorage } from '@/lib/media-storage';
import { prisma } from '@fitcrew/db';
import { cleanMediaPipelineError, withdrawPhotoConsent } from '@fitcrew/db/media-pipeline';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const target = z.object({ tenantId: z.string().uuid(), clientId: z.string().uuid() });

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const parsed = target.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid client.' }, { status: 400 });
  try {
    const result = await withdrawPhotoConsent(prisma, parsed.data.tenantId, session.user.id, parsed.data.clientId, photoStorage);
    return NextResponse.json(result, { status: result.pendingDeletion ? 202 : 200 });
  } catch (error) {
    return NextResponse.json({ error: cleanMediaPipelineError(error) }, { status: 403 });
  }
}
