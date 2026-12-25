"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleCheck,
  PieChart,
  Send,
  Users,
} from "lucide-react";
import { AccessInsignia } from "@/components/staff/AccessInsignia";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { AutoplayDemo } from "./AutoplayDemo";
import { DEMO_STEPS } from "./demo-autoplay";
import { useIsStill } from "./use-is-still";

const NAME = "Diane Patterson";
const PERSON = { id: "diane-patterson", avatarColor: 12 };
const READ_MS = 420;
/** The new role is seen on the profile before the permissions slide over it. */
const SETTLE_MS = 750;
const SLIDE_MS = 420;

const ROLES = [
  { id: "user", label: "User", note: "Sees the schedule" },
  { id: "admin", label: "Admin", note: "Makes the changes you allow" },
] as const;

const PERMISSIONS = [
  {
    id: "schedule",
    title: "Schedule",
    note: "Edit shifts and schedule notes.",
    Icon: CalendarDays,
  },
  {
    id: "publish",
    title: "Publish schedule",
    note: "Make draft changes live for staff.",
    Icon: Send,
  },
  {
    id: "requests",
    title: "Shift requests",
    note: "Approve or decline pickups, swaps and call-offs.",
    Icon: CircleCheck,
  },
  { id: "staff", title: "Staff", note: "Add people and change their details.", Icon: Users },
  {
    id: "reports",
    title: "Reports",
    note: "See hours and activity, and export them.",
    Icon: PieChart,
  },
] as const;

type Role = (typeof ROLES)[number]["id"];
type Permission = (typeof PERMISSIONS)[number]["id"];

/** What a new Admin can do before the demo adds to it. */
const STARTING: readonly Permission[] = ["schedule", "publish"];
const FINISHED: readonly Permission[] = [...STARTING, "requests", "staff"];

