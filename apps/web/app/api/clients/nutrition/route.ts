import { auth } from '@/auth';
import {
  BarcodeNutritionError, cleanClientLifecycleError, listNutritionCalendarForUser, listNutritionHistoryForUser,
  listNutritionForUser, logBarcodeMealForUser, lookupBarcodeForUser, prisma,
} from '@fitcrew/db';
import { validConsumedAmount } from '@fitcrew/domain';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const client = z.object({ tenantId: z.string().uuid(), clientId: z.string().uuid() });
const barcodeField = z.string().min(8).max(30);
const log = client.extend({
  barcode: barcodeField,
  entryId: z.string().uuid(),
  review: z.string().regex(/^[a-f0-9]{64}$/),
  amount: z.number().refine(validConsumedAmount),
  unit: z.enum(['g', 'ml', 'serving']),
  date: z.string().date(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
}).strict();

function failure(error: unknown, fallbackStatus: number) {
  if (error instanceof BarcodeNutritionError) {
    const status = {
      invalid: 400, missing: 404, incomplete: 422, unavailable: 503,
      changed: 409, conflict: 409, portion: 422,
    }[error.code];
    return NextResponse.json({ error: error.message, code: error.code }, { status });
  }
  const message = cleanClientLifecycleError(error);
  return NextResponse.json({ error: message }, { status: message === 'Forbidden.' ? 403 : fallbackStatus });
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sign in to open the nutrition journal.' }, { status: 401 });
  const parameters = new URL(request.url).searchParams;
  const parsed = client.safeParse(Object.fromEntries(parameters));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid workspace and client.' }, { status: 400 });

  const { tenantId, clientId } = parsed.data;
  const userId = session.user.id;
  const options = { headers: { 'cache-control': 'private, no-store' } };
  const barcode = parameters.get('barcode');
  const month = parameters.get('month');
  const from = parameters.get('from');
  const to = parameters.get('to');
  try {
    if (barcode !== null) {
      if (!barcodeField.safeParse(barcode).success) throw new BarcodeNutritionError('invalid');
      return NextResponse.json(await lookupBarcodeForUser(prisma, tenantId, userId, clientId, barcode), options);
    }
    const result = month ? await listNutritionCalendarForUser(prisma, tenantId, userId, clientId, month)
      : from && to ? await listNutritionHistoryForUser(prisma, tenantId, userId, clientId, from, to)
      : await listNutritionForUser(prisma, tenantId, userId, clientId, parameters.get('date') ?? undefined);
    return NextResponse.json(result, options);
  } catch (error) {
    return failure(error, 400);
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sign in to log food.' }, { status: 401 });
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return NextResponse.json({ error: 'Expected a JSON food log.' }, { status: 415 });
  }
  const parsed = log.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Scan a product and enter the amount consumed to log it.' }, { status: 400 });
  }
  try {
    const entry = await logBarcodeMealForUser(prisma, parsed.data.tenantId, session.user.id, parsed.data);
    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    return failure(error, 400);
  }
}
