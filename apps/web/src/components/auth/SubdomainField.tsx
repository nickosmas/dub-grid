"use client";

const VALID_SLUG_CHARS = /^[a-z0-9-]*$/;
const PLACEHOLDER = "yourorg";

/**
 * Organization subdomain entry used on the apex login screen. The
 * `.baseDomain` suffix follows the typed text in bold, as in an address bar. Unlike the old field, it does not silently
 * strip invalid characters as you type — it surfaces a hint instead and
 * leaves normalization to the caller's submit handler.
 */
export function SubdomainField({
  value,
  onChange,
  baseDomain,
  error,
  autoFocus,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  baseDomain: string;
  error?: string | null;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const hasInvalidChars = !VALID_SLUG_CHARS.test(value.toLowerCase());
  const hint = error ?? (hasInvalidChars ? "Use letters, numbers, and hyphens only." : null);
  const showError = Boolean(error) || hasInvalidChars;

  return (
    <div
      className={hint ? "dg-subdomain-field dg-subdomain-field--has-hint" : "dg-subdomain-field"}
    >
      {/* A label, so a click anywhere in the box, the suffix included, focuses
          the input. The input sizes to its text through the hidden mirror, so
          the suffix follows what is typed and the field reads as one address. */}
      <label
        htmlFor="organization-subdomain"
        className={`dg-subdomain-field__control${showError ? " dg-subdomain-field__control--error" : ""}`}
      >
        <span className="dg-subdomain-field__sizer">
          <span className="dg-subdomain-field__mirror" aria-hidden="true">
            {value || PLACEHOLDER}
          </span>
          <input
            id="organization-subdomain"
            type="text"
            autoFocus={autoFocus}
            disabled={disabled}
            className="dg-subdomain-field__input"
            value={value}
            onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s/g, ""))}
            placeholder={PLACEHOLDER}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Organization domain"
            aria-invalid={showError}
            aria-describedby={hint ? "organization-subdomain-hint" : undefined}
          />
        </span>
        <span className="dg-subdomain-field__suffix">.{baseDomain}</span>
      </label>
      {hint && (
        <p
          id="organization-subdomain-hint"
          className={`dg-subdomain-field__hint${showError ? " dg-subdomain-field__hint--error" : ""}`}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
