/** "New" or "Changed" as a word in green or amber, never a dot a note could be mistaken for. */
export default function ChangeTag({
  label,
  tone,
  small = false,
}: {
  label: string;
  tone: "green" | "amber";
  /** For a Month cell's narrow card. */
  small?: boolean;
}) {
  const colors =
    tone === "green" ? { bg: "#BBF7D0", ink: "#14532D" } : { bg: "#FDE68A", ink: "#78350F" };
  return (
    <span
      style={{
        background: colors.bg,
        borderRadius: small ? 4 : 6,
        color: colors.ink,
        flexShrink: 0,
        fontSize: small ? 11 : 12,
        fontWeight: 600,
        lineHeight: small ? "15px" : "18px",
        padding: small ? "0 5px" : "0 7px",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}
