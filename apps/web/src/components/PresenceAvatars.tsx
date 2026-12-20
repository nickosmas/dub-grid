"use client";

import { getAvatarStackGeometry, getAvatarTypography } from "@dubgrid/design-tokens";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { OnlineUser } from "@/hooks/useSchedulePresence";
import { getAvatarInitials } from "@/lib/utils";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { AvatarStack } from "@/components/ui/avatar-stack";

const FACE_SIZE = 28;
/** Grace for the pointer to travel from the label onto the card without it closing. */
const ROSTER_CLOSE_DELAY_MS = 160;

/** Extra detail the roster card shows when it has been loaded for a user. */
export interface PresenceProfile {
  orgRole?: string | null;
  email?: string | null;
}

interface PresenceAvatarsProps {
  onlineUsers: OnlineUser[];
  profiles?: Map<string, PresenceProfile>;
  /** Called when the roster opens, so profile detail can be fetched on demand. */
  onRosterOpen?: () => void;
  /** Stored colors by account id, for editors whose presence carries none (older clients). */
  avatarColors?: ReadonlyMap<string, number>;
}

function displayPresenceName(user: OnlineUser): string {
  return user.userName;
}

function Avatar({
  user,
  size,
  avatarColor,
}: {
  user: OnlineUser;
  size: number;
  avatarColor?: number;
}) {
  const tone = useAvatarTone(user.userId, user.avatarColor ?? avatarColor);
  return (
    <div
      style={{
        ...getAvatarTypography(size),
        width: size,
        height: size,
        boxSizing: "border-box",
        borderRadius: "50%",
        background: tone.backgroundColor,
        border: `1px solid ${tone.borderColor}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: tone.textColor,
        flexShrink: 0,
      }}
    >
      {getAvatarInitials(user.userName)}
    </div>
  );
}

// Viewing/editing is deliberately not surfaced: presence only marks a cell as
// being edited while an edit panel is open, so plenty of real editing reads as
// "viewing". Reinstate once presence tracks activity rather than panel state.

export default function PresenceAvatars({
  onlineUsers,
  profiles,
  onRosterOpen,
  avatarColors,
}: PresenceAvatarsProps) {
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterPos, setRosterPos] = useState<{ x: number; y: number } | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const labelRef = useRef<HTMLButtonElement | null>(null);

  const cancelClose = useCallback(() => {
    if (!closeTimerRef.current) return;
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const openRoster = useCallback(() => {
    cancelClose();
    const rect = labelRef.current?.getBoundingClientRect();
    if (rect) setRosterPos({ x: rect.left, y: rect.bottom });
    setRosterOpen((wasOpen) => {
      if (!wasOpen) onRosterOpen?.();
      return true;
    });
  }, [cancelClose, onRosterOpen]);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setRosterOpen(false);
    }, ROSTER_CLOSE_DELAY_MS);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  useEffect(() => {
    if (!rosterOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelClose();
        setRosterOpen(false);
        labelRef.current?.blur();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [rosterOpen, cancelClose]);

  const otherUsers = onlineUsers.filter((user) => !user.isSameUser);

  if (otherUsers.length === 0) return null;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
      <button
        ref={labelRef}
        type="button"
        aria-expanded={rosterOpen}
        aria-haspopup="dialog"
        onMouseEnter={openRoster}
        onMouseLeave={scheduleClose}
        onFocus={openRoster}
        onBlur={scheduleClose}
        onClick={() => (rosterOpen ? setRosterOpen(false) : openRoster())}
        style={{
          display: "inline-flex",
          background: "none",
          border: "none",
          borderRadius: getAvatarStackGeometry(FACE_SIZE).chip.radius,
          padding: 0,
          cursor: "pointer",
        }}
      >
        <span className="sr-only" role="status">
          {otherUsers.length} online
        </span>
        <AvatarStack
          chip="online"
          people={otherUsers.map((user) => ({
            id: user.editorSessionId,
            userId: user.userId,
            name: displayPresenceName(user),
            avatarColor: user.avatarColor ?? avatarColors?.get(user.userId),
          }))}
          size={FACE_SIZE}
        />
      </button>

      {rosterOpen &&
        rosterPos &&
        createPortal(
          <div
            role="dialog"
            aria-label="Editors online"
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              left: rosterPos.x,
              top: rosterPos.y + 8,
              minWidth: 260,
              maxWidth: 340,
              maxHeight: "60vh",
              overflowY: "auto",
              background: "var(--dg-color-surface)",
              border: "1px solid var(--dg-color-border)",
              borderRadius: "var(--dg-radius-lg)",
              boxShadow: "0 8px 24px rgba(0,0,0,0.14), 0 0 0 1px rgba(0,0,0,0.04)",
              zIndex: 10000,
              padding: 12,
            }}
          >
            <div
              style={{
                fontSize: "var(--dg-fs-footnote)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
                marginBottom: 8,
              }}
            >
              Editors online
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {otherUsers.map((user) => {
                const profile = profiles?.get(user.userId);
                const details = [profile?.orgRole, profile?.email].filter(Boolean) as string[];
                return (
                  <div
                    key={user.editorSessionId}
                    style={{ display: "flex", alignItems: "flex-start", gap: 8 }}
                  >
                    <Avatar
                      user={user}
                      size={FACE_SIZE}
                      avatarColor={avatarColors?.get(user.userId)}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                        }}
                      >
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {displayPresenceName(user)}
                        </span>
                      </div>

                      {details.length > 0 && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-badge)",
                            color: "var(--dg-color-text-faint)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {details.join(" · ")}
                        </div>
                      )}

                      {user.sessionCount > 1 && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-badge)",
                            color: "var(--dg-color-text-faint)",
                          }}
                        >
                          {`${user.sessionCount} tabs or devices`}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
