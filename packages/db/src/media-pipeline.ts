import { createHash, randomUUID } from 'node:crypto';
import { BlobServiceClient, BlobSASPermissions, StorageSharedKeyCredential, generateBlobSASQueryParameters } from '@azure/storage-blob';
import { effectiveAssignments } from '@fitcrew/application';
import { Prisma, PrismaClient } from '@prisma/client';
import { accessGateForPrincipal, currentCoach, resolvePrincipal } from './access-gate.js';
import { prisma } from './prisma.js';
import { withTenant } from './with-tenant.js';

export interface PrivateBlobStorage { requirePrivateContainer?(): Promise<void>; putPrivate(key: string, bytes: Uint8Array, contentType: string): Promise<void>; readPrivate(key: string): Promise<Uint8Array>; createReadUrl(key: string, expiresAt: Date): Promise<string>; delete(key: string): Promise<void>; }
export class MemoryPrivateBlobStorage implements PrivateBlobStorage {
  private readonly blobs = new Map<string, Uint8Array>();
  async putPrivate(key: string, bytes: Uint8Array): Promise<void> { this.blobs.set(key, bytes); }
  async readPrivate(key: string): Promise<Uint8Array> { const bytes = this.blobs.get(key); if (!bytes) throw new MediaPipelineError('Media was not found.'); return bytes; }
  async createReadUrl(key: string, expiresAt: Date): Promise<string> { if (!this.blobs.has(key)) throw new MediaPipelineError('Media was not found.'); return `memory://${encodeURIComponent(key)}?expires=${expiresAt.getTime()}`; }
  async delete(key: string): Promise<void> { this.blobs.delete(key); }
}
export class AzurePrivateBlobStorage implements PrivateBlobStorage {
  private readonly container;
  private readonly credential: StorageSharedKeyCredential;
  constructor(connectionString: string, containerName: string) {
    const service = BlobServiceClient.fromConnectionString(connectionString);
    this.container = service.getContainerClient(containerName);
    const match = connectionString.match(/AccountName=([^;]+).*AccountKey=([^;]+)/);
    if (!match) throw new MediaPipelineError('Invalid Azure storage configuration.');
    const [, accountName, accountKey] = match;
    if (!accountName || !accountKey) throw new MediaPipelineError('Invalid Azure storage configuration.');
    this.credential = new StorageSharedKeyCredential(accountName, accountKey);
  }
  async requirePrivateContainer() {
    if (!this.container.url.startsWith('https://')) throw new MediaPipelineError('Private storage is required.');
    const properties = await this.container.getProperties();
    if (properties.blobPublicAccess) throw new MediaPipelineError('Private storage is required.');
  }
  async putPrivate(key: string, bytes: Uint8Array, contentType: string): Promise<void> { await this.requirePrivateContainer(); await this.container.getBlockBlobClient(key).uploadData(bytes, { blobHTTPHeaders: { blobContentType: contentType } }); }
  async readPrivate(key: string): Promise<Uint8Array> { await this.requirePrivateContainer(); return this.container.getBlockBlobClient(key).downloadToBuffer(); }
  async createReadUrl(key: string, expiresAt: Date): Promise<string> { await this.requirePrivateContainer(); const blob = this.container.getBlockBlobClient(key); const sas = generateBlobSASQueryParameters({ containerName: this.container.containerName, blobName: key, permissions: BlobSASPermissions.parse('r'), startsOn: new Date(Date.now() - 30_000), expiresOn: expiresAt }, this.credential).toString(); return `${blob.url}?${sas}`; }
  async delete(key: string): Promise<void> { await this.container.getBlockBlobClient(key).deleteIfExists({ deleteSnapshots: 'include' }); }
}
export class MediaPipelineError extends Error { constructor(message: string) { super(message); this.name = 'MediaPipelineError'; } }
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function uploadClientPhoto(client: PrismaClient, tenantId: string, userId: string, input: { clientId: string; contentType: string; bytes: Uint8Array }, storage: PrivateBlobStorage) {
  if (!TYPES.has(input.contentType) || input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_PHOTO_BYTES) throw new MediaPipelineError('Photo must be JPEG, PNG, or WebP and no larger than 10 MB.');
  return withTenant(client as never, tenantId, async (tx: Prisma.TransactionClient) => {
    const principal = await resolvePrincipal(tx, tenantId, userId);
    if (!principal) throw new MediaPipelineError('Photo capture is not permitted.');
    await lockPhotoClient(tx, tenantId, input.clientId);
    const target = await tx.client.findFirst({ where: { id: input.clientId }, include: { currentCoachAssignment: true } });
    if (!target || !await hasPhotoConsent(tx, target) || !(await accessGateForPrincipal(tx, principal).can(principal, 'create', { type: 'photo', tenantId, coachPartyId: currentCoach(target.currentCoachAssignment, target.id), organizationId: target.organizationId ?? undefined }))) throw new MediaPipelineError('Photo capture is not permitted.');
    const { default: sharp } = await import('sharp');
    const sanitized = await sharp(input.bytes).rotate().removeAlpha().jpeg({ quality: 90 }).toBuffer();
    const blobKey = `${tenantId}/${target.id}/${randomUUID()}.jpg`;
    await storage.putPrivate(blobKey, sanitized, 'image/jpeg');
    try {
      const asset = await tx.mediaAsset.create({ data: { tenantId, clientId: target.id, blobKey, contentType: 'image/jpeg', byteSize: sanitized.byteLength, sha256: createHash('sha256').update(sanitized).digest('hex') } });
      return { mediaAssetId: asset.id };
    } catch (error) { await storage.delete(blobKey); throw error; }
  });
}

