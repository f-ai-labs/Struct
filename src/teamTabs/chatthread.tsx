/*
 * Author: F-AI
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * One team thread: a Teams-style message list where people post, reply
 * (comments nested under a message), like, fork the thread, and address
 * the team's agent — which answers back into the thread as an agent
 * message (see agentinteg.tsx). Live updates arrive via Supabase
 * Realtime (assis.subscribeThread); the list refetches on any change.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IoChatbubbleOutline,
  IoChevronDownOutline,
  IoGitBranchOutline,
  IoHeart,
  IoHeartOutline,
  IoTrashOutline,
} from "react-icons/io5";
import type { AISettings } from "../types";
import {
  deleteThreadMessage,
  forkThread,
  listThreadMessages,
  postThreadMessage,
  subscribeThread,
  toggleLike,
  type ChatThread as ChatThreadT,
  type Team,
  type TeamMember,
  type ThreadMessage,
} from "./assis";
import { runTeamAgentReply, targetsAgent } from "./agentinteg";
import AgenticActivity from "../components/AgenticActivity";
import type { AgenticActivity as AgenticActivityType, EditorContext } from "../agentic";
import ThinkingIndicator from "../../components/ThinkingIndicator";
import AIComposer, { type ComposerModel } from "../components/ui/ai-prompt-composer";
import { buildAttachmentContext, pickFiles, pickFolder } from "../lib/attachments";
import { Bubble, BubbleContent } from "../components/ui/c-message-3-utils/bubble";
import {
  Message,
  MessageContent,
  MessageFooter,
  MessageHeader,
  MessageMetaDot,
} from "../components/ui/c-message-3-utils/message";

interface Props {
  team: Team;
  thread: ChatThreadT;
  currentUserId: string | null;
  currentUserName: string;
  settings: AISettings;
  onBack: () => void;
  onForkCreated: (fork: ChatThreadT) => void;
  onThreadUpdated: () => void;
  onOpenProfile?: (p: { id: string; displayName: string; email: string | null; avatarUrl: string | null }) => void;
  onOpenAgentProfile?: () => void;
  onActivity?: (activity: import("../agentic").AgenticActivity) => void;
  onApproval?: (activity: import("../agentic").AgenticActivity) => Promise<boolean>;
  /** Team roster for the topbar members dropdown (includes agent separately). */
  members?: TeamMember[];
  composerModels?: ComposerModel[];
  onModelChange?: (key: string) => void;
  workspaceRoot?: string | null;
  editor?: EditorContext;
  canManageMembers?: boolean;
  onInviteMember?: (email: string) => Promise<void>;
  onRemoveMember?: (member: TeamMember) => void;
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** Short clock time for message header/footer metadata (e.g. "09:38"). */
function shortTimeLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const mergeById = (prev: ThreadMessage[], next: ThreadMessage[]): ThreadMessage[] => {
  const byId = new Map(prev.map((m) => [m.id, m]));
  for (const message of next) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};



