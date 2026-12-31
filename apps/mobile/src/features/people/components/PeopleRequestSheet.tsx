import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import {
  describeDeletionConsequence,
  describePastPeopleRequest,
  describePeopleRequestChanges,
  describePeopleRequestConfirmation,
  describePeopleRequestSentence,
  describePeopleRequestSteps,
  formatPeopleRequestMoment,
  peopleRequestFirstName,
  peopleRequestNote,
  PEOPLE_REQUEST_OUTCOMES,
  possessive,
  requestedFullName,
  type PeopleRequestAnswer,
  type PeopleRequestReferences,
} from "@dubgrid/domain";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { Chip } from "../../../shared/components/Chip";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { SheetCloseButton } from "../../../shared/components/SheetBar";
import { Text } from "../../../shared/components/Text";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import { useMobileColors, useSheetColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSheetCard,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { ProfileTextInput } from "../../profile/components/ProfilePrimitives";
import { RequestNote } from "../../shift-requests/components/ManagerNote";
import { RequestStepList } from "../../shift-requests/components/RequestStepList";
import type { RequesterFace } from "../lib/requesterFace";

const FACE_SIZE = 48;
const NOTE_MAX_LENGTH = 1000;

type ContentProps = {
  request: MobileProfileChangeRequest;
  face: RequesterFace;
  viewerUserId: string | null;
  timeZone: string | null;
  references: PeopleRequestReferences;
};

const isOwnRequest = (request: MobileProfileChangeRequest, viewerUserId: string | null) =>
  viewerUserId !== null && request.requesterUserId === viewerUserId;

/** Who asked and what for, or how it ended, beside their face. */
export function PeopleRequestHeading({ request, face, viewerUserId }: ContentProps) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const isOwn = isOwnRequest(request, viewerUserId);
  const who = isOwn ? "You" : request.requesterName;
  const answered = request.status !== "pending";
  const sentence = describePeopleRequestSentence(request);
  const asks = isOwn ? sentence.replace(/\btheir\b/g, "your") : sentence;
  const name = answered ? null : requestedFullName(request);
  // The new name stands out where the sentence says it.
  const [before, after] = name ? asks.split(name, 2) : [asks, ""];
  return (
    <View style={styles.heading}>
      <PersonAvatar {...face} name={request.requesterName} size={FACE_SIZE} />
      {answered ? (
        <View style={styles.headingCopy}>
          <Text accessibilityRole="header" style={styles.who}>
            {who}
          </Text>
          <Text style={styles.outcome}>{describePastPeopleRequest(request)}</Text>
        </View>
      ) : (
        <Text accessibilityRole="header" style={[styles.asks, styles.headingCopy]}>
          <Text style={styles.strong}>{who}</Text> {before}
          {name ? <Text style={styles.strong}>{name}</Text> : null}
          {after}
        </Text>
      )}
      {answered ? (
        <Chip
          label={PEOPLE_REQUEST_OUTCOMES[request.status]}
          tone={request.status === "approved" ? "success" : "neutral"}
        />
      ) : null}
      <SheetCloseButton />
    </View>
  );
}

/** What there is to read before answering, or what became of an answered one. */
export function PeopleRequestBody({ request, viewerUserId, timeZone, references }: ContentProps) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const isOwn = isOwnRequest(request, viewerUserId);
  const note = peopleRequestNote(request);
  const theirNote = note ? (
    <RequestNote
      heading={isOwn ? "Your note" : `${possessive(peopleRequestFirstName(request))} note`}
      text={note}
    />
  ) : null;

  if (request.status !== "pending") {
    const answer = request.resolverNote.trim();
    const answeredByViewer = viewerUserId !== null && request.resolverUserId === viewerUserId;
    return (
      <View style={styles.body}>
        <RequestStepList steps={describePeopleRequestSteps(request, viewerUserId, timeZone)} />
        {theirNote}
        {answer ? (
          <RequestNote
            heading={
              answeredByViewer
                ? "Your note"
                : request.resolverName
                  ? `Note from ${request.resolverName}`
                  : "Note with the answer"
            }
            text={answer}
          />
        ) : null}
      </View>
    );
  }

  const consequence =
    request.type === "account_deletion" && !isOwn ? describeDeletionConsequence(request) : null;
  return (
    <View style={styles.body}>
      {consequence ? (
        <View style={styles.consequence}>
          <Text style={styles.strongBody}>{consequence.title}</Text>
          <Text style={styles.consequenceText}>{consequence.message}</Text>
        </View>
      ) : null}
      {describePeopleRequestChanges(request, references).map((change) => (
        <RequestNote key={change.label} heading={change.label} text={change.value} />
      ))}
      {theirNote}
      {isOwn ? (
        <Text style={styles.consequenceText}>Someone else has to answer your request.</Text>
      ) : null}
      <Text style={styles.asked}>
        {`Asked ${formatPeopleRequestMoment(request.createdAt, timeZone)}`}
      </Text>
    </View>
  );
}

