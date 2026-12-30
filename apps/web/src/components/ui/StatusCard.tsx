import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { NaturalIcon, type NaturalIconName } from "./NaturalIcon";

const DETAIL_STYLE: CSSProperties = {
  fontSize: "var(--dg-fs-caption)",
  color: "var(--dg-color-text-secondary)",
};

interface StatusCardProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  icon: NaturalIconName;
  /** A small label over the title, such as "Planned". */
  eyebrow?: string;
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  /** Something planned, which isn't true yet. */
  dashed?: boolean;
  /** Moves the actions to a row of their own where the text would get too narrow. */
  wrapAction?: boolean;
  /** A row of its own under everything else. */
  footer?: ReactNode;
}

/** Where an account, an invitation or an organization stands: a plain card whose icon carries the state. */
export function StatusCard({
  icon,
  eyebrow,
  title,
  detail,
  action,
  dashed = false,
  wrapAction = false,
  footer,
  ...rest
}: StatusCardProps) {
  return (
    <section
      {...rest}
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: footer || wrapAction ? "wrap" : undefined,
        gap: 12,
        padding: "12px 14px",
        borderRadius: "var(--dg-radius-lg)",
        minWidth: 0,
        border: dashed
          ? "1px dashed var(--dg-color-border-strong)"
          : "1px solid var(--dg-color-border)",
        background: "var(--dg-color-surface)",
      }}
    >
      <NaturalIcon name={icon} size={25} />
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          flex: wrapAction ? "999 1 200px" : 1,
          minWidth: 0,
        }}
      >
        {eyebrow ? <span style={{ ...DETAIL_STYLE, fontWeight: 600 }}>{eyebrow}</span> : null}
        <span
          className="dg-tabular-nums"
          style={{
            fontSize: "var(--dg-fs-label)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {title}
        </span>
        {detail ? (
          <span className="dg-tabular-nums [overflow-wrap:anywhere]" style={DETAIL_STYLE}>
            {detail}
          </span>
        ) : null}
      </span>
      {action ? (
        <div className={wrapAction ? "flex flex-[1_0_auto] gap-2 *:flex-1" : "shrink-0"}>
          {action}
        </div>
      ) : null}
      {footer ? <div className="w-full empty:hidden">{footer}</div> : null}
    </section>
  );
}