/** One person goes from User to Admin, then gets only the permissions they need. */
export function AccessDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const isAutoPressRef = useRef(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const isStill = useIsStill();
  const [role, setRole] = useState<Role>("user");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [screen, setScreen] = useState<"profile" | "permissions">("profile");
  /** A switch still sliding in can't be pressed where it will be. */
  const [isSettled, setIsSettled] = useState(false);
  const [allowed, setAllowed] = useState(STARTING);
  const [announcement, setAnnouncement] = useState("");

  const reset = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    setRole("user");
    setIsMenuOpen(false);
    setScreen("profile");
    setIsSettled(false);
    setAllowed(STARTING);
  }, []);
  useEffect(() => reset, [isStill, reset]);

  const showsPermissions = isStill || screen === "permissions";
  const shownRole = isStill ? "admin" : role;
  const switchedOn = isStill ? FINISHED : allowed;

  /** What was pressed may be gone by now, so focus stays with the demo. */
  function tell(message: string) {
    if (isAutoPressRef.current) return;
    setAnnouncement(message);
    rootRef.current?.focus({ preventScroll: true });
  }

  function chooseRole(next: Role) {
    timersRef.current.forEach(clearTimeout);
    setRole(next);
    setIsMenuOpen(false);
    tell(
      next === "admin" ? `${NAME} is now an Admin. Choose what they can do.` : `${NAME} is a User.`,
    );
    if (next === "user") return;
    timersRef.current = [
      setTimeout(() => setScreen("permissions"), SETTLE_MS),
      setTimeout(() => setIsSettled(true), SETTLE_MS + SLIDE_MS),
    ];
  }

  function goBack() {
    setScreen("profile");
    setIsSettled(false);
    tell(`Back to ${NAME}'s profile.`);
  }

  function toggle(id: Permission) {
    setAllowed((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]));
  }

  return (
    <AutoplayDemo
      rootRef={rootRef}
      isAutoPressRef={isAutoPressRef}
      steps={DEMO_STEPS.access}
      pointer="mouse"
      readMs={READ_MS}
      stillLabel={
        isStill
          ? "Permissions in DubGrid, with a switch for each thing an Admin can see or change"
          : undefined
      }
      onReset={reset}
    >
      <div
        ref={rootRef}
        role="group"
        aria-label="Making someone an Admin in DubGrid"
        tabIndex={-1}
        className="landing-panel landing-access"
      >
        <div className="landing-access-card">
          <div className="landing-access-screen landing-access-profile" inert={showsPermissions}>
            <div className="landing-access-person">
              <PersonAvatar person={PERSON} name={NAME} size={52} />
              <div className="landing-access-text">
                <span className="landing-access-name">
                  {NAME}
                  <AccessInsignia orgRole={shownRole} size="md" />
                </span>
                <span className="landing-access-note">Registered Nurse</span>
              </div>
              <span className="landing-access-status">
                <Check aria-hidden="true" size={13} strokeWidth={2.5} />
                Active
              </span>
            </div>
            <div className="landing-access-fields">
              <Field label="Phone" value="(415) 555-0134" />
              <Field label="Email" value="diane@willowcreek.example" />
              <Field label="Employment" value="Full-time" />
              <div className="landing-access-field">
                <span id="landing-access-role" className="landing-access-label">
                  Access role
                </span>
                <button
                  type="button"
                  className="landing-access-value"
                  data-do="roles"
                  aria-expanded={isMenuOpen}
                  aria-label={`Access role: ${shownRole === "admin" ? "Admin" : "User"}`}
                  onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
                >
                  {shownRole === "admin" ? "Admin" : "User"}
                  <ChevronDown aria-hidden="true" size={17} />
                </button>
                <div
                  className="landing-access-menu"
                  role="group"
                  aria-labelledby="landing-access-role"
                  inert={!isMenuOpen}
                >
                  {ROLES.map(({ id, label, note }) => (
                    <button
                      key={id}
                      type="button"
                      className="landing-access-option"
                      data-do={id}
                      data-beside={94}
                      aria-pressed={shownRole === id}
                      onClick={() => chooseRole(id)}
                    >
                      <span className="landing-access-text">
                        <strong>{label}</strong>
                        <span className="landing-access-note">{note}</span>
                      </span>
                      {shownRole === id && <Check aria-hidden="true" size={18} />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="landing-access-areas">
              <span className="landing-access-label">Schedule areas</span>
              <ul>
                <li data-on>Skilled Nursing</li>
                <li data-on>Sheltered Care</li>
                <li>Memory Care</li>
              </ul>
            </div>
            <span className="landing-access-note">Joined Mar 2, 2026</span>
          </div>

          <div
            className="landing-access-screen landing-access-permissions"
            inert={!showsPermissions}
          >
            <div className="landing-access-heading">
              <button
                type="button"
                className="landing-access-back"
                aria-label={`Back to ${NAME}`}
                onClick={goBack}
              >
                <ChevronLeft aria-hidden="true" size={20} />
              </button>
              <div className="landing-access-text">
                <span className="landing-access-title">Edit permissions</span>
                <span className="landing-access-name landing-access-note">
                  {NAME}
                  <AccessInsignia orgRole="admin" />
                </span>
              </div>
              <PersonAvatar person={PERSON} name={NAME} size={38} />
            </div>
            {PERMISSIONS.map(({ id, title, note, Icon }) => (
              <div key={id} className="landing-access-row">
                <span aria-hidden="true" className="landing-access-icon">
                  <Icon size={17} />
                </span>
                <div className="landing-access-text">
                  <strong>{title}</strong>
                  <span className="landing-access-note">{note}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="landing-access-switch"
                  data-do={isSettled ? id : undefined}
                  data-beside={0}
                  aria-checked={switchedOn.includes(id)}
                  aria-label={title}
                  onClick={() => toggle(id)}
                />
              </div>
            ))}
          </div>
        </div>
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </div>
    </AutoplayDemo>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="landing-access-field">
      <span className="landing-access-label">{label}</span>
      <span className="landing-access-value">{value}</span>
    </div>
  );
}