export async function uploadPaymentProof(client: PrismaClient, tenantId: string, userId: string, input: { paymentId: string; contentType: string; bytes: Uint8Array }, storage: PrivateBlobStorage) {
  if (!TYPES.has(input.contentType) || input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_PHOTO_BYTES) throw new MediaPipelineError('Proof must be JPEG, PNG, or WebP and no larger than 10 MB.');
  return withTenant(client as never, tenantId, async (tx: Prisma.TransactionClient) => {
    const principal = await resolvePrincipal(tx, tenantId, userId);
    const payment = principal && await tx.paymentRecord.findFirst({
      where: { id: input.paymentId, status: 'pending', method: { not: 'razorpay' }, gatewayProvider: null },
      select: { id: true },
    });
    const isOwner = principal && effectiveAssignments(principal).some((assignment) => assignment.role === 'OwnerAdmin' && assignment.scopeType === 'tenant');
    if (!principal || !payment || !isOwner) throw new MediaPipelineError('Payment proof upload is not permitted.');
    const { default: sharp } = await import('sharp');
    const sanitized = await sharp(input.bytes, { limitInputPixels: 24_000_000 }).rotate().removeAlpha().jpeg({ quality: 90 }).toBuffer();
    const blobKey = `${tenantId}/payment-proofs/${payment.id}/${randomUUID()}.jpg`;
    await storage.putPrivate(blobKey, sanitized, 'image/jpeg');
    try { const asset = await tx.mediaAsset.create({ data: { tenantId, clientId: null, blobKey, contentType: 'image/jpeg', byteSize: sanitized.byteLength, sha256: createHash('sha256').update(sanitized).digest('hex') } }); return { mediaAssetId: asset.id }; }
    catch (error) { await storage.delete(blobKey); throw error; }
  });
}

// Serialize uploads and withdrawals so an in-flight upload cannot escape deletion.
async function lockPhotoClient(tx: Prisma.TransactionClient, tenantId: string, clientId: string) {
  await tx.$queryRaw`SELECT id FROM public.client WHERE tenant_id = ${tenantId}::uuid AND id = ${clientId}::uuid FOR UPDATE`;
}

function latestConsent(tx: Prisma.TransactionClient, clientId: string) {
  return tx.consentRecord.findFirst({
    where: { clientId, purpose: 'progress_photo' },
    orderBy: [{ capturedAt: 'desc' }, { state: 'desc' }],
    select: { state: true, withdrawnAt: true, policyVersion: true },
  });
}

export async function hasPhotoConsent(tx: Prisma.TransactionClient, target: { id: string; photoConsent: boolean }) {
  if (!target.photoConsent) return false;
  const consent = await latestConsent(tx, target.id);
  return consent?.state === 'granted' && !consent.withdrawnAt;
}

