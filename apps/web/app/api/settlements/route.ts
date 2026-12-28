import { auth } from '@/auth';
import { mediaStorage } from '@/lib/media-storage';
import {
  cleanSettlementError, confirmSettlementForUser, createSettlementForUser,
  getEarningsForUser, previewSettlementForUser, prisma, SettlementError,
} from '@fitcrew/db';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const tenant = z.string().uuid();
const period = z.object({
  tenantId: tenant,
  coachPartyId: z.string().uuid(),
  periodStart: z.string().date(),
  periodEnd: z.string().date(),
});
const createSchema = period.extend({
  method: z.enum(['upi', 'qr', 'phone', 'other']),
  review: z.string().regex(/^[a-f0-9]{64}$/),
});
const confirmSchema = z.object({
  transferSent: z.literal(true),
  tenantId: tenant,
  settlementId: z.string().uuid(),
  utr: z.string().max(64).optional(),
  proofMediaAssetId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const tenantId = tenant.safeParse(params.get('tenantId'));
  if (!tenantId.success) return NextResponse.json({ error: 'Invalid workspace.' }, { status: 400 });
  try {
    if (params.has('coachPartyId')) {
      const preview = period.safeParse(Object.fromEntries(params));
      if (!preview.success) return NextResponse.json({ error: 'Choose a coach and valid payout dates.' }, { status: 400 });
      return NextResponse.json(await previewSettlementForUser(prisma, tenantId.data, session.user.id, preview.data), {
        headers: { 'cache-control': 'private, no-store' },
      });
    }
    return NextResponse.json(await getEarningsForUser(prisma, tenantId.data, session.user.id, params.get('month') ?? undefined), {
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return NextResponse.json({ error: cleanSettlementError(error) }, { status: 403 });
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Review the payout before preparing it.' }, { status: 400 });
  try {
    const result = await createSettlementForUser(prisma, parsed.data.tenantId, session.user.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: cleanSettlementError(error) }, { status: error instanceof SettlementError ? 409 : 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const parsed = confirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid payout confirmation.' }, { status: 400 });
  try {
    return NextResponse.json(await confirmSettlementForUser(prisma, parsed.data.tenantId, session.user.id, parsed.data, mediaStorage));
  } catch (error) {
    return NextResponse.json({ error: cleanSettlementError(error) }, { status: error instanceof SettlementError ? 409 : 400 });
  }
}
