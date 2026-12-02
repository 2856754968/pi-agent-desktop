export type ComposerReceipt = "accepted" | "rejected";

const RECEIPT_TTL_MS = 10 * 60_000;
const MAX_RECEIPTS = 4_096;

type ReceiptEntry = { outcome: ComposerReceipt; expiresAt: number };
// Keep only outcomes across idle wrapper eviction and Next hot reload.
const registry = globalThis as typeof globalThis & { __piComposerReceipts?: Map<string, ReceiptEntry> };

export function isComposerSubmissionId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
}

export function recordComposerReceipt(sessionId: string, submissionId: string, outcome: ComposerReceipt): void {
  const receipts = registry.__piComposerReceipts ??= new Map();
  const now = Date.now();
  for (const [key, receipt] of receipts) {
    if (receipt.expiresAt > now && receipts.size < MAX_RECEIPTS) break;
    receipts.delete(key);
  }
  receipts.set(JSON.stringify([sessionId, submissionId]), { outcome, expiresAt: now + RECEIPT_TTL_MS });
}

export function readComposerReceipt(sessionId: string, submissionId: string): ComposerReceipt | null {
  const receipt = registry.__piComposerReceipts?.get(JSON.stringify([sessionId, submissionId]));
  return receipt && receipt.expiresAt > Date.now() ? receipt.outcome : null;
}
