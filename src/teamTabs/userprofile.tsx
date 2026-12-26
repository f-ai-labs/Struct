/*
 * Author: F-AI
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * User profiles for Teams, Instagram-profile style.
 *
 * `UserProfileSheet` opens when you click someone's avatar/name anywhere
 * in Teams (friends, members, message authors) — or your own, which shows
 * your Teams profile. `TeamsProfileCard` is the compact version embedded
 * in Settings → Account (AccountSection.tsx) with a jump back to Teams.
 */

import { useEffect, useState } from "react";
import { IoClose } from "react-icons/io5";
import AccountActivityGraph from "../components/AccountActivityGraph";
import {
  getProfileById,
  getProfileStats,
  listFriendships,
  listUserTeams,
  respondFriendRequest,
  searchProfiles,
  sendFriendRequest,
  type FriendRequest,
  type ProfileStats,
  type TeamProfile,
} from "./assis";

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function Avatar({
  name,
  size = 40,
  ring = false,
  src,
}: {
  name: string;
  size?: number;
  ring?: boolean;
  src?: string | null;
}) {
  const ringClass = ring
    ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-elevated)]"
    : "ring-1 ring-(--border)";
  if (src?.trim()) {
    return (
      <img
        src={src}
        alt=""
        className={`shrink-0 rounded-full object-cover ${ringClass}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-(--fill-2) font-semibold text-[var(--text-primary)] ${ringClass}`}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

function memberSinceLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `Member since ${date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}`;
}

const BADGE_CLASS =
  "rounded-full bg-(--fill-2) px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]";

export interface ProfileSheetTarget extends TeamProfile {
  bio?: string;
}

interface SheetProps {
  profile: ProfileSheetTarget;
  isMe: boolean;
  onClose: () => void;
  /** Shown for other people when provided (already-friends hides it). */
  onAddFriend?: () => void;
  /** A friend request is already pending with this person. */
  requestPending?: boolean;
  /** Shown when a team is selected in the Teams view. */
  onAddToTeam?: (label: string) => void;
  /** Shown for your own profile. */
  onOpenTeams?: () => void;
}

export function UserProfileSheet({
  profile,
  isMe,
  onClose,
  onAddFriend,
  requestPending = false,
  onAddToTeam,
  onOpenTeams,
}: SheetProps) {
  const isAgent = profile.id === "agent";
  const [resolved, setResolved] = useState<TeamProfile>(profile);
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [teamNames, setTeamNames] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (!isAgent) {
          const fetched = await getProfileById(profile.id);
          if (alive && fetched) setResolved(fetched);
          const [s, teams] = await Promise.all([getProfileStats(profile.id), listUserTeams(profile.id)]);
          if (!alive) return;
          setStats(s);
          setTeamNames(teams.map((t) => t.name));
        }
      } catch {
        /* profile stats are decorative — fail quiet */
      }
    })();
    return () => {
      alive = false;
    };
  }, [isAgent, profile.id]);

  const handle = resolved.email?.split("@")[0] || resolved.displayName.toLowerCase().replace(/\s+/g, "");
  const bio =
    profile.bio ||
    (isAgent
      ? "The team's agent. Tag them in a thread and they'll answer like any other member."
      : isMe
        ? "This is you — your Teams profile."
        : null);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-[var(--scrim)] p-3 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${resolved.displayName} profile`}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-[var(--bg-elevated)] p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-(--fill-2) hover:text-[var(--text-primary)]"
          >
            <IoClose size={16} />
          </button>
        </div>
        <div className="-mt-4 flex flex-col items-center text-center">
          <Avatar name={resolved.displayName} size={84} ring src={resolved.avatarUrl} />
          <h3 className="mt-3 text-[17px] font-bold text-[var(--text-primary)]">{resolved.displayName}</h3>
          <p className="text-[12px] text-[var(--text-muted)]">
            {resolved.email || `@${handle}`}
            {isAgent ? " · Agent" : ""}
          </p>
          {(resolved.plan || resolved.createdAt) && (
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {resolved.plan && resolved.plan !== "free" && (
                <span className={BADGE_CLASS}>{resolved.plan}</span>
              )}
              {memberSinceLabel(resolved.createdAt) && (
                <span className={BADGE_CLASS}>{memberSinceLabel(resolved.createdAt)}</span>
              )}
            </div>
          )}
          {bio && <p className="mt-2 max-w-xs text-[12.5px] leading-relaxed text-[var(--text-secondary)]">{bio}</p>}

          {stats && (
            <div className="mt-4 flex items-center gap-8 text-center">
              <div>
                <p className="text-[15px] font-bold text-[var(--text-primary)]">{stats.teams}</p>
                <p className="text-[10.5px] text-[var(--text-muted)]">teams</p>
              </div>
              <div>
                <p className="text-[15px] font-bold text-[var(--text-primary)]">{stats.friends}</p>
                <p className="text-[10.5px] text-[var(--text-muted)]">friends</p>
              </div>
              <div>
                <p className="text-[15px] font-bold text-[var(--text-primary)]">{stats.threadsStarted}</p>
                <p className="text-[10.5px] text-[var(--text-muted)]">threads</p>
              </div>
            </div>
          )}

          {teamNames.length > 0 && (
            <div className="mt-4 w-full">
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {isMe ? "Your teams" : "Teams together"}
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {teamNames.map((name) => (
                  <span
                    key={name}
                    className="rounded-full bg-(--fill-2) px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {!isAgent && (
            <div className="mt-4 w-full rounded-2xl bg-(--fill-1) px-3 py-3 text-left">
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Activity
              </p>
              <AccountActivityGraph userId={profile.id} />
            </div>
          )}

          <div className="mt-5 flex w-full gap-2">
            {isMe && onOpenTeams && (
              <button
                type="button"
                onClick={() => {
                  onOpenTeams();
                  onClose();
                }}
                className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] transition hover:opacity-90"
              >
                Open Teams
              </button>
            )}
            {!isMe && requestPending && (
              <button
                type="button"
                disabled
                className="flex-1 cursor-default rounded-xl bg-(--fill-2) px-4 py-2 text-[13px] font-semibold text-[var(--text-muted)]"
              >
                Requested
              </button>
            )}
            {!isMe && !requestPending && onAddFriend && (
              <button
                type="button"
                onClick={() => {
                  onAddFriend();
                  onClose();
                }}
                className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] transition hover:opacity-90"
              >
                Add friend
              </button>
            )}
            {!isMe && onAddToTeam && (
              <button
                type="button"
                onClick={() => {
                  onAddToTeam(resolved.displayName);
                  onClose();
                }}
                className="flex-1 rounded-xl bg-(--fill-2) px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] transition hover:bg-(--fill-3)"
              >
                Add to team
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Compact card for Settings → Account ──────────────────────────────── */

export function TeamsProfileCard({
  userId,
  name,
  email,
  avatarUrl,
  onOpenTeams,
}: {
  userId: string;
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  onOpenTeams?: () => void;
}) {
  const [stats, setStats] = useState<ProfileStats | null>(null);

  useEffect(() => {
    let alive = true;
    void getProfileStats(userId)
      .then((s) => {
        if (alive) setStats(s);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);

  return (
    <div className="overflow-hidden rounded-lg bg-(--fill-0) p-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} size={44} ring src={avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">{name}</p>
          <p className="truncate text-[11.5px] text-[var(--text-muted)]">
            {email ? `@${email.split("@")[0]} · ` : ""}Teams profile
          </p>
        </div>
        {onOpenTeams && (
          <button
            type="button"
            onClick={onOpenTeams}
            className="shrink-0 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--on-accent)] transition hover:opacity-90"
          >
            Open Teams
          </button>
        )}
      </div>
      <div className="mt-3 flex items-center justify-around border-t border-(--border) pt-3 text-center">
        <div>
          <p className="text-[14px] font-bold text-[var(--text-primary)]">{stats?.teams ?? "—"}</p>
          <p className="text-[10.5px] text-[var(--text-muted)]">teams</p>
        </div>
        <div>
          <p className="text-[14px] font-bold text-[var(--text-primary)]">{stats?.friends ?? "—"}</p>
          <p className="text-[10.5px] text-[var(--text-muted)]">friends</p>
        </div>
        <div>
          <p className="text-[14px] font-bold text-[var(--text-primary)]">{stats?.threadsStarted ?? "—"}</p>
          <p className="text-[10.5px] text-[var(--text-muted)]">threads</p>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
        This is the profile other people see when they click your name in Teams.
      </p>
    </div>
  );
}

/* ── Friends card for Settings → Account ──────────────────────────────── */

const FRIEND_BTN =
  "shrink-0 rounded-lg bg-(--fill-2) px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-(--fill-3) hover:text-[var(--text-primary)]";

/**
 * Friends management lives in Settings → Account (not the Teams panel):
 * search people by name/email, send/accept friend requests, see your list.
 */
export function TeamsFriendsCard() {
  const [friends, setFriends] = useState<TeamProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TeamProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const data = await listFriendships();
      setFriends(data.friends);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await listFriendships();
        if (!alive) return;
        setFriends(data.friends);
        setIncoming(data.incoming);
        setOutgoing(data.outgoing);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale results when the query empties
      setResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchProfiles(q)
        .then((found) => {
          if (alive) setResults(found);
        })
        .catch(() => {
          if (alive) setResults([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const act = async (fn: () => Promise<void>, success?: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (success) setNotice(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const personRow = (person: TeamProfile) => {
    const alreadyFriend = friends.some((f) => f.id === person.id);
    const requested = outgoing.some((r) => r.addressee.id === person.id);
    const incomingRequest = incoming.find((r) => r.requester.id === person.id);
    return (
      <div key={person.id} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-(--fill-1)">
        <Avatar name={person.displayName} size={32} src={person.avatarUrl} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-[var(--text-primary)]">{person.displayName}</span>
          {person.email && <span className="block truncate text-[10.5px] text-[var(--text-muted)]">{person.email}</span>}
        </span>
        {alreadyFriend ? (
          <span className="shrink-0 px-2 text-[10.5px] font-medium text-[var(--text-muted)]">Friends</span>
        ) : incomingRequest ? (
          <button
            type="button"
            className={FRIEND_BTN}
            onClick={() =>
              void act(async () => {
                await respondFriendRequest(incomingRequest.id, true);
                await refresh();
              }, `${person.displayName} is now your friend.`)
            }
          >
            Accept
          </button>
        ) : requested ? (
          <span className="shrink-0 px-2 text-[10.5px] font-medium text-[var(--text-muted)]">Requested</span>
        ) : (
          <button
            type="button"
            className={FRIEND_BTN}
            onClick={() =>
              void act(async () => {
                await sendFriendRequest(person.id);
                await refresh();
              }, `Friend request sent to ${person.displayName}.`)
            }
          >
            Add friend
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="overflow-hidden rounded-lg bg-(--fill-0) p-4">
      <div className="flex items-center justify-between">
        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
          Friends{friends.length > 0 ? ` · ${friends.length}` : ""}
        </p>
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search people by name or email"
        aria-label="Search people"
        className="mt-3 h-9 w-full rounded-lg bg-(--fill-1) px-3 text-[12.5px] text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-faint)] focus:ring-1 focus:ring-(--border-strong)"
      />
      {error && <p className="mt-2 text-[11.5px] leading-snug text-[var(--danger)]">{error}</p>}
      {notice && <p className="mt-2 text-[11.5px] text-[var(--text-muted)]">{notice}</p>}

      {query.trim().length >= 1 && (
        <div className="mt-2">
          {searching && results.length === 0 ? (
            <p className="px-1.5 py-1 text-[11.5px] text-[var(--text-muted)]">Searching…</p>
          ) : results.length === 0 ? (
            <p className="px-1.5 py-1 text-[11.5px] text-[var(--text-muted)]">No people match “{query.trim()}”.</p>
          ) : (
            results.map(personRow)
          )}
        </div>
      )}

      {incoming.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">Requests to you</p>
          {incoming.map((request) => (
            <div key={request.id} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-(--fill-1)">
              <Avatar name={request.requester.displayName} size={32} src={request.requester.avatarUrl} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                {request.requester.displayName}
              </span>
              <button
                type="button"
                className={FRIEND_BTN}
                onClick={() =>
                  void act(async () => {
                    await respondFriendRequest(request.id, true);
                    await refresh();
                  }, "Friend added.")
                }
              >
                Accept
              </button>
              <button
                type="button"
                className={FRIEND_BTN}
                onClick={() =>
                  void act(async () => {
                    await respondFriendRequest(request.id, false);
                    await refresh();
                  })
                }
              >
                Decline
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-col">
        {friends.length === 0 ? (
          <p className="text-[11.5px] leading-relaxed text-[var(--text-muted)]">
            No friends yet — search above to find people.
          </p>
        ) : (
          friends.map((friend) => (
            <div key={friend.id} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-(--fill-1)">
              <Avatar name={friend.displayName} size={32} src={friend.avatarUrl} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-[var(--text-primary)]">{friend.displayName}</span>
                {friend.email && <span className="block truncate text-[10.5px] text-[var(--text-muted)]">{friend.email}</span>}
              </span>
              <span className="shrink-0 text-[10.5px] text-[var(--text-faint)]">Friend</span>
            </div>
          ))
        )}
      </div>

      {outgoing.length > 0 && (
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">
          Waiting on: {outgoing.map((r) => r.addressee.displayName).join(", ")}
        </p>
      )}
    </div>
  );
}
