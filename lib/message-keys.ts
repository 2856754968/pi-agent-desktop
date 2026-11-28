import type { AgentMessage } from "./types";

// React keys for the transcript that survive a message getting its entry id.
//
// A message the client appends itself (the optimistic user bubble, assistant
// messages streamed in this run) has no `.jsonl` entry id until the transcript
// is reloaded, so keying by `entryIds[idx] ?? idx` changed the key of every
// such message at that reload: React dropped the bubble and mounted a new one,
// which showed as the sent question flashing right after it was sent. Pending
// messages get a local key instead, and the entry id that later shows up at the
// same position with the same role takes that key over.

export interface MessageKeyTracker {
  /** entry id -> local key it inherited from its pending message */
  aliases: Map<string, string>;
  /** position -> local key and role of the pending message there last time */
  pending: Map<number, { key: string; role: string }>;
  nextLocal: number;
}

export function createMessageKeyTracker(): MessageKeyTracker {
  return { aliases: new Map(), pending: new Map(), nextLocal: 0 };
}

export function assignMessageKeys(
  tracker: MessageKeyTracker,
  messages: ReadonlyArray<{ role: string }>,
  entryIds: ReadonlyArray<string | undefined>,
): string[] {
  const keys: string[] = [];
  const nextPending = new Map<number, { key: string; role: string }>();
  messages.forEach((message, idx) => {
    const previous = tracker.pending.get(idx);
    const inherited = previous && previous.role === message.role ? previous.key : undefined;
    const entryId = entryIds[idx];
    if (entryId) {
      // Each local key is handed over once: the position leaves `pending`
      // below, so no other entry id can inherit it.
      if (inherited && !tracker.aliases.has(entryId)) tracker.aliases.set(entryId, inherited);
      keys.push(tracker.aliases.get(entryId) ?? entryId);
      return;
    }
    const key = inherited ?? `local-${tracker.nextLocal++}`;
    nextPending.set(idx, { key, role: message.role });
    keys.push(key);
  });
  tracker.pending = nextPending;
  return keys;
}

/** A user message a run delivered, until the wrapper names its entry: its timestamp and the messages the chat shows for it. */
export type DeliveredUserMessage = { timestamp: unknown; messages: readonly AgentMessage[] };

/**
 * The entry ids of user messages sent during a run (the prompt, a steer, a
 * follow-up), for their "New session" only (#1746): keys and turn durations
 * still treat them as live, with no id in `entryIds`. pi announces no id, so
 * the wrapper sends `user_message_entry` right after the message's
 * `message_end`; `delivered` is what that `message_end` showed (the optimistic
 * bubble it kept, and the delivered copy). An event naming another message
 * (its `message_end` was not shown) changes nothing.
 */
export function withLiveUserEntryId(
  ids: ReadonlyMap<AgentMessage, string>,
  delivered: DeliveredUserMessage | null,
  event: { type: string; entryId?: unknown; timestamp?: unknown },
): ReadonlyMap<AgentMessage, string> {
  const { entryId } = event;
  if (!delivered || typeof entryId !== "string" || event.timestamp !== delivered.timestamp) return ids;
  const next = new Map(ids);
  for (const message of delivered.messages) next.set(message, entryId);
  return next;
}
