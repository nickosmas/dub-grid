"use client";

import type { ReactNode } from "react";
import Modal from "@/components/Modal";
import type { AvatarPerson } from "@/components/ui/person-avatar";

/** Everything recorded about one row of a table. */
export function RecordDialog({
  title,
  subtitle,
  person,
  facts,
  footer,
  onClose,
}: {
  title: string;
  subtitle?: string;
  person?: AvatarPerson & { name: string };
  facts: [label: string, value: ReactNode][];
  footer?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal title={title} subtitle={subtitle} person={person} footer={footer} onClose={onClose}>
      <dl className="m-0 [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]">
        {facts.map(([label, value]) => (
          <div key={label} className="grid gap-x-4 gap-y-0.5 py-2.5 text-[14px] sm:grid-cols-3">
            <dt className="text-[var(--dg-color-text-muted)]">{label}</dt>
            <dd className="dg-tabular-nums m-0 min-w-0 break-words text-[var(--dg-color-text-primary)] sm:col-span-2">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
