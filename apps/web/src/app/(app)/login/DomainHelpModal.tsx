"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

const SEND_TIMEOUT_MS = 10_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLACES = [
  {
    title: "In your invite email",
    body: () => <>Its button opens your organization&apos;s sign-in page.</>,
  },
  {
    title: "In your browser",
    body: (baseDomain: string) => (
      <>
        If you&apos;ve signed in on the web, it&apos;s the first part of the address, as in{" "}
        <strong>yourorg</strong>.{baseDomain}.
      </>
    ),
  },
  {
    title: "From your manager or a coworker",
    body: () => (
      <>Everyone at your organization uses the same domain, so anyone you work with can tell you.</>
    ),
  },
];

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
        <p className="dg-auth-modal-copy">
          If <strong>{sentTo}</strong> has an account, we&apos;ve sent it the organizations it
          belongs to, each with its domain.
        </p>
        <p className="dg-auth-modal-copy dg-domain-help__aside">
          Nothing there in a few minutes? Check spam, or ask your manager or a coworker.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title="How to find your domain"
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
      <ol className="dg-domain-help__places">
        {PLACES.map((place, index) => (
          <li key={place.title} className="dg-domain-help__place">
            <span className="dg-domain-help__step" aria-hidden="true">
              {index + 1}
            </span>
            <span>
              <span className="dg-domain-help__place-title">{place.title}</span>
              <span className="dg-auth-modal-copy">{place.body(baseDomain)}</span>
            </span>
          </li>
        ))}
      </ol>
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