/** A waiting request's answers; your own can only be taken back. */
export function PeopleRequestActions({
  request,
  viewerUserId,
  busy,
  onAnswer,
  onCancelOwn,
}: {
  request: MobileProfileChangeRequest;
  viewerUserId: string | null;
  busy: boolean;
  onAnswer: (answer: PeopleRequestAnswer) => void;
  onCancelOwn: () => void;
}) {
  if (isOwnRequest(request, viewerUserId)) {
    return <Button label="Cancel request" loading={busy} tone="neutral" onPress={onCancelOwn} />;
  }
  return (
    <ActionButtons>
      <Button disabled={busy} label="Decline" tone="neutral" onPress={() => onAnswer("reject")} />
      <Button
        disabled={busy}
        label="Approve"
        tone={request.type === "account_deletion" ? "danger" : "primary"}
        onPress={() => onAnswer("approve")}
      />
    </ActionButtons>
  );
}

/**
 * One account request over the page it came from. Its answer is the same
 * sheet's next step, which says what it does and takes a note.
 */
export function PeopleRequestSheet({
  startsAt = null,
  busy,
  error,
  hidden = false,
  visible,
  onAnswer,
  onCancelOwn,
  onDismiss,
  ...content
}: ContentProps & {
  /** Opens on this answer, where the page behind already shows the request. */
  startsAt?: PeopleRequestAnswer | null;
  busy: boolean;
  error: string | null;
  /** Steps aside, keeping the note, while the identity check is up. */
  hidden?: boolean;
  visible: boolean;
  onAnswer: (answer: PeopleRequestAnswer, note: string) => void;
  onCancelOwn: () => void;
  onDismiss: () => void;
}) {
  const { request, viewerUserId } = content;
  const mobileColors = useSheetColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [answer, setAnswer] = useState<PeopleRequestAnswer | null>(startsAt);
  const [note, setNote] = useState("");
  const guard = useUnsavedChangesGuard({
    isDirty: note.trim().length > 0,
    disabled: busy,
    onClose: onDismiss,
  });
  const copy = answer ? describePeopleRequestConfirmation(request, answer) : null;
  // An approved deletion leaves no one to read a note.
  const takesNote = copy !== null && !copy.destructive;
  const noteLabel = `Note to ${peopleRequestFirstName(request)} (optional)`;

  return (
    <BottomSheetModal
      accessibilityLabel="Close request"
      dismissDisabled={busy}
      footer={
        answer && copy ? (
          <>
            {error ? <InlineError message={error} /> : null}
            <SheetActions
              primaryAction={
                <Button
                  label={copy.confirmLabel}
                  loading={busy}
                  tone={copy.destructive ? "danger" : "primary"}
                  onPress={() => onAnswer(answer, takesNote ? note.trim() : "")}
                />
              }
            />
          </>
        ) : request.status === "pending" ? (
          <>
            {error ? <InlineError message={error} /> : null}
            <PeopleRequestActions
              busy={busy}
              request={request}
              viewerUserId={viewerUserId}
              onAnswer={setAnswer}
              onCancelOwn={onCancelOwn}
            />
          </>
        ) : undefined
      }
      hasUnsavedChanges={guard.isDirty}
      header={
        copy ? (
          <SheetHeader title={copy.title} onBack={startsAt ? undefined : () => setAnswer(null)} />
        ) : (
          <View style={styles.sheetHeading}>
            <PeopleRequestHeading {...content} />
          </View>
        )
      }
      overlay={<ConfirmationModal presentation="inline" {...guard.confirmationProps} />}
      visible={visible && !hidden}
      onDismiss={guard.requestClose}
    >
      {copy ? (
        <View style={styles.body}>
          <Text style={styles.asks}>{copy.message}</Text>
          {takesNote ? (
            <ProfileTextInput
              label={noteLabel}
              maxLength={NOTE_MAX_LENGTH}
              multiline
              placeholder={noteLabel}
              value={note}
              onChangeText={setNote}
            />
          ) : null}
        </View>
      ) : (
        <PeopleRequestBody {...content} />
      )}
    </BottomSheetModal>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    sheetHeading: {
      paddingHorizontal: mobileSpace.xl,
      paddingBottom: mobileSpace.lg,
    },
    heading: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    headingCopy: {
      flex: 1,
      minWidth: 0,
    },
    who: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    outcome: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    asks: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textPrimary,
    },
    strong: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    body: {
      gap: mobileSpace.md,
    },
    consequence: {
      ...mobileSheetCard(mobileColors),
      gap: mobileSpace.xs,
      padding: mobileSpace.lg,
      borderRadius: mobileRadii.control,
      borderCurve: "continuous",
    },
    strongBody: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.textPrimary,
    },
    consequenceText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    asked: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
  });
