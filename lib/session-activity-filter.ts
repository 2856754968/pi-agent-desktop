import { isHiddenRelation } from "./session-family.ts";
import type { SessionInfo } from "./types.ts";

export const SESSION_ACTIVITY_FILTERS = ["all", "running", "awaitingInput", "unread"] as const;
export type SessionActivityFilter = typeof SESSION_ACTIVITY_FILTERS[number];

export function filterSessionsByActivity(
  sessions: SessionInfo[],
  filter: SessionActivityFilter,
  { running, awaitingInput, unread }: {
    running: ReadonlySet<string>;
    awaitingInput: ReadonlySet<string>;
    unread: ReadonlySet<string>;
  },
  matchesQuery: (session: SessionInfo) => boolean,
): SessionInfo[] {
  if (filter === "all") return sessions.filter(matchesQuery);

  const matches = (id: string) => {
    if (filter === "awaitingInput") return awaitingInput.has(id);
    if (filter === "running") return running.has(id) && !awaitingInput.has(id);
    return unread.has(id) && !running.has(id);
  };
  const byId = new Map(sessions.map(session => [session.id, session]));
  const visible = new Set<string>();
  for (const session of sessions) {
    if (!matches(session.id) || !matchesQuery(session)) continue;
    // Keep the parent chain visible so matching side chats and subagents
    // still appear under the conversation they belong to.
    let ancestor: SessionInfo | undefined = session;
    while (ancestor && !visible.has(ancestor.id)) {
      visible.add(ancestor.id);
      const relation: SessionInfo["relation"] = ancestor.relation;
      ancestor = isHiddenRelation(relation) ? byId.get(relation.parentSessionId) : undefined;
    }
  }
  return sessions.filter(session => visible.has(session.id));
}
