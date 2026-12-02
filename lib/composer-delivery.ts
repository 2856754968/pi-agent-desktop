import { AgentCommandError, sendAgentCommand } from "./agent-client";
import type { ComposerReceipt } from "./composer-receipts";

export type ComposerDeliveryPhase = "sending" | "confirming" | "unconfirmed" | "rejected";

type ComposerDelivery =
  | { outcome: "accepted" }
  | { outcome: "rejected"; error?: AgentCommandError }
  | { outcome: "unconfirmed" };

export function createComposerSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

const RECEIPT_POLL_MS = 2_000;
const RECEIPT_WAIT_MS = 5 * 60_000;

async function waitForComposerReceipt(
  sessionId: string,
  submissionId: string,
  isCurrent: () => boolean,
): Promise<ComposerReceipt | "unconfirmed"> {
  const url = `/api/agent/${encodeURIComponent(sessionId)}?composerReceipt=${submissionId}`;
  const deadline = Date.now() + RECEIPT_WAIT_MS;
  while (isCurrent() && Date.now() < deadline) {
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5_000) });
      if (res.ok) {
        const { receipt } = await res.json() as { receipt?: ComposerReceipt };
        if (receipt === "accepted" || receipt === "rejected") return receipt;
      }
    } catch {
      // The next read may succeed once the network returns.
    }
    if (isCurrent()) await new Promise(resolve => setTimeout(resolve, RECEIPT_POLL_MS));
  }
  return "unconfirmed";
}

export async function sendComposerCommand(
  sessionId: string,
  submissionId: string,
  command: Record<string, unknown>,
  onUnconfirmed: () => void,
  isCurrent: () => boolean,
): Promise<ComposerDelivery> {
  try {
    await sendAgentCommand(sessionId, { ...command, composerSubmissionId: submissionId }, {
      requireAcknowledgement: true,
      signal: AbortSignal.timeout(30_000),
    });
    return { outcome: "accepted" };
  } catch (error) {
    if (error instanceof AgentCommandError && error.accepted === false) {
      return { outcome: "rejected", error };
    }
    if (!isCurrent()) return { outcome: "unconfirmed" };
    onUnconfirmed();
    // Read the original outcome. Sending another POST could duplicate the message.
    return { outcome: await waitForComposerReceipt(sessionId, submissionId, isCurrent) };
  }
}
