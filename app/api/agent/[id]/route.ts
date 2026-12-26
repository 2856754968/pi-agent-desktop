import { NextResponse } from "next/server";
import { resolveSessionPath } from "@/lib/session-reader";
import { startRpcSession, getRpcSession, evictStaleRpcSession, setRpcSessionTools } from "@/lib/rpc-manager";
import { getComposerQueueVersion, getPendingComposerMessages } from "@/lib/composer-queue";
import { cwdMissingBody, missingCwdFromBody } from "@/lib/missing-cwd";
import { EXTENSION_REPORTED_CODE } from "@/lib/agent-client";
import { errorMessage, httpErrorStatus, refusal } from "@/lib/errors";
import { isComposerSubmissionId, readComposerReceipt, recordComposerReceipt, type ComposerReceipt } from "@/lib/composer-receipts";
import { readRelayMark } from "@/lib/relay/mark";
import { recordUsage } from "@/lib/telemetry/store";

// POST /api/agent/[id] - Send a command to an existing session
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let commandType: string | undefined;
  let submissionId: string | undefined;
  let commandAccepted = false;
  const recordReceipt = (outcome: ComposerReceipt) => {
    if (submissionId) recordComposerReceipt(id, submissionId, outcome);
  };
  const acknowledge = (data: unknown) => {
    commandAccepted = true;
    recordReceipt("accepted");
    return NextResponse.json({ success: true, data });
  };
  const rejection = () => {
    if (commandAccepted) return {};
    recordReceipt("rejected");
    if (commandType === "prompt") return { code: "prompt_rejected", accepted: false };
    return submissionId ? { accepted: false } : {};
  };

  try {
    const body = await req.json().catch(() => { throw refusal("Request body must be JSON", 400); }) as { type: string; [key: string]: unknown };
    commandType = typeof body.type === "string" ? body.type : undefined;
    if ((body.type === "prompt" || body.type === "queue_composer") && isComposerSubmissionId(body.composerSubmissionId)) {
      submissionId = body.composerSubmissionId;
    }
    // A paired phone (Settings › Remote relay) sending a prompt; proxy.ts already refused forged marks.
    if (commandType === "prompt" && readRelayMark(req)) recordUsage("relay.prompt");
    const requestedToolNames = body.toolNames;
    if (
      requestedToolNames !== undefined
      && (!Array.isArray(requestedToolNames) || requestedToolNames.some((name) => typeof name !== "string"))
    ) {
      throw refusal("toolNames must be an array of strings", 400);
    }
    const toolNames = requestedToolNames as string[] | undefined;

    // A command that writes hangs its entry off the wrapper's leaf, so a wrapper the file has
    // moved past (the pi CLI appended to this session and quit) must go first: it would orphan
    // what the CLI wrote since, and the page would regress to the point it last wrote.
    evictStaleRpcSession(id, body.type);

    // Fast path: already-running session
    const existing = getRpcSession(id);
    if (body.type === "set_tools") {
      const filePath = existing?.sessionFile || await resolveSessionPath(id) || undefined;
      if (!existing?.isAlive() && !filePath) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }
      const changed = await setRpcSessionTools(id, filePath, toolNames);
      return NextResponse.json({
        success: true,
        data: { sessionId: changed.sessionId, recreated: changed.recreated },
      });
    }
    if (existing?.isAlive()) {
      return acknowledge(await existing.send(body));
    }

    const filePath = await resolveSessionPath(id);
    if (!filePath) {
      return NextResponse.json({ error: "Session not found", ...rejection() }, { status: 404 });
    }

    const { session } = await startRpcSession(id, filePath, undefined, {
      ...(toolNames !== undefined ? { toolNames } : {}),
    });
    return acknowledge(await session.send(body));
  } catch (error) {
    // Read by its fields: the wrapper that threw may come from another route's bundle.
    const missingCwd = missingCwdFromBody(error);
    return NextResponse.json({
      error: errorMessage(error),
      ...(missingCwd ? cwdMissingBody(missingCwd) : {}),
      ...((error as { code?: unknown } | null)?.code === EXTENSION_REPORTED_CODE ? { code: EXTENSION_REPORTED_CODE } : {}),
      ...rejection(),
    }, { status: httpErrorStatus(error) });
  }
}

// GET /api/agent/[id] - Get current agent state
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const searchParams = new URL(req.url).searchParams;
  const submissionId = searchParams.get("composerReceipt");
  if (isComposerSubmissionId(submissionId)) {
    return NextResponse.json({ receipt: readComposerReceipt(id, submissionId) }, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const session = getRpcSession(id);
    if (!session || !session.isAlive()) {
      const pending = getPendingComposerMessages(id);
      return NextResponse.json({ running: false, ...(pending.length ? { state: { queuedMessages: { pending, pendingVersion: getComposerQueueVersion(id) } } } : {}) });
    }

    const state = await session.send({ type: "get_state" }) as Record<string, unknown>;
    // Status reads leave out the system prompt, most of the reply (agentStatusUrl()).
    if (searchParams.get("systemPrompt") === "0") delete state.systemPrompt;
    return NextResponse.json({ running: true, state });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
