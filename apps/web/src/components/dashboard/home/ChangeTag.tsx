import { changeTagColors } from "@dubgrid/design-tokens";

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
  const colors = changeTagColors[tone === "green" ? "new" : "modified"];
  return (
    <span
      style={{
        background: colors.fill,
        borderRadius: small ? 4 : 6,
        color: colors.ink,
        flexShrink: 0,
        fontSize: 12,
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
