import { cn } from "@/lib/utils";

/**
 * The color icons banners, toasts and status cards draw. Everything else in
 * the app uses Lucide (owner, 2026-12-29).
 */
const DRAWINGS = {
  road: (
    <>
      <rect x="7" y="9" width="3.4" height="20.5" rx="1.4" fill="#64748b" />
      <rect x="21.6" y="9" width="3.4" height="20.5" rx="1.4" fill="#64748b" />
      <circle
        cx="8.7"
        cy="4.9"
        r="3"
        fill="#fbbf24"
        stroke="#b45309"
        strokeOpacity=".35"
        strokeWidth=".6"
      />
      <circle
        cx="23.3"
        cy="4.9"
        r="3"
        fill="#fbbf24"
        stroke="#b45309"
        strokeOpacity=".35"
        strokeWidth=".6"
      />
      <rect x="2" y="8.2" width="28" height="7" rx="1.4" fill="#ea580c" />
      <path
        d="M4.1 15.2l2.6-7h4l-2.6 7zM12.7 15.2l2.6-7h4l-2.6 7zM21.3 15.2l2.6-7h4l-2.6 7z"
        fill="#ffffff"
      />
      <rect x="2" y="17.7" width="28" height="7" rx="1.4" fill="#ea580c" />
      <path
        d="M4.1 24.7l2.6-7h4l-2.6 7zM12.7 24.7l2.6-7h4l-2.6 7zM21.3 24.7l2.6-7h4l-2.6 7z"
        fill="#ffffff"
      />
    </>
  ),
  message: (
    <>
      <path
        d="M8.5 18h6.3l2.2 8.6a1.9 1.9 0 0 1-1.8 2.4h-2a1.9 1.9 0 0 1-1.8-1.4z"
        fill="#64748b"
      />
      <path
        d="M13 9.5 24.3 3.8A1.2 1.2 0 0 1 26 4.9v19.2a1.2 1.2 0 0 1-1.7 1.1L13 19.5z"
        fill="#ef4444"
      />
      <path d="M13 9.5v10H7A4 4 0 0 1 3 15.5v-2a4 4 0 0 1 4-4z" fill="#3b82f6" />
    </>
  ),
  draft: (
    <>
      <rect
        x="3.5"
        y="3"
        width="21"
        height="26"
        rx="3.5"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M8.5 10.5h7.5M8.5 16h5.5" fill="none" stroke="#3b82f6" strokeWidth="2.4" />
      <g transform="translate(21.8 18.8) rotate(40)">
        <path
          d="M-2.9-8.5a2.4 2.4 0 0 1 2.4-2.4h1a2.4 2.4 0 0 1 2.4 2.4V6h-5.8z"
          fill="#fbbf24"
          stroke="#b45309"
          strokeOpacity=".35"
          strokeWidth=".6"
        />
        <path d="M-2.9 6h5.8L.5 11.3a.6.6 0 0 1-1 0z" fill="#1f2937" />
      </g>
    </>
  ),
  published: (
    <>
      <rect
        x="3"
        y="5"
        width="26"
        height="24"
        rx="4"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M3 12.5V9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3.5z" fill="#ef4444" />
      <path d="M9.5 2.8v4.4M22.5 2.8v4.4" fill="none" stroke="#64748b" strokeWidth="2.6" />
      <path d="m10.5 20 4 4 7.5-7.7" fill="none" stroke="#16a34a" strokeWidth="3.2" />
    </>
  ),
  conflict: (
    <>
      <rect
        x="3"
        y="5"
        width="26"
        height="24"
        rx="4"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M3 12.5V9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3.5z" fill="#ef4444" />
      <path d="M9.5 2.8v4.4M22.5 2.8v4.4" fill="none" stroke="#64748b" strokeWidth="2.6" />
      <path d="m12 16.7 8 8M20 16.7l-8 8" fill="none" stroke="#dc2626" strokeWidth="3.2" />
    </>
  ),
  day: (
    <>
      <rect
        x="3"
        y="5"
        width="26"
        height="24"
        rx="4"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M3 12.5V9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3.5z" fill="#ef4444" />
      <path d="M9.5 2.8v4.4M22.5 2.8v4.4" fill="none" stroke="#64748b" strokeWidth="2.6" />
      <path d="M13.7 17.5 16.7 15.7V25" fill="none" stroke="#1f2937" strokeWidth="3" />
    </>
  ),
  notSetUp: (
    <>
      <rect
        x="3"
        y="5"
        width="26"
        height="24"
        rx="4"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M3 12.5V9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3.5z" fill="#ef4444" />
      <path d="M9.5 2.8v4.4M22.5 2.8v4.4" fill="none" stroke="#64748b" strokeWidth="2.6" />
      <circle cx="24" cy="24" r="7" fill="#dc2626" />
      <path d="m21.5 26.5 5-5" fill="none" stroke="#ffffff" strokeWidth="2.4" />
    </>
  ),
  warning: (
    <>
      <path
        d="M13.4 4.2a3 3 0 0 1 5.2 0l10.8 19a3 3 0 0 1-2.6 4.5H5.2a3 3 0 0 1-2.6-4.5z"
        fill="#fbbf24"
        stroke="#b45309"
        strokeOpacity=".35"
        strokeWidth=".6"
      />
      <path d="M16 11v7M16 22.8v.1" fill="none" stroke="#1f2937" strokeWidth="3.2" />
    </>
  ),
  error: (
    <>
      <path
        d="M11.3 2.5h9.4a2 2 0 0 1 1.4.6l6.8 6.8a2 2 0 0 1 .6 1.4v9.4a2 2 0 0 1-.6 1.4l-6.8 6.8a2 2 0 0 1-1.4.6h-9.4a2 2 0 0 1-1.4-.6l-6.8-6.8a2 2 0 0 1-.6-1.4v-9.4a2 2 0 0 1 .6-1.4l6.8-6.8a2 2 0 0 1 1.4-.6z"
        fill="#dc2626"
      />
      <path d="M16 9.5v8M16 22.3v.1" fill="none" stroke="#ffffff" strokeWidth="3.3" />
    </>
  ),
  done: (
    <>
      <circle cx="16" cy="16" r="13.5" fill="#16a34a" />
      <path d="m10 16.5 4.3 4.3 8-9" fill="none" stroke="#ffffff" strokeWidth="3.4" />
    </>
  ),
  info: (
    <>
      <circle cx="16" cy="16" r="13.5" fill="#3b82f6" />
      <path d="M16 14.5v8M16 9.5v.1" fill="none" stroke="#ffffff" strokeWidth="3.4" />
    </>
  ),
  view: (
    <>
      <path
        d="M1.5 16C5.5 9 10.5 6.5 16 6.5S26.5 9 30.5 16c-4 7-9 9.5-14.5 9.5S5.5 23 1.5 16z"
        fill="#ffffff"
      />
      <circle cx="16" cy="16" r="5.3" fill="#1f2937" />
    </>
  ),
  mask: (
    <>
      <g transform="scale(1.3333)">
        <path
          d="M2 12a5 5 0 0 0 5 5 8 8 0 0 1 5 2 8 8 0 0 1 5-2 5 5 0 0 0 5-5V6h-5a8 8 0 0 0-5 2 8 8 0 0 0-5-2H2z"
          fill="#fbbf24"
        />
        <path
          d="M5.5 10.5c2 0 4 .6 4 3-2.6 0-4 0-4-3zM18.5 10.5c-2 0-4 .6-4 3 2.6 0 4 0 4-3z"
          fill="#1f2937"
        />
      </g>
    </>
  ),
  practice: (
    <>
      <path
        d="M12.3 3.5h7.4V11l7.2 13.2A3.3 3.3 0 0 1 24 29H8a3.3 3.3 0 0 1-2.9-4.8L12.3 11z"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path
        d="M8.7 17.6h14.6l3.6 6.6A3.3 3.3 0 0 1 24 29H8a3.3 3.3 0 0 1-2.9-4.8z"
        fill="#2dd4bf"
      />
      <path d="M11.5 3.3h9" fill="none" stroke="#94a3b8" strokeWidth="2.8" />
    </>
  ),
  away: (
    <>
      <g transform="rotate(45 16 16)">
        <path
          d="M14 10.5 2.3 18.8v2.2L14 18.6zM18 10.5l11.7 8.3v2.2L18 18.6zM14.5 23.5l-4.7 3.8v1.7L16 27.7l6.2 1.3v-1.7l-4.7-3.8z"
          fill="#bfdbfe"
          stroke="#bfdbfe"
          strokeWidth="1.6"
        />
        <path
          d="M16 1c2.1 0 3.4 2.9 3.4 5.6v15.2c0 3-1.6 6.7-3.4 8.2-1.8-1.5-3.4-5.2-3.4-8.2V6.6C12.6 3.9 13.9 1 16 1z"
          fill="#ffffff"
        />
      </g>
    </>
  ),
  elsewhere: (
    <>
      <path d="M13.2 22h5.6l.9 5h-7.4z" fill="#94a3b8" />
      <rect x="8.5" y="26.3" width="15" height="2.7" rx="1.35" fill="#94a3b8" />
      <rect x="2" y="3" width="28" height="20.5" rx="3.6" fill="#64748b" />
      <rect x="4.2" y="5.2" width="23.6" height="16.1" rx="1.7" fill="#7dd3fc" />
    </>
  ),
  locked: (
    <>
      <path d="M9.5 15v-4.5a6.5 6.5 0 0 1 13 0V15" fill="none" stroke="#64748b" strokeWidth="3.3" />
      <rect
        x="5.3"
        y="14"
        width="21.4"
        height="15"
        rx="3.5"
        fill="#fbbf24"
        stroke="#b45309"
        strokeOpacity=".35"
        strokeWidth=".6"
      />
      <path d="M16 19.7v3.6" fill="none" stroke="#1f2937" strokeWidth="3.3" />
    </>
  ),
  delete: (
    <>
      <path
        d="M6 10h20l-1.6 16.7a3 3 0 0 1-3 2.8H10.6a3 3 0 0 1-3-2.8z"
        fill="#94a3b8"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M12.8 15l.4 9.5M19.2 15l-.4 9.5" fill="none" stroke="#ffffff" strokeWidth="2.2" />
      <rect x="3.5" y="5.5" width="25" height="4.2" rx="2" fill="#64748b" />
      <rect x="12" y="3" width="8" height="4" rx="1.5" fill="#64748b" />
    </>
  ),
  waiting: (
    <>
      <path
        d="M8 5h16v3c0 4-5 6-5 8s5 4 5 8v3H8v-3c0-4 5-6 5-8s-5-4-5-8z"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path
        d="M10.3 10h11.4c-1 2.3-4.2 3.8-5.7 5.7-1.5-1.9-4.7-3.4-5.7-5.7zM9.5 26.5c0-4 4-4.5 6.5-7 2.5 2.5 6.5 3 6.5 7z"
        fill="#fbbf24"
      />
      <rect x="5.5" y="2.5" width="21" height="4" rx="1.8" fill="#b45309" />
      <rect x="5.5" y="25.5" width="21" height="4" rx="1.8" fill="#b45309" />
    </>
  ),
  pending: (
    <>
      <circle cx="16" cy="16" r="12.5" fill="#ffffff" stroke="#3b82f6" strokeWidth="3" />
      <path d="M16 9.5V16l4.3 2.7" fill="none" stroke="#1f2937" strokeWidth="2.6" />
    </>
  ),
  deadline: (
    <>
      <path d="M9 25.5 6.8 28.8M23 25.5l2.2 3.3" fill="none" stroke="#ef4444" strokeWidth="3" />
      <g transform="translate(6.8 7.6) rotate(-42)">
        <path
          d="M-4.6 0a4.6 4.6 0 0 1 9.2 0 .8.8 0 0 1-.8.8h-7.6a.8.8 0 0 1-.8-.8z"
          fill="#d97706"
        />
      </g>
      <g transform="translate(25.2 7.6) rotate(42)">
        <path
          d="M-4.6 0a4.6 4.6 0 0 1 9.2 0 .8.8 0 0 1-.8.8h-7.6a.8.8 0 0 1-.8-.8z"
          fill="#d97706"
        />
      </g>
      <circle cx="16" cy="17.3" r="10.3" fill="#ffffff" stroke="#ef4444" strokeWidth="3" />
      <path d="M16 12v5.3l3.4 2.2" fill="none" stroke="#1f2937" strokeWidth="2.5" />
    </>
  ),
  changed: (
    <>
      <path d="M27 13A11.5 11.5 0 0 0 6.5 9.5" fill="none" stroke="#3b82f6" strokeWidth="3.4" />
      <path d="M5 19a11.5 11.5 0 0 0 20.5 3.5" fill="none" stroke="#3b82f6" strokeWidth="3.4" />
      <path d="M3 4.5v9h9z" fill="#3b82f6" />
      <path d="M29 27.5v-9h-9z" fill="#3b82f6" />
    </>
  ),
  repeat: (
    <>
      <path d="M5 15v-2a5 5 0 0 1 5-5h13" fill="none" stroke="#3b82f6" strokeWidth="3.4" />
      <path d="M27 17v2a5 5 0 0 1-5 5H9" fill="none" stroke="#3b82f6" strokeWidth="3.4" />
      <path d="M21 2.5 29 8l-8 5.5z" fill="#3b82f6" />
      <path d="M11 18.5 3 24l8 5.5z" fill="#3b82f6" />
    </>
  ),
  sensitive: (
    <>
      <path
        d="M16 2.5c3 2.5 7 4 11 4v8.5c0 7.5-4.5 12-11 14.5C9.5 27 5 22.5 5 15V6.5c4 0 8-1.5 11-4z"
        fill="#3b82f6"
      />
      <path d="M16 9.5v8M16 22.3v.1" fill="none" stroke="#ffffff" strokeWidth="3.2" />
    </>
  ),
  suspended: (
    <>
      <path
        d="M16 2.5c3 2.5 7 4 11 4v8.5c0 7.5-4.5 12-11 14.5C9.5 27 5 22.5 5 15V6.5c4 0 8-1.5 11-4z"
        fill="#94a3b8"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="m11.3 11.2 9.4 9.4" fill="none" stroke="#ffffff" strokeWidth="3.2" />
    </>
  ),
  mail: (
    <>
      <rect
        x="2.5"
        y="6"
        width="27"
        height="20.5"
        rx="3.5"
        fill="#bfdbfe"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path
        strokeOpacity=".28"
        d="M3.5 7 14.5 17a2.3 2.3 0 0 0 3 0L28.5 7"
        fill="none"
        stroke="#475569"
        strokeWidth="0.6"
      />
      <circle cx="16" cy="17.8" r="3.5" fill="#ef4444" />
    </>
  ),
  mailExpired: (
    <>
      <rect
        x="2.5"
        y="6"
        width="27"
        height="20.5"
        rx="3.5"
        fill="#bfdbfe"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path
        strokeOpacity=".28"
        d="M3.5 7 14.5 17a2.3 2.3 0 0 0 3 0L28.5 7"
        fill="none"
        stroke="#475569"
        strokeWidth="0.6"
      />
      <circle cx="24" cy="24" r="7" fill="#dc2626" />
      <path
        d="m21.6 21.6 4.8 4.8M26.4 21.6l-4.8 4.8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.4"
      />
    </>
  ),
  card: (
    <>
      <rect x="2" y="6" width="28" height="20" rx="3.5" fill="#3b82f6" />
      <path d="M2 10.5h28v4.5H2z" fill="#1f2937" />
    </>
  ),
  paused: (
    <>
      <circle cx="16" cy="16" r="13.5" fill="#f97316" />
      <path d="M12.5 11.5v9M19.5 11.5v9" fill="none" stroke="#ffffff" strokeWidth="3.6" />
    </>
  ),
  personSuspended: (
    <>
      <circle cx="14" cy="9.5" r="6.5" fill="#3b82f6" />
      <path
        d="M2.5 27.5c0-6 4.5-9.5 11.5-9.5s11.5 3.5 11.5 9.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"
        fill="#3b82f6"
      />
      <path d="M20.7 21v-2a3.3 3.3 0 0 1 6.6 0v2" fill="none" stroke="#64748b" strokeWidth="2.2" />
      <rect
        x="18"
        y="20.5"
        width="12"
        height="9.5"
        rx="2.3"
        fill="#fbbf24"
        stroke="#b45309"
        strokeOpacity=".35"
        strokeWidth=".6"
      />
      <path d="M24 24.3v1.9" fill="none" stroke="#1f2937" strokeWidth="2.2" />
    </>
  ),
  offboarded: (
    <>
      <circle cx="14" cy="9.5" r="6.5" fill="#94a3b8" />
      <path
        d="M2.5 27.5c0-6 4.5-9.5 11.5-9.5s11.5 3.5 11.5 9.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"
        fill="#94a3b8"
      />
      <circle cx="24" cy="24" r="7" fill="#dc2626" />
      <path d="M20.7 24h6.6" fill="none" stroke="#ffffff" strokeWidth="2.4" />
    </>
  ),
  added: (
    <>
      <circle cx="14" cy="9.5" r="6.5" fill="#3b82f6" />
      <path
        d="M2.5 27.5c0-6 4.5-9.5 11.5-9.5s11.5 3.5 11.5 9.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"
        fill="#3b82f6"
      />
      <circle cx="24" cy="24" r="7" fill="#16a34a" />
      <path d="M20.7 24h6.6M24 20.7v6.6" fill="none" stroke="#ffffff" strokeWidth="2.4" />
    </>
  ),
  planned: (
    <>
      <rect
        x="3"
        y="5"
        width="26"
        height="24"
        rx="4"
        fill="#ffffff"
        stroke="#475569"
        strokeOpacity=".28"
        strokeWidth=".6"
      />
      <path d="M3 12.5V9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3.5z" fill="#ef4444" />
      <path d="M9.5 2.8v4.4M22.5 2.8v4.4" fill="none" stroke="#64748b" strokeWidth="2.6" />
      <circle cx="23.5" cy="23.5" r="6.5" fill="#ffffff" stroke="#3b82f6" strokeWidth="2.2" />
      <path d="M23.5 20.5v3.2l2 1.3" fill="none" stroke="#1f2937" strokeWidth="1.9" />
    </>
  ),
  awayCard: (
    <>
      <g transform="rotate(45 16 16)">
        <path
          d="M14 10.5 2.3 18.8v2.2L14 18.6zM18 10.5l11.7 8.3v2.2L18 18.6zM14.5 23.5l-4.7 3.8v1.7L16 27.7l6.2 1.3v-1.7l-4.7-3.8z"
          fill="#60a5fa"
          stroke="#60a5fa"
          strokeWidth="1.6"
        />
        <path
          d="M16 1c2.1 0 3.4 2.9 3.4 5.6v15.2c0 3-1.6 6.7-3.4 8.2-1.8-1.5-3.4-5.2-3.4-8.2V6.6C12.6 3.9 13.9 1 16 1z"
          fill="#2563eb"
        />
      </g>
    </>
  ),
  archived: (
    <>
      <path d="M4.5 11h23v14.5a3 3 0 0 1-3 3h-17a3 3 0 0 1-3-3z" fill="#d97706" />
      <rect x="2.5" y="4.5" width="27" height="7.5" rx="2" fill="#fbbf24" />
      <rect x="11.5" y="15.5" width="9" height="3.6" rx="1.8" fill="#ffffff" />
    </>
  ),
} as const;

export type NaturalIconName = keyof typeof DRAWINGS;

export function NaturalIcon({
  name,
  size,
  className,
}: {
  name: NaturalIconName;
  size: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-natural-icon={name}
      className={cn("dg-natural-icon shrink-0 overflow-visible", className)}
    >
      {DRAWINGS[name]}
    </svg>
  );
}