async function authorizedPhotoKey(client: PrismaClient, tenantId: string, userId: string, mediaAssetId: string) {
  return withTenant(client as never, tenantId, async (tx: Prisma.TransactionClient) => {
    const principal = await resolvePrincipal(tx, tenantId, userId);
    const asset = principal && await tx.mediaAsset.findFirst({
      where: { id: mediaAssetId, status: 'active', removedAt: null, contentType: 'image/jpeg' },
      include: { client: { include: { currentCoachAssignment: true } } },
    });
    const target = asset?.client;
    if (!principal || !asset || !target || !await hasPhotoConsent(tx, target) ||
      !await accessGateForPrincipal(tx, principal).can(principal, 'read', {
        type: 'photo', tenantId, coachPartyId: currentCoach(target.currentCoachAssignment, target.id),
        organizationId: target.organizationId ?? undefined,
      })) throw new MediaPipelineError('Photo access denied.');
    return asset.blobKey;
  });
}

const photoLifetime = 10 * 60_000;

// A link is only a locator. Even a previously issued link requires a fresh session,
// relationship and consent check when the browser requests the actual bytes.
export async function mintClientPhotoReadUrl(client: PrismaClient, tenantId: string, userId: string, mediaAssetId: string, storage: PrivateBlobStorage, now = new Date()) {
  await authorizedPhotoKey(client, tenantId, userId, mediaAssetId);
  await storage.requirePrivateContainer?.();
  const expiresAt = new Date(now.getTime() + photoLifetime);
  const params = new URLSearchParams({ tenantId, until: String(expiresAt.getTime()) });
  return { url: `/api/media/${mediaAssetId}?${params}`, expiresAt };
}

export async function readClientPhoto(client: PrismaClient, tenantId: string, userId: string, mediaAssetId: string, until: number, storage: PrivateBlobStorage) {
  const now = Date.now();
  if (!Number.isSafeInteger(until) || until <= now || until > now + photoLifetime) throw new MediaPipelineError('Photo link expired.');
  const key = await authorizedPhotoKey(client, tenantId, userId, mediaAssetId);
  return storage.readPrivate(key);
}

export async function withdrawPhotoConsent(client: PrismaClient, tenantId: string, userId: string, clientId: string, storage: PrivateBlobStorage) {
  // Commit the denial before contacting storage. A removed asset with no removal
  // timestamp remains discoverable for retry, but is never readable.
  const pending = await withTenant(client as never, tenantId, async (tx: Prisma.TransactionClient) => {
    const principal = await resolvePrincipal(tx, tenantId, userId);
    if (!principal) throw new MediaPipelineError('Forbidden.');
    await lockPhotoClient(tx, tenantId, clientId);
    const target = await tx.client.findFirst({ where: { id: clientId } });
    if (!target || !effectiveAssignments(principal).some((a) =>
      a.role === 'OwnerAdmin' || (a.role === 'Client' && target.partyId === principal.partyId)
    )) throw new MediaPipelineError('Forbidden.');
    const latest = await latestConsent(tx, clientId);
    if (latest?.state !== 'withdrawn') {
      const now = new Date();
      await tx.consentRecord.create({ data: {
        tenantId, clientId, purpose: 'progress_photo', policyVersion: latest?.policyVersion ?? 'v1',
        state: 'withdrawn', capturedByPartyId: principal.partyId, captureSource: 'withdrawal',
        capturedAt: now, withdrawnAt: now,
      } });
    }
    await tx.client.update({ where: { id: clientId }, data: { photoConsent: false, photoConsentAt: null } });
    await tx.mediaAsset.updateMany({ where: { clientId, status: 'active' }, data: { status: 'removed' } });
    return tx.mediaAsset.findMany({
      where: { clientId, status: 'removed', removedAt: null }, select: { id: true, blobKey: true },
    });
  });

  const deleted: string[] = [];
  for (const asset of pending) {
    try {
      await storage.delete(asset.blobKey);
      deleted.push(asset.id);
    } catch { /* keep the key for the next authorized retry */ }
  }
  if (deleted.length) await withTenant(client as never, tenantId, async (tx: Prisma.TransactionClient) => {
    for (const id of deleted) {
      await tx.mediaAsset.updateMany({
        where: { id, clientId, status: 'removed', removedAt: null },
        // The schema requires a unique key and a positive size, even on tombstones.
        data: { blobKey: `removed/${id}`, byteSize: 1, contentType: 'removed', sha256: '', removedAt: new Date() },
      });
    }
  });
  return { withdrawn: true, pendingDeletion: pending.length - deleted.length };
}
export function cleanMediaPipelineError(error: unknown): string { return error instanceof MediaPipelineError ? error.message : 'Media operation failed.'; }
export { prisma };
