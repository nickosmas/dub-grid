"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

const SEND_TIMEOUT_MS = 10_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PlaceIconName = "mail" | "globe" | "people";

const PLACES: { icon: PlaceIconName; title: string; body: string }[] = [
  {
    icon: "mail",
    title: "Your invite email",
    body: "Its button opens your organization's sign-in page.",
  },
  {
    icon: "globe",
    title: "Your browser",
    body: "If you've signed in on the web, it's in the address bar.",
  },
  {
    icon: "people",
    title: "Your manager or a coworker",
    body: "Ask anyone you work with. You all use the same domain.",
  },
];

/** The same line glyphs the phone's help sheet draws. */
function PlaceIcon({ name, size = 22 }: { name: PlaceIconName | "lock"; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "globe" ? 1.56 : name === "lock" ? 2.2 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "mail" ? (
        <>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M4 7l8 6 8-6" />
        </>
      ) : name === "globe" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.2 12h17.6" />
          <path d="M12 3c-2.7 2.6-4 5.6-4 9s1.3 6.4 4 9M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9" />
        </>
      ) : name === "people" ? (
        <>
          <circle cx="9" cy="8.5" r="3.2" />
          <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <circle cx="17" cy="9.5" r="2.5" />
          <path d="M16.5 14.2c2.2.2 3.6 1.7 4 4.3" />
        </>
      ) : (
        <>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
      )}
    </svg>
  );
}

/**
 * Where a domain already is, then a way to have it emailed. The answer is the
 * same for every address, so the screen never says whether an account exists.
 */
export function DomainHelpModal({
  baseDomain,
  onClose,
}: {
  baseDomain: string;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function send() {
    const address = email.trim();
    if (!address) {
      setError("Enter your email.");
      return;
    }
    if (!EMAIL_PATTERN.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetchWithTimeout(
        "/api/domain-reminder",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: address }),
        },
        SEND_TIMEOUT_MS,
      );
      if (res.status === 429) {
        setError("Too many requests. Wait a few minutes and try again.");
        return;
      }
      if (!res.ok) {
        setError("We couldn't send that email. Try again.");
        return;
      }
      setSentTo(address);
    } catch {
      setError("We couldn't send that email. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sentTo) {
    return (
      <Modal
        title="Check your email"
        onClose={onClose}
        footer={
          <div className="flex justify-end">
            <Button type="button" className="dg-btn dg-btn-primary" onClick={onClose}>
              Got it
            </Button>
          </div>
        }
      >
        <div className="dg-domain-help__sent">
          <span className="dg-domain-help__sent-mark">
            <PlaceIcon name="mail" size={30} />
          </span>
          <p className="dg-domain-help__sent-copy">
            If <strong>{sentTo}</strong> has an account, we&apos;ve sent it the organizations it
            belongs to, each with its domain.
          </p>
          <p className="dg-auth-modal-copy dg-domain-help__aside">
            Nothing there in a few minutes? Check spam, or ask your manager or a coworker.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Find your domain"
      onClose={onClose}
      footer={
        <div className="dg-domain-help__actions">
          <Button type="button" className="dg-btn dg-btn-secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            type="submit"
            form="domain-reminder-form"
            className="dg-btn dg-btn-primary"
            disabled={sending}
          >
            <ButtonLoading loading={sending} spinnerSize={16}>
              Email me
            </ButtonLoading>
          </Button>
        </div>
      }
    >
      <div className="dg-domain-help__address-card">
        <span className="dg-domain-help__address">
          <PlaceIcon name="lock" size={13} />
          <span>
            <mark className="dg-domain-help__address-mark">yourorg</mark>.{baseDomain}
          </span>
        </span>
        <p className="dg-domain-help__address-caption">
          Your domain is the first part of your organization&apos;s address.
        </p>
      </div>
      <h2 className="dg-domain-help__heading">Where to find it</h2>
      <ul className="dg-domain-help__places">
        {PLACES.map((place) => (
          <li key={place.title} className="dg-domain-help__place">
            <span className="dg-domain-help__icon">
              <PlaceIcon name={place.icon} />
            </span>
            <span>
              <span className="dg-domain-help__place-title">{place.title}</span>
              <span className="dg-auth-modal-copy">{place.body}</span>
            </span>
          </li>
        ))}
      </ul>
      <form
        id="domain-reminder-form"
        className="dg-domain-help__email"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!sending) void send();
        }}
      >
        <label htmlFor="domain-reminder-email" className="dg-domain-help__place-title">
          Or get it by email
        </label>
        <p className="dg-auth-modal-copy" id="domain-reminder-description">
          We&apos;ll send your organizations and their domains to the email you sign in with.
        </p>
        <input
          id="domain-reminder-email"
          type="email"
          autoComplete="email"
          className="dg-auth-input"
          placeholder="Email"
          value={email}
          disabled={sending}
          aria-describedby={
            error
              ? "domain-reminder-description domain-reminder-error"
              : "domain-reminder-description"
          }
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
        />
        {error && (
          <p
            id="domain-reminder-error"
            className="dg-subdomain-field__hint dg-subdomain-field__hint--error"
          >
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
