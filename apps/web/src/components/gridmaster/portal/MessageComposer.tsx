"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import Modal from "@/components/Modal";
import { Banner } from "@/components/ui/Banner";
import CalendarDatePicker from "@/components/ui/calendar-date-picker";
import { CheckboxChoices } from "@/components/ui/checkbox-choices";
import { SpanTabs } from "@/components/ui/span-tabs";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import {
  MESSAGE_AUDIENCES,
  MESSAGE_LIMIT,
  type MessageAudience,
  type MessageInput,
} from "@/features/gridmaster/messages";
import { todayIso } from "./labels";
import { FindBox } from "./PortalFind";
import { useOrganizationNames } from "./usePortalData";

const BODY_ID = "customer-message";
const AUDIENCES = Object.entries(MESSAGE_AUDIENCES).map(([value, label]) => ({
  value: value as MessageAudience,
  label,
}));

/** The end of a day where the sender is, so "until Friday" includes Friday. */
export function endOfDay(day: string): string {
  return new Date(`${day}T23:59:59`).toISOString();
}

/** Writes a message, chooses who gets it, and shows it as they will see it. */
export function MessageComposer({
  sending,
  hidden,
  onSend,
  onClose,
}: {
  sending: boolean;
  /** While the sender proves it's them, keeping what they wrote. */
  hidden: boolean;
  onSend: (message: MessageInput) => void;
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<MessageAudience>("everyone");
  const [every, setEvery] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [term, setTerm] = useState("");
  const [until, setUntil] = useState("");
  const { data: organizations = [] } = useOrganizationNames();
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: body !== "" || chosen.length > 0 || until !== "",
    onDiscard: onClose,
  });
  const close = () => {
    if (!sending && requestClose()) onClose();
  };
  const ready = body.trim() !== "" && until !== "" && (every || chosen.length > 0);
  const found = organizations.filter(({ name }) =>
    name.toLowerCase().includes(term.trim().toLowerCase()),
  );
  // Ticks on organizations the search hides stay ticked.
  const choose = (shown: string[]) =>
    setChosen([...chosen.filter((id) => !found.some((item) => item.id === id)), ...shown]);

  if (hidden) return null;
  return (
    <>
      <Modal
        title="New message"
        onClose={onClose}
        onRequestClose={() => !sending && requestClose()}
        footer={
          <div className="flex justify-end gap-2">
            <Button className="dg-btn dg-btn-secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              className="dg-btn dg-btn-primary"
              disabled={!ready || sending}
              onClick={() =>
                onSend({
                  body: body.trim(),
                  audience,
                  orgIds: every ? null : chosen,
                  endsAt: endOfDay(until),
                })
              }
            >
              <ButtonLoading loading={sending}>Send message</ButtonLoading>
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={BODY_ID} className="dg-label">
              Message
            </label>
            <textarea
              id={BODY_ID}
              className="dg-input dg-input-multiline mt-0! resize-y"
              rows={3}
              maxLength={MESSAGE_LIMIT}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="dg-label">Send to</span>
            <SpanTabs
              aria-label="Send to"
              value={every ? "all" : "chosen"}
              items={[
                { value: "all", label: "All organizations" },
                { value: "chosen", label: "Chosen organizations" },
              ]}
              onChange={(next) => setEvery(next === "all")}
            />
          </div>
          {every ? null : (
            <div className="flex flex-col gap-2">
              <FindBox value={term} onChange={setTerm} label="Organization" />
              <div className="max-h-[220px] overflow-y-auto rounded-[var(--dg-radius-md)] border border-[var(--dg-color-border)] p-3">
                {found.length ? (
                  <CheckboxChoices
                    aria-label="Organizations"
                    items={found.map(({ id, name }) => ({ value: id, label: name }))}
                    value={chosen.filter((id) => found.some((item) => item.id === id))}
                    onChange={choose}
                  />
                ) : (
                  <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
                    No organization has that name.
                  </p>
                )}
              </div>
              <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
                {chosen.length} chosen
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <span className="dg-label">Who sees it</span>
            <SpanTabs
              aria-label="Who sees it"
              value={audience}
              items={AUDIENCES}
              onChange={setAudience}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="dg-label">Show it through</span>
            <CalendarDatePicker
              label="Show it through"
              value={until}
              minDate={todayIso()}
              onChange={setUntil}
            />
          </div>
          {body.trim() ? (
            <section aria-label="What they will see" className="flex flex-col gap-1.5">
              <span className="dg-label">What they will see</span>
              <Banner tone="info">{body.trim()}</Banner>
            </section>
          ) : null}
        </div>
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}