export default function ChatThread({
  team,
  thread,
  currentUserId,
  currentUserName,
  settings,
  onForkCreated,
  onThreadUpdated,
  onOpenProfile,
  onOpenAgentProfile,
  members = [],
  composerModels,
  onModelChange,
  workspaceRoot,
  editor,
  canManageMembers = false,
  onInviteMember,
  onRemoveMember,
}: Props) {
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [askAgent, setAskAgent] = useState(false);
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [replyChatRoot, setReplyChatRoot] = useState<ThreadMessage | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);
  const [agentActivities, setAgentActivities] = useState<AgenticActivityType[]>([]);
  const [pendingAgentActivity, setPendingAgentActivity] = useState<AgenticActivityType | null>(null);
  const agentApprovalRef = useRef<(approved: boolean) => void>(() => undefined);
  const agentApprovalTimerRef = useRef<number | undefined>(undefined);
  const [forking, setForking] = useState(false);
  const [burstId, setBurstId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const agentAbortRef = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await listThreadMessages(thread.id);
      setMessages((prev) => mergeById(prev, fresh));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [thread.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial thread fetch on mount
    void reload();
    const unsubscribe = subscribeThread(thread.id, () => void reload());
    return () => {
      unsubscribe();
      agentAbortRef.current?.abort();
      window.clearTimeout(agentApprovalTimerRef.current);
      agentApprovalRef.current(false);
    };
  }, [reload, thread.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, thread.id]);

  // Keep a pending tool approval in view instead of letting it sit unseen
  // below the fold while the agent waits.
  useEffect(() => {
    if (!pendingAgentActivity) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [pendingAgentActivity]);

  const { topLevel, childrenByParent } = useMemo(() => {
    const byId = new Map(messages.map((m) => [m.id, m]));
    const rootOf = (message: ThreadMessage): string => {
      if (message.replyKind === "normal") return message.id;
      let current = message;
      const seen = new Set<string>();
      while (current.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
        seen.add(current.id);
        current = byId.get(current.parentId)!;
      }
      return current.id;
    };
    const top: ThreadMessage[] = [];
    const children = new Map<string, ThreadMessage[]>();
    for (const message of messages) {
      if (message.replyKind === "normal") {
        top.push(message);
        continue;
      }
      const root = rootOf(message);
      if (root === message.id) {
        top.push(message);
      } else {
        const list = children.get(root) ?? [];
        list.push(message);
        children.set(root, list);
      }
    }
    return { topLevel: top, childrenByParent: children };
  }, [messages]);

  const rootForReply = (message: ThreadMessage): ThreadMessage => {
    if (!message.parentId) return message;
    const byId = new Map(messages.map((m) => [m.id, m]));
    let current = message;
    while (current.parentId && byId.has(current.parentId)) current = byId.get(current.parentId)!;
    return current;
  };

  const handleToggleLike = async (message: ThreadMessage) => {
    const nextLiked = !message.likedByMe;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === message.id
          ? { ...m, likedByMe: nextLiked, likeCount: Math.max(0, m.likeCount + (nextLiked ? 1 : -1)) }
          : m,
      ),
    );
    try {
      await toggleLike(message.id, message.likedByMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      void reload();
    }
  };

  const handleDeleteMessage = async (message: ThreadMessage) => {
    if (confirmDeleteMessageId !== message.id) {
      setConfirmDeleteMessageId(message.id);
      window.setTimeout(
        () => setConfirmDeleteMessageId((prev) => (prev === message.id ? null : prev)),
        3500,
      );
      return;
    }
    setConfirmDeleteMessageId(null);
    try {
      await deleteThreadMessage(message.id);
      if (replyTo?.id === message.id) setReplyTo(null);
      if (replyChatRoot?.id === message.id) setReplyChatRoot(null);
      // Replies cascade in the DB — a reload keeps local state honest.
      await reload();
      onThreadUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFork = async () => {
    setForking(true);
    setError(null);
    try {
      const fork = await forkThread(thread);
      onForkCreated(fork);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setForking(false);
    }
  };

  const runAgentTurn = async (context: ThreadMessage[]) => {
    const controller = new AbortController();
    agentAbortRef.current = controller;
    setAgentBusy(true);
    setAgentActivities([]);
    setPendingAgentActivity(null);
    try {
      const reply = await runTeamAgentReply({
        settings,
        team,
        threadTitle: thread.title,
        messages: context,
        workspaceRoot,
        editor,
        signal: controller.signal,
        onActivity: (activity) =>
          setAgentActivities((prev) => {
            const index = prev.findIndex((item) => item.id === activity.id);
            return index >= 0
              ? prev.map((item) => (item.id === activity.id ? { ...item, ...activity } : item))
              : [...prev, activity];
          }),
        onApproval: (activity) =>
          new Promise<boolean>((resolve) => {
            agentApprovalRef.current = resolve;
            setPendingAgentActivity(activity);
            // Never wait forever: an unseen approval would hang the agent
            // (and the queued-message flush) indefinitely. Auto-deny.
            window.clearTimeout(agentApprovalTimerRef.current);
            agentApprovalTimerRef.current = window.setTimeout(() => {
              agentApprovalRef.current(false);
              setPendingAgentActivity(null);
              setError("Tool approval timed out after 2 minutes — denied. Ask the agent again if you still want it.");
            }, 120_000);
          }),
      });
      const agentMessage = await postThreadMessage({
        threadId: thread.id,
        teamId: team.id,
        content: reply,
        authorName: team.agentName,
        authorKind: "agent",
      });
      setMessages((prev) => mergeById(prev, [agentMessage]));
      onThreadUpdated();
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setAgentBusy(false);
      setPendingAgentActivity(null);
      if (agentAbortRef.current === controller) agentAbortRef.current = null;
    }
  };

  type QueuedMessage = { content: string; targeted: boolean; replyTo: ThreadMessage | null; replyChatRoot: ThreadMessage | null };
  const queuedMessageRef = useRef<QueuedMessage | null>(null);

  const postUserMessage = async ({ content, targeted, replyTo: replyTarget, replyChatRoot: chatRoot }: QueuedMessage) => {
    setError(null);
    const relativeTo = chatRoot ?? replyTarget;
    try {
      const posted = await postThreadMessage({
        threadId: thread.id,
        teamId: team.id,
        content,
        parentId: chatRoot ? rootForReply(relativeTo!).id : null,
        replyToId: !chatRoot && replyTarget ? replyTarget.id : null,
        replyKind: chatRoot ? "thread" : replyTarget ? "normal" : undefined,
        targetAgent: targeted,
        authorName: currentUserName,
      });
      const next = mergeById(messages, [posted]);
      setMessages(next);
      setDraft("");
      setReplyTo(null);
      setAskAgent(false);
      onThreadUpdated();
      if (targeted) void runAgentTurn(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSend = (raw?: string, attachments?: string[]) => {
    void (async () => {
    let content = (raw ?? draft).trim();
    if (!content) return;
    if (attachments?.length) {
      const ctx = await buildAttachmentContext(attachments).catch(() => "");
      if (ctx) content = `${content}\n\n${ctx}`;
    }
    const queued: QueuedMessage = {
      content,
      targeted: askAgent || targetsAgent(content, team.agentName),
      replyTo,
      replyChatRoot,
    };
    // Same queueing as the main composer: hold the message while the agent
    // is mid-turn instead of dropping it on the floor.
    if (agentBusy) {
      queuedMessageRef.current = queued;
      return;
    }
    void postUserMessage(queued);
    })();
  };

  useEffect(() => {
    if (agentBusy || !queuedMessageRef.current) return;
    const queued = queuedMessageRef.current;
    queuedMessageRef.current = null;
    void postUserMessage(queued);
    // postUserMessage reads current render state (messages/reply targets)
    // captured in the queued snapshot for targeting; re-run when busy flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentBusy]);

  const handleDoubleTapLike = (message: ThreadMessage) => {
    setBurstId(message.id);
    window.setTimeout(() => setBurstId((current) => (current === message.id ? null : current)), 650);
    if (!message.likedByMe) void handleToggleLike(message);
  };

  const resolveAgentApproval = (approved: boolean) => {
    window.clearTimeout(agentApprovalTimerRef.current);
    agentApprovalRef.current(approved);
    setPendingAgentActivity(null);
  };

  const openReplyChat = (message: ThreadMessage) => {
    setReplyChatRoot(message);
  };

  const startNormalReply = (message: ThreadMessage) => {
    setReplyChatRoot(null);
    setReplyTo(message);
  };

  // The agent renders exactly like any other participant (Meta AI in a group
  // chat): same avatar, same name line, same actions — it only differs in
  // that it answers when @tagged.
  // Teams-style bubbles: your messages on the right (accent), everyone else
  // — including the agent, who renders like any other participant — on the
  // left. Clicking an avatar/name opens that person's profile.
  const renderMessage = (message: ThreadMessage, isReply: boolean) => {
    const children = childrenByParent.get(message.id) ?? [];
    const authorName = message.authorName || "User";
    const own = !!message.authorId && message.authorId === currentUserId;
    const openAuthor = () =>
      message.authorKind === "agent"
        ? onOpenAgentProfile?.()
        : message.authorId
          ? onOpenProfile?.({ id: message.authorId, displayName: authorName, email: null, avatarUrl: null })
          : undefined;
    return (
      <div key={message.id} className={`group ${isReply ? "ml-3 pl-4" : ""}`}>
        <div className="py-1">
          <Message align={own ? "end" : "start"} className="min-w-0 flex-1">
            <MessageContent>
            {!own && (
              <MessageHeader className="gap-1.5 text-[var(--text-secondary)]">
                <button
                  type="button"
                  onClick={openAuthor}
                  className="font-medium hover:underline"
                >
                  {authorName}
                </button>
                <MessageMetaDot />
                <span className="font-normal tabular-nums text-[var(--text-muted)]">
                  {shortTimeLabel(message.createdAt)}
                </span>
                {message.targetAgent && (
                  <span className="text-[11px] font-medium text-[var(--accent)]">@{team.agentName.split(/\s+/)[0]}</span>
                )}
              </MessageHeader>
            )}
            <div className="relative inline-block max-w-full" onDoubleClick={() => handleDoubleTapLike(message)} title="">
              {message.replyKind === "normal" && message.replyToId && (
                <div className="mb-1 max-w-full rounded-xl bg-(--fill-3)/80 px-2.5 py-1.5 text-left">
                  {(() => {
                    const referenced = messages.find((item) => item.id === message.replyToId);
                    return (
                      <>
                        <p className="truncate text-[10.5px] font-semibold text-[var(--text-secondary)]">
                          {referenced?.authorName ?? "Message"}
                        </p>
                        <p className="truncate text-[11.5px] text-[var(--text-muted)]">
                          {referenced?.content ?? "Original message"}
                        </p>
                      </>
                    );
                  })()}
                </div>
              )}
              <Bubble variant={own ? "default" : "muted"}>
                <BubbleContent>{message.content}</BubbleContent>
              </Bubble>
              {burstId === message.id && (
                <IoHeart size={44} className="pointer-events-none absolute inset-0 m-auto animate-bounce text-[var(--danger)] drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]" />
              )}
              {message.likeCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleToggleLike(message)}
                  aria-pressed={message.likedByMe}
                  title={message.likedByMe ? "Unlike" : "Like"}
                  aria-label={message.likedByMe ? "Unlike" : "Like"}
                  className={`absolute -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-elevated)] shadow ring-1 ring-(--border) ${own ? "-left-2" : "-right-2"}`}
                >
                  <IoHeart size={11} className={message.likedByMe ? "text-[var(--danger)]" : "text-[var(--text-muted)]"} />
                </button>
              )}
            </div>
            {own && (
              <MessageFooter className="gap-1.5">
                <span>Sent</span>
                <MessageMetaDot />
                <span className="tabular-nums">{shortTimeLabel(message.createdAt)}</span>
              </MessageFooter>
            )}
            <div className={`mt-0.5 flex h-7 items-center gap-4 text-[11.5px] text-[var(--text-muted)] opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 ${own ? "justify-end" : ""}`}>
              <button
                type="button"
                onClick={() => void handleToggleLike(message)}
                title={message.likedByMe ? "Unlike" : "Like"}
                aria-label={message.likedByMe ? "Unlike" : "Like"}
                className={`flex h-7 w-7 items-center justify-center transition hover:text-[var(--text-primary)] ${message.likedByMe ? "text-[var(--danger)]" : ""}`}
                aria-pressed={message.likedByMe}
              >
                {message.likedByMe ? <IoHeart size={14} /> : <IoHeartOutline size={14} />}
              </button>
              {!isReply && (
                <>
                  <button
                    type="button"
                    onClick={() => startNormalReply(message)}
                    title="Reply"
                    aria-label="Reply"
                    className="flex h-7 w-7 items-center justify-center transition hover:text-[var(--text-primary)]"
                  >
                    <IoChatbubbleOutline size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openReplyChat(message)}
                    title="Open thread"
                    aria-label="Open thread"
                    className="flex h-7 w-7 items-center justify-center transition hover:text-[var(--text-primary)]"
                  >
                    <IoGitBranchOutline size={15} />
                  </button>
                </>
              )}
              {children.length > 0 && (
                <button
                  type="button"
                  onClick={() => openReplyChat(message)}
                  title={`Open thread (${children.length})`}
                  aria-label={`Open thread (${children.length})`}
                  className="flex h-7 w-7 items-center justify-center transition hover:text-[var(--text-primary)]"
                >
                  {/*i lowk couldnt find a better icon to use lol */}
                  <IoGitBranchOutline size={15} />
                </button>
              )}
              {own && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMessage(message)}
                    title={confirmDeleteMessageId === message.id ? "Click again to delete" : "Delete message"}
                    aria-label={confirmDeleteMessageId === message.id ? "Confirm delete message" : "Delete message"}
                    className={`flex h-7 items-center justify-center gap-1 rounded-md px-1.5 transition ${
                      confirmDeleteMessageId === message.id
                        ? "bg-[var(--danger)] font-semibold text-white"
                        : "hover:text-[var(--danger)]"
                    }`}
                  >
                    <IoTrashOutline size={14} />
                    {confirmDeleteMessageId === message.id ? "Delete?" : null}
                  </button>
                </>
              )}
            </div>
            </MessageContent>
          </Message>
        </div>
      </div>
    );
  };;

  const activeReplyRoot =
    replyChatRoot
      ? messages.find((message) => message.id === replyChatRoot.id) ?? replyChatRoot
      : null;
  const activeReplyChildren = activeReplyRoot ? (childrenByParent.get(activeReplyRoot.id) ?? []) : [];

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 px-5 py-3">
        {/* <button
          type="button"
          onClick={() => {
            if (activeReplyRoot) {
              setReplyChatRoot(null);
              setReplyTo(null);
            } else {
              onBack();
            }
          }}
          aria-label={activeReplyRoot ? "Back to thread" : "Open teams panel"}
          title={activeReplyRoot ? "Back to thread" : "Open teams panel"}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
        >
          {/* <IoArrowForward size={15} />
        </button> */}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
            {activeReplyRoot ? "Replies" : thread.title}
          </h3>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            {activeReplyRoot
              ? `${activeReplyRoot.authorName} · ${thread.title}`
              : `${team.name} · @${team.agentName.split(/\s+/)[0]} is in this chat — tag them to ask${thread.forkedFrom ? " · fork" : ""}`}
          </p>
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMembersOpen((v) => !v)}
            aria-expanded={membersOpen}
            aria-haspopup="menu"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
            title="Team members"
          >
            Members · {members.length + 1}
            <IoChevronDownOutline size={14} className={`transition-transform ${membersOpen ? "rotate-180" : ""}`} />
          </button>
          {membersOpen && (
            <>
              <button
                type="button"
                aria-label="Close members"
                onClick={() => setMembersOpen(false)}
                className="fixed inset-0 z-30 cursor-default"
              />
              <div className="absolute right-0 top-full z-40 mt-2 max-h-96 w-72 overflow-y-auto rounded-2xl border border-(--border) bg-[var(--bg-elevated)] p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setMembersOpen(false);
                    onOpenAgentProfile?.();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-(--fill-1)"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--fill-2) text-[11px] font-bold text-[var(--text-primary)]">
                    {initials(team.agentName)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-[var(--text-primary)]">{team.agentName}</span>
                    <span className="block truncate text-[10.5px] text-[var(--text-muted)]">Agent · @{team.agentName.split(/\s+/)[0]}</span>
                  </span>
                </button>
                <div className="mx-2 my-1 border-t border-(--border)" />
                {members.map((member) => (
                  <div key={member.id} className="flex items-center gap-1 rounded-xl px-2 py-1 transition hover:bg-(--fill-1)">
                    <button
                      type="button"
                      onClick={() => {
                        setMembersOpen(false);
                        onOpenProfile?.({ id: member.id, displayName: member.displayName, email: member.email, avatarUrl: member.avatarUrl });
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      title={`${member.displayName}'s profile`}
                    >
                      {member.avatarUrl?.trim() ? (
                        <img src={member.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--fill-2) text-[11px] font-bold text-[var(--text-primary)]">
                          {initials(member.displayName)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                          {member.displayName}
                          {member.id === currentUserId ? " (you)" : ""}
                        </span>
                        <span className="block truncate text-[10.5px] text-[var(--text-muted)]">{member.role}</span>
                      </span>
                    </button>
                    {canManageMembers && member.id !== currentUserId && onRemoveMember && (
                      <button
                        type="button"
                        onClick={() => onRemoveMember(member)}
                        aria-label={`Remove ${member.displayName}`}
                        title="Remove member"
                        className="shrink-0 rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-(--fill-2) hover:text-[var(--danger)]"
                      >
                        <IoTrashOutline size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {canManageMembers && onInviteMember && (
                  <div className="mt-1 flex gap-1.5 border-t border-(--border) p-1.5 pt-2.5">
                    <input
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        const email = inviteEmail.trim();
                        if (!email) return;
                        setInviteEmail("");
                        setMembersOpen(false);
                        void onInviteMember(email);
                      }}
                      placeholder="Invite by email"
                      aria-label="Invite by email"
                      className="min-w-0 flex-1 rounded-lg bg-(--fill-2) px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-faint)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const email = inviteEmail.trim();
                        if (!email) return;
                        setInviteEmail("");
                        setMembersOpen(false);
                        void onInviteMember(email);
                      }}
                      className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--on-accent)] transition hover:opacity-90"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        {!activeReplyRoot && (
          <button
            type="button"
            onClick={() => void handleFork()}
            disabled={forking}
            className="shrink-0 rounded-md bg-(--fill-1) px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition hover:bg-(--fill-2) hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            {forking ? "Forking…" : "Fork thread"}
          </button>
        )}
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="flex w-full flex-col gap-5">
          {activeReplyRoot && (
            <>
              <div className="mb-2 rounded-2xl bg-(--fill-1)/90 px-5 py-4">
                <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">{activeReplyRoot.authorName}</p>
                <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                  {activeReplyRoot.content}
                </p>
              </div>
              {activeReplyChildren.length === 0 && (
                <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">No replies yet.</p>
              )}
              {activeReplyChildren.map((reply) => renderMessage(reply, true))}
            </>
          )}
          {!activeReplyRoot && (
            <>
          {loading && <p className="py-8 text-center text-[12px] text-[var(--text-muted)]">Loading thread…</p>}
          {!loading && topLevel.length === 0 && (
            <p className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              No messages yet. Say hello — or tag @{team.agentName.split(/\s+/)[0]} and they&apos;ll jump in.
            </p>
          )}
          {topLevel.map((message) => renderMessage(message, false))}
            </>
          )}
          {(agentActivities.length > 0 || pendingAgentActivity) && (
            <div className="px-1">
              <AgenticActivity
                items={agentActivities}
                pending={pendingAgentActivity}
                onApprove={() => resolveAgentApproval(true)}
                onDeny={() => resolveAgentApproval(false)}
              />
            </div>
          )}
          {agentBusy && (
            <div className="flex min-h-14 items-center gap-3 self-start rounded-2xl border border-(--border) bg-(--fill-1) px-4 py-3 text-[12px] text-[var(--text-muted)]">
              <style>{`
                @keyframes teams-thinking-wave {
                  0%, 100% { transform: scaleY(.35); opacity: .45; }
                  50% { transform: scaleY(1); opacity: 1; }
                }
              `}</style>
              <span aria-hidden="true" className="flex h-7 w-12 items-center justify-center gap-1">
                {[0, 1, 2, 3, 4, 5].map((bar) => (
                  <span
                    key={bar}
                    className="h-6 w-1 origin-center rounded-full bg-[var(--accent)]"
                    style={{
                      animation: "teams-thinking-wave 1.05s ease-in-out infinite",
                      animationDelay: `${bar * 90}ms`,
                    }}
                  />
                ))}
              </span>
              <ThinkingIndicator
                words={[`${team.agentName} is thinking`, "Using tools", "Working through it", "Preparing a reply"]}
                interval={2400}
                showIcon={false}
                className="min-w-0"
              />
              <button
                type="button"
                onClick={() => {
                  agentAbortRef.current?.abort();
                  agentApprovalRef.current(false);
                  setPendingAgentActivity(null);
                }}
                className="ml-2 font-medium text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
              >
                Stop
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-(--border) px-5 py-3.5 sm:px-6">
        <div className="w-full">
          {error && (
            <p className="mb-2 rounded-lg bg-(--fill-1) px-3 py-2 text-[11.5px] text-[var(--danger)]">{error}</p>
          )}
          {replyTo && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-(--fill-1) px-3 py-1.5 text-[11.5px] text-[var(--text-secondary)]">
              <span className="min-w-0 flex-1 truncate">
                Replying to <strong>{replyTo.authorName}</strong>: {replyTo.content}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="shrink-0 font-medium hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </div>
          )}
          {!currentUserId && (
            <p className="mb-2 text-[11.5px] text-[var(--text-muted)]">Sign in to post in this thread.</p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            
            <AIComposer
              compact
              value={draft}
              onValueChange={setDraft}
              disabled={!currentUserId}
              maxInputHeight={120}
              models={composerModels}
              defaultModel={composerModels?.length ? `${settings.provider}:${settings.model}` : undefined}
              onModelChange={onModelChange}
              defaultEffort="Medium"
              onAttach={(kind) => (kind === "folder" ? pickFolder() : pickFiles())}
              placeholder={
                activeReplyRoot
                  ? `Reply to ${activeReplyRoot.authorName}…`
                  : `Message ${team.name}… tag @${team.agentName.split(/\s+/)[0]} to ask them`
              }
              onSend={(text, detail) => handleSend(text, detail.attachments)}
              className="min-w-0 flex-[1_1_240px]"
              
            />
            <button
              type="button"
              onClick={() => setAskAgent((v) => !v)}
              aria-pressed={askAgent}
              title={`Send this message to ${team.agentName}`}
              className={`mb-1 shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition ${
                askAgent
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "text-[var(--text-secondary)] hover:bg-(--fill-1) hover:text-[var(--text-primary)]"
              }`}
            >
              @{team.agentName.split(/\s+/)[0]}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
