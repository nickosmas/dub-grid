import { useEffect, useMemo, useState } from "react";
import { ConfirmSummaryBox } from "../../../shared/components/ConfirmSummaryBox";
import {
  AWAY_ABSENCE_NEEDS_DATE_MESSAGE,
  describeStatusAction,
  formatReturnDate,
  PLANNED_START_MAX_DAYS,
  plannedLastDay,
  plannedReturn,
  formatFirstDay,
  canOffboardAtTier,
  statusChoices,
  UNNAMED_ABSENCE,
  type StatusAction,
  type StatusActionCopy,
  DEFAULT_ORGANIZATION_LABELS,
  ADMINISTRATIVE_TEAM_LABELS,
  canOfferMoveToNewEmail,
  MOVE_BACK_LABEL,
  describeMoveBack,
} from "@dubgrid/domain";
import {
  Linking,
  Pressable,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Text } from "../../../shared/components/Text";
import { AppText } from "../../../shared/components/AppText";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MobileBootstrapResponse,
  MobileBootstrapRole,
  MobileFocusArea,
  MobileNamedItem,
  MobilePerson,
  MobilePersonUpdateBody,
} from "@dubgrid/contracts";
import {
  getOptionalStaffEmailError,
  getStaffNameError,
  getStaffNotesError,
  getOptionalUsPhoneError,
  normalizeOptionalStaffEmail,
  normalizeRequiredStaffEmail,
  normalizeOptionalUsPhone,
  normalizeStaffName,
  normalizeStaffNotes,
} from "@dubgrid/contracts";
import { getMobileEditorDismissLabel } from "@dubgrid/design-tokens";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import {
  BottomSheetModal,
  SheetHeader,
  SheetActions,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { InlineError } from "../../../shared/components/InlineError";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import {
  FocusAreaShiftsCancelledError,
  useFocusAreaShiftsQuestion,
} from "../../../shared/hooks/useFocusAreaShiftsQuestion";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { SelectionRow, SelectionSection } from "../../../shared/components/FilterSheet";
import { Screen } from "../../../shared/components/Screen";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { PUSHED_BY_FOLD_PARAM, shouldReturnToSplit } from "../../../shared/layout/fold-rule";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import { HeaderBarAction } from "../../../shared/navigation/HeaderBarAction";
import { HeaderTextBarAction } from "../../../shared/navigation/HeaderTextAction";
import { DISCARD_CONFIRM, EditBarActions } from "../../../shared/navigation/EditBarActions";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import {
  changeMobilePersonOrgRole,
  updateMobilePersonPermissions,
  checkMobilePersonContact,
  createMobilePersonInvitation,
  getMobilePerson,
  getMobilePersonMoveBack,
  moveMobilePersonBackToOldEmail,
  moveMobilePersonToNewEmail,
  parseMobileAccountLinkChallenge,
  parseMobileContactConflict,
  parseMobileStaffFieldErrors,
  resendMobilePersonInvitation,
  revokeMobilePersonInvitation,
  updateMobilePerson,
  updateMobilePersonStatus,
  type MobileAccountLinkChallenge,
  type MobileStaffField,
} from "../../../shared/lib/api";
import { getAvatarTone, resolveAvatarSeed } from "../../../shared/lib/avatar-tone";
import { addDaysToIsoDate, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { ReturnDateField } from "../components/ReturnDatePicker";
import { getDepartmentNames, getScheduledDepartmentNames } from "../../../shared/lib/departments";
import {
  getClientFriendlyErrorMessage,
  pushClientFriendlyErrorToast,
} from "../../../shared/lib/errors";
import { singularLabelNoun } from "../../../shared/lib/labels";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { useNavigationDiscardGuard } from "../../../shared/hooks/useNavigationDiscardGuard";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import {
  useIsDarkMode,
  useMobileColors,
  useSheetColors,
} from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileSheetNote,
  mobileRadii,
  mobileText,
  mobileTextWeighted,
  mobileTypography,
  type MobileColors,
  mobileSpace,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  getProfileInitials,
  ProfileChoiceGroup,
  ProfileHero,
  ProfileInfoRow,
  ProfileList,
  ProfileListAction,
  ProfileNavRow,
  ProfileActionGroup,
  ProfilePanel,
  ProfileQuickAction,
  ProfileQuickActions,
  ProfileSection,
  ProfileLockedField,
  ProfileTextInput,
} from "../../profile/components/ProfilePrimitives";
import { isRoleCertificationBlocked } from "../../profile/lib/role-certification";
import { ProfileSkeleton } from "../../profile/components/ProfileSkeleton";
import { EMAIL_CONFLICT_MESSAGES, PHONE_CONFLICT_MESSAGE } from "../lib/contactConflicts";
import { ORG_ROLE_LABELS } from "../lib/orgRoleBadges";
import { SectionNotice } from "../components/SectionNotice";
import {
  STATUS_KIND_ICONS,
  STATUS_KIND_TONES,
  describePlannedLine,
  StaffStatusCard,
  StatusIconCircle,
  StatusMarkIcon,
  type StatusSheetOpening,
} from "../components/StatusMark";
import { ManagementAccessSheet } from "../components/ManagementAccessSheet";
import { PersonInviteSheet } from "../components/PersonInviteSheet";
import { MoveEmailSheet } from "../components/MoveEmailSheet";
import { WaitingRequestRows } from "../components/WaitingRequestRows";
import { usePeopleRequests } from "../hooks/usePeopleRequests";
import { usePeopleRequestSheet } from "../hooks/usePeopleRequestSheet";
import { requesterFace } from "../lib/requesterFace";
import { useMobileStepUpAction } from "../../profile/hooks/useMobileStepUpAction";
import { PermissionsSheet } from "../components/PermissionsSheet";
import {
  makePersonDraft as makeDraft,
  personDraftHasChanges,
  personEmailChanged,
  type PersonEditDraft as EditDraft,
} from "../lib/personDraft";
import { buildInitialPermissions, countPermissionLevels } from "@dubgrid/authz";
import type { AdminPermissions } from "@dubgrid/domain";
import { statusForViewer } from "../lib/statusForViewer";
import {
  getPersonOrgRole,
  getPersonOrgRoleSubject,
  OrgRoleSheet,
  type OrgRole,
} from "../components/OrgRoleSheet";

/** The one Change status sheet (51d), or nothing open. */
type ConfirmAction = "status" | null;

/** What to say when the phone has nothing to open a contact link with. */
const CONTACT_FAILURES = {
  call: {
    title: "Couldn't start a call",
    message: "This device can't make calls from the app.",
  },
  message: {
    title: "Couldn't open messages",
    message: "Set up a texting app on this device to send messages.",
  },
  email: {
    title: "Couldn't open email",
    message: "Set up an email app on this device to send email.",
  },
} as const;
type StatusMutationAction =
  | "deactivate"
  | "activate"
  | "remove"
  | "setReturnDate"
  | "reinstate"
  | "suspend"
  | "setSuspendedUntil"
  | "setPlannedChange"
  | "cancelPlannedChange";

/** The request each choice in the Change status sheet sends. */
const STATUS_REQUEST: Record<StatusAction, StatusMutationAction> = {
  markAway: "deactivate",
  archive: "remove",
  markActive: "activate",
  restore: "activate",
  reinstate: "reinstate",
  suspend: "suspend",
  setReturnDate: "setReturnDate",
  setSuspendedUntil: "setSuspendedUntil",
  setPlannedChange: "setPlannedChange",
  cancelPlannedChange: "cancelPlannedChange",
};
type InvitationConfirmAction = "create" | "resend" | "revoke" | null;

const SUSPENSION_END_HINT = "Leave it empty to reinstate them yourself.";

const LAST_DAY_HINT = "Leave it empty to offboard them now.";

/** Draft fields the server can reject on its own, so a rejection can be retired. */
const SERVER_CHECKED_FIELDS = ["firstName", "lastName", "email", "phone"] as const;
const LINKED_EMAIL_REQUIRED_MESSAGE = "An account needs an email to sign in with.";

type ContactField = "email" | "phone";

function getFullName(person: MobilePerson): string {
  return `${person.firstName} ${person.lastName}`.trim() || person.email || "Unnamed person";
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** An invitation's day, as "Oct 30". */
function formatInviteDay(value: string): string {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Field-level validation for the edit form.
 *
 * Module scope, same reasoning as `personDraftHasChanges`: the footer
 * Save button's `disabled` state and the panel's inline per-field errors both
 * need this, and computing it twice by hand risks the two disagreeing about
 * whether the draft is actually valid.
 *
 * The format rule wins over the duplicate verdict where both apply: a
 * malformed address was never checked for uniqueness, and saying it is taken
 * would be describing something that wasn't asked.
 */
// The staff email is the login email, so a linked account cannot be left without one.
function getStaffEmailError(value: string, hasAccount: boolean) {
  return hasAccount && !value.trim()
    ? LINKED_EMAIL_REQUIRED_MESSAGE
    : getOptionalStaffEmailError(value);
}

function getPersonEditFieldErrors(
  draft: EditDraft,
  serverFieldErrors: Partial<Record<MobileStaffField, string>>,
  hasManagementAccess: boolean,
  focusAreaLabel: string,
  hasAccount = false,
) {
  return {
    firstName: getStaffNameError(draft.firstName, "First name") ?? serverFieldErrors.firstName,
    lastName: getStaffNameError(draft.lastName, "Last name") ?? serverFieldErrors.lastName,
    phone: getOptionalUsPhoneError(draft.phone) ?? serverFieldErrors.phone,
    email: getStaffEmailError(draft.email, hasAccount) ?? serverFieldErrors.email,
    contactNotes: getStaffNotesError(draft.contactNotes),
    focusAreaIds:
      draft.focusAreaIds.length === 0 && !hasManagementAccess
        ? `Select at least one ${singularLabelNoun(focusAreaLabel)}`
        : null,
  };
}

/**
 * A person's page. On its own route it reads the id from the URL and titles
 * the native bar with the name; `embedded` in a split view's detail pane
 * (iPhone Duo open) it takes the id from the list and leaves the bar, which
 * belongs to the list's page, alone.
 */
export default function PersonDetailScreen({
  personId: personIdProp,
  embedded = false,
  onUnsavedChange,
  onEditingChange,
}: {
  personId?: string;
  embedded?: boolean;
  /**
   * Embedded, the list beside it swaps people without navigating, so the
   * route's discard guard never runs; this tells the list to ask instead.
   */
  onUnsavedChange?: (unsaved: boolean) => void;
  /**
   * Embedded, the editor's X and checkmark take the list's bar, so the list
   * puts its own buttons away while this is editing.
   */
  onEditingChange?: (editing: boolean) => void;
} = {}) {
  const mobileColors = useMobileColors();
  const sheetColors = useSheetColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const params = useLocalSearchParams<{ id?: string; [PUSHED_BY_FOLD_PARAM]?: string }>();
  const personId = personIdProp ?? (Array.isArray(params.id) ? params.id[0] : params.id);
  // Pushed when an open iPhone Duo was folded closed: opening it again goes
  // back to People, which still has this person picked beside the list.
  const split = useSplitLayout();
  const pushedByFold = !embedded && params[PUSHED_BY_FOLD_PARAM] === "1";
  useEffect(() => {
    if (shouldReturnToSplit({ isSplit: split !== null, pushedByFold }) && router.canGoBack()) {
      router.back();
    }
  }, [split, pushedByFold]);
  const accessToken = useAccessToken();
  const bootstrapQuery = useBootstrap(accessToken);
  const canManageEmployees = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  // Employee numbers are an employee-details fact, not a directory one: web
  // keeps its ID column and staff detail page behind the same permission.
  // Managing employees implies viewing their details (authz applies that
  // implication server-side); restated here so a bootstrap that carries only
  // the manage flag still reads as a staff manager.
  const canViewEmployeeDetails = Boolean(
    bootstrapQuery.data?.permissions.canViewEmployeeDetails ||
    bootstrapQuery.data?.permissions.canManageEmployees,
  );
  // A person's own employee record belongs to the Profile tab. Resolve that
  // from bootstrap before enabling this query so a pasted /person/[id] URL
  // cannot briefly fetch and render the duplicate teammate-profile surface.
  const currentEmployeeId = bootstrapQuery.data?.linkedEmployee?.id ?? null;
  const isSelfRoute = Boolean(personId && currentEmployeeId && personId === currentEmployeeId);
  const { pushToast } = useToast();
  // A phone with no dialer, texting or mail app rejects the link; say so rather than
  // leave a button that does nothing.
  const openContact = (url: string, kind: keyof typeof CONTACT_FAILURES) => {
    Linking.openURL(url).catch(() => {
      pushToast({ tone: "error", ...CONTACT_FAILURES[kind] });
    });
  };
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [editFocusField, setEditFocusField] = useState<ContactField | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  /** The person the draft was last built from, so the sync below runs once. */
  const [draftSource, setDraftSource] = useState<MobilePerson | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [invitationConfirmAction, setInvitationConfirmAction] =
    useState<InvitationConfirmAction>(null);
  const [showSaveConfirmation, setShowSaveConfirmation] = useState(false);
  const focusAreaQuestion = useFocusAreaShiftsQuestion();
  const [invitationError, setInvitationError] = useState<string | null>(null);
  const handoffInvitation = useModalHandoff();
  // Shared by the active editor or status task; only the visible surface renders it.
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [managementAccessError, setManagementAccessError] = useState<string | null>(null);
  const [inactiveNote, setInactiveNote] = useState("");
  const [statusChoice, setStatusChoice] = useState<StatusAction | null>(null);
  const [statusOpening, setStatusOpening] = useState<StatusSheetOpening>({});
  // The choice the sheet opened with (Reinstate, Restore): picked for them, not an edit.
  const [openedChoice, setOpenedChoice] = useState<StatusAction | null>(null);
  // Edit time away or Set end date, picked from the list rather than a status.
  const [detailsPicked, setDetailsPicked] = useState(false);
  const [returnDate, setReturnDate] = useState<string | null>(null);
  /** The first day away; null means today, and a later day plans it (51g1). */
  const [startDate, setStartDate] = useState<string | null>(null);
  // A last day (51g2): with Offboard it plans the offboarding for the day after.
  const [lastDay, setLastDay] = useState<string | null>(null);
  // A suspension's end (51g3): the first day they have access again.
  const [suspensionEnd, setSuspensionEnd] = useState<string | null>(null);
  const [confirmingPlanCancel, setConfirmingPlanCancel] = useState(false);
  // The absence a return date's away days hold (51f); it goes when the date does.
  const [awayAbsenceTypeId, setAwayAbsenceTypeId] = useState<number | null>(null);
  const [accountLinkChallenge, setAccountLinkChallenge] =
    useState<MobileAccountLinkChallenge | null>(null);
  const [showOrgRole, setShowOrgRole] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [showManagementAccess, setShowManagementAccess] = useState(false);
  const [showInviteSheet, setShowInviteSheet] = useState(false);
  const [orgRoleError, setOrgRoleError] = useState<string | null>(null);
  /**
   * Field errors the server found, kept apart from the ones this screen can work
   * out itself. A duplicate email or phone is only knowable server-side, and
   * without somewhere to put the answer it landed in a toast while the offending
   * input stayed unmarked and Save stayed live to fail the same way again.
   */
  const [serverFieldErrors, setServerFieldErrors] = useState<
    Partial<Record<MobileStaffField, string>>
  >({});
  const [isCompactTitleVisible, setIsCompactTitleVisible] = useState(false);
  const [showMoveEmail, setShowMoveEmail] = useState(false);
  const [moveEmailError, setMoveEmailError] = useState<{
    message: string;
    field?: "email";
  } | null>(null);
  const [confirmingMoveBack, setConfirmingMoveBack] = useState(false);
  const [moveBackError, setMoveBackError] = useState<string | null>(null);
  const stepUp = useMobileStepUpAction();

  const personQuery = useQuery({
    queryKey: mobileQueryKeys.person(accessToken, personId),
    queryFn: ({ signal }) => getMobilePerson(accessToken!, personId!, signal),
    enabled: Boolean(accessToken && personId && bootstrapQuery.data && !isSelfRoute),
  });
  const {
    waiting: waitingRequests,
    waitingQuery,
    viewerUserId,
    timeZone: requestTimeZone,
    references: requestReferences,
  } = usePeopleRequests({ past: false });
  const refetchRequests = () => (canManageEmployees ? [waitingQuery.refetch()] : []);
  const manualRefresh = useManualRefresh(() =>
    Promise.all([personQuery.refetch(), bootstrapQuery.refetch(), ...refetchRequests()]),
  );
  // Super-admin/gridmaster only, the same bar web holds management access
  // behind — it is not one of the admin permissions.
  const canManageManagementAccess = Boolean(
    bootstrapQuery.data?.permissions.canManageManagementAccess,
  );
  const currentUserId = bootstrapQuery.data?.user?.id ?? null;
  const rawPerson = personQuery.data?.person ?? null;
  const person =
    rawPerson && (canManageEmployees || rawPerson.status === "active") ? rawPerson : null;
  const moveBackQuery = useQuery({
    queryKey: mobileQueryKeys.personMoveBack(accessToken, personId),
    queryFn: ({ signal }) => getMobilePersonMoveBack(accessToken!, personId!, signal),
    enabled: Boolean(
      accessToken && canManageEmployees && person && !person.userId && person.status !== "removed",
    ),
  });
  const isSelf =
    isSelfRoute || Boolean(currentUserId && person?.userId && person.userId === currentUserId);
  // Your own waits on someone else, so it isn't here to answer.
  const theirRequests =
    person && !isSelf
      ? waitingRequests.filter((request) => request.requesterEmployeeId === person.id)
      : [];
  const requestSheet = usePeopleRequestSheet({
    faceOf: (request) => requesterFace(request, person ? [person] : [], []),
    viewerUserId,
    timeZone: requestTimeZone,
    references: requestReferences,
  });
  const canEdit = canManageEmployees && person?.status !== "removed";
  const contentState = useMobileContentState({
    // Bootstrap belongs in both halves, not just `isLoading`. `person` above is
    // gated on `canManageEmployees`, which comes from bootstrap: with only the
    // person query resolved, an inactive teammate reads as null and the screen
    // renders "Person not found" until bootstrap lands and corrects it.
    hasData: personQuery.data !== undefined && bootstrapQuery.data !== undefined,
    isLoading: personQuery.isLoading || bootstrapQuery.isLoading,
    error: personQuery.error ?? bootstrapQuery.error,
  });

  useEffect(() => {
    if (isSelf) {
      router.replace("/(tabs)/profile");
    }
  }, [isSelf]);

  // Only what actually changed and is worth asking about: an untouched field
  // can't have become a duplicate, and a malformed one has a format error to
  // show already.
  const draftEmail = draft?.email.trim() ?? "";
  const draftPhone = draft?.phone.trim() ?? "";
  const emailToCheck =
    editing && draftEmail && draftEmail !== person?.email && !getOptionalStaffEmailError(draftEmail)
      ? draftEmail
      : "";
  const phoneToCheck =
    editing && draftPhone && draftPhone !== person?.phone && !getOptionalUsPhoneError(draftPhone)
      ? draftPhone
      : "";

  // Web debounces the same pre-flight at 400ms, and soft-fails it: a flaky
  // check must never be the thing that stops a legitimate save, since the 409
  // on submit is still there as the real gate.
  useEffect(() => {
    if (!accessToken || !person || (!emailToCheck && !phoneToCheck)) {
      setServerFieldErrors((current) =>
        current.email || current.phone
          ? { ...current, email: undefined, phone: undefined }
          : current,
      );
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void checkMobilePersonContact(accessToken, {
        email: emailToCheck || undefined,
        phone: phoneToCheck || undefined,
        excludeEmployeeId: person.id,
      })
        .then((result) => {
          if (cancelled) return;
          setServerFieldErrors((current) => ({
            ...current,
            email: result.email?.conflict
              ? EMAIL_CONFLICT_MESSAGES[result.email.reason ?? "employee_duplicate"]
              : undefined,
            phone: result.phone?.conflict ? PHONE_CONFLICT_MESSAGE : undefined,
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setServerFieldErrors((current) => ({ ...current, email: undefined, phone: undefined }));
        });
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [accessToken, emailToCheck, phoneToCheck, person]);

  // Adjusted during render, not in an effect. An effect runs *after* the
  // browser paints, so on the frame where `person` first arrived the draft was
  // still null and the screen below rendered "Person not found" before
  // correcting itself — a flash on every single load. Setting state during
  // render makes React discard this pass and re-run immediately, before
  // anything reaches the screen.
  //
  // Only keys off the person's identity: every path that leaves `editing`
  // (save, cancel, discard) already rebuilds the draft itself, so there is
  // nothing to re-sync on that transition.
  if (person && !editing && person !== draftSource) {
    setDraftSource(person);
    setDraft(makeDraft(person));
    setInactiveNote(person.statusNote);
  }

  const maps = useMemo(() => buildLookupMaps(bootstrapQuery.data), [bootstrapQuery.data]);
  const useCompactRoleCertificationLabels =
    bootstrapQuery.data?.currentOrg?.useCompactRoleCertificationLabels ?? false;
  // Declared up here rather than with the other labels below because
  // `handleSave` names it in a validation message.
  const focusAreaLabel =
    bootstrapQuery.data?.currentOrg.labels.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea;

  function updateCachedPerson(nextPerson: MobilePerson) {
    // An action of this person's own (a status change, a moved email) moves
    // an open edit onto the new version, as long as the edit was opened on the
    // version that action replaced: anything older is a teammate's change.
    const replacedVersion = person?.version;
    setDraft((current) =>
      current && current.baseVersion === replacedVersion
        ? { ...current, baseVersion: nextPerson.version }
        : current,
    );
    queryClient.setQueryData(mobileQueryKeys.person(accessToken, nextPerson.id), {
      person: nextPerson,
    });
    queryClient.setQueryData(
      mobileQueryKeys.people(accessToken),
      (current: { people: MobilePerson[] } | undefined) =>
        current
          ? {
              people: current.people.map((item) => (item.id === nextPerson.id ? nextPerson : item)),
            }
          : current,
    );
  }

  const updateMutation = useMutation({
    mutationFn: async (body: MobilePersonUpdateBody) =>
      focusAreaQuestion.saveAsking(
        `${body.firstName} ${body.lastName}`,
        (focusAreaShifts) =>
          updateMobilePerson(accessToken!, personId!, {
            ...body,
            ...(focusAreaShifts ? { focusAreaShifts } : {}),
          }),
        // The email confirmation closes before the question about their shifts opens.
        { beforeAsk: () => setShowSaveConfirmation(false) },
      ),
    onMutate: () => setConfirmationError(null),
    onError: (error) => {
      // Closing the question about their shifts keeps the form open, unsaved.
      if (error instanceof FocusAreaShiftsCancelledError) return;
      // A rejection the server pinned to a field belongs on that field, not in
      // a banner: the confirmation closes, the input goes red, and Save stays
      // disabled until it changes.
      const conflict = parseMobileContactConflict(error);
      const fieldErrors = conflict
        ? { [conflict.field]: conflict.message }
        : parseMobileStaffFieldErrors(error);
      if (fieldErrors) {
        setServerFieldErrors((current) => ({ ...current, ...fieldErrors }));
        setShowSaveConfirmation(false);
        pushToast({
          tone: "warning",
          title: "Check the highlighted field",
          message: Object.values(fieldErrors)[0] ?? "Some details need another look.",
        });
        return;
      }
      setConfirmationError(
        getClientFriendlyErrorMessage(error, "Couldn't save those staff details."),
      );
    },
    onSuccess: async (result) => {
      setShowSaveConfirmation(false);
      updateCachedPerson(result.person);
      setEditing(false);
      setServerFieldErrors({});
      setDraft(makeDraft(result.person));
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
      pushToast(
        result.focusAreaShiftsNotCleared
          ? { tone: "warning", title: "Person saved", message: result.focusAreaShiftsNotCleared }
          : { tone: "success", message: "Person saved" },
      );
    },
  });
  const statusMutation = useMutation({
    mutationFn: async (input: {
      action: StatusMutationAction;
      /** Names the done toast: Restored rather than Marked active. */
      copyAction: StatusAction;
      note?: string;
      returnDate?: string | null;
      absenceTypeId?: number | null;
      startDate?: string | null;
      lastDay?: string | null;
      /** The plan the person had, which names the toast for a last day. */
      fromPlannedStatus: "away" | "removed" | "suspended" | "active" | null;
      expectedVersion: number;
      fromReturnDate: string | null;
    }) =>
      updateMobilePersonStatus(accessToken!, personId!, {
        action: input.action,
        expectedVersion: input.expectedVersion,
        note: input.note,
        ...(input.returnDate !== undefined ? { returnDate: input.returnDate } : {}),
        ...(input.absenceTypeId !== undefined ? { absenceTypeId: input.absenceTypeId } : {}),
        ...(input.startDate ? { startDate: input.startDate } : {}),
        ...(input.lastDay ? { lastDay: input.lastDay } : {}),
      }),
    onMutate: () => setConfirmationError(null),
    onError: (error) => {
      setConfirmationError(getClientFriendlyErrorMessage(error, "Couldn't update that teammate."));
    },
    onSuccess: async (result, variables) => {
      updateCachedPerson(result.person);
      setConfirmAction(null);
      setStatusChoice(null);
      setInactiveNote("");
      setReturnDate(null);
      setAwayAbsenceTypeId(null);
      setStartDate(null);
      setLastDay(null);
      setSuspensionEnd(null);
      setConfirmingPlanCancel(false);
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
      pushToast({
        tone: "success",
        title: describeStatusAction(variables.copyAction, getFullName(result.person), {
          returnDate: variables.returnDate ?? null,
          currentReturnDate: variables.fromReturnDate,
          startDate: variables.startDate ?? null,
          lastDay: variables.lastDay ?? null,
          plannedStatus: variables.fromPlannedStatus,
        }).done,
        message: getFullName(result.person),
      });
    },
  });
  const invitationMutation = useMutation({
    onMutate: () => setInvitationError(null),
    mutationFn: async (input: {
      action: "create" | "resend" | "revoke";
      orgRole?: OrgRole;
      adminPermissions?: AdminPermissions | null;
      linkExistingAccount?: boolean;
      reconcileName?: boolean;
    }) => {
      if (!person) throw new Error("Person unavailable");
      if (input.action === "create") {
        return createMobilePersonInvitation(accessToken!, person.id, {
          email: person.email,
          orgRole: input.orgRole,
          ...(input.adminPermissions ? { adminPermissions: { ...input.adminPermissions } } : {}),
          linkExistingAccount: input.linkExistingAccount,
          reconcileName: input.reconcileName,
        });
      }
      if (!person.pendingInvitation) {
        throw new Error("Invitation unavailable");
      }
      const body = {
        invitationId: person.pendingInvitation.id,
        expectedUpdatedAt: person.pendingInvitation.updatedAt,
      };
      return input.action === "resend"
        ? resendMobilePersonInvitation(accessToken!, person.id, body)
        : revokeMobilePersonInvitation(accessToken!, person.id, body);
    },
    onError: (error) => {
      const challenge = parseMobileAccountLinkChallenge(error);
      if (challenge) {
        setInvitationConfirmAction(null);
        setShowInviteSheet(false);
        handoffInvitation(() => setAccountLinkChallenge(challenge));
        return;
      }
      setInvitationError(getClientFriendlyErrorMessage(error, "Couldn't update that invitation."));
      // A failed send restores the previous link, which changes the row's
      // version, so refetch before the next attempt checks it.
      void personQuery.refetch();
    },
    onSuccess: async (result, variables) => {
      updateCachedPerson(result.person);
      setAccountLinkChallenge(null);
      setInvitationConfirmAction(null);
      setShowInviteSheet(false);
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
      const title =
        result.result === "account_linked"
          ? "Account linked"
          : variables.action === "create"
            ? "Invitation sent"
            : variables.action === "resend"
              ? "Invitation resent"
              : "Invitation revoked";
      const message =
        result.result === "account_linked"
          ? "Existing app access was linked to this staff profile."
          : getFullName(result.person);
      pushToast({
        tone: "success",
        title,
        message,
      });
    },
  });

  const permissionsMutation = useMutation({
    mutationFn: async ({
      adminPermissions,
      accessToken: actionAccessToken,
    }: {
      adminPermissions: AdminPermissions;
      accessToken: string;
    }) => {
      if (!person) throw new Error("Person unavailable");
      return updateMobilePersonPermissions(actionAccessToken, person.id, {
        adminPermissions: adminPermissions as unknown as Record<string, boolean>,
        expectedMembershipUpdatedAt: person.membershipUpdatedAt ?? null,
      });
    },
    onMutate: () => setPermissionsError(null),
    onSuccess: async (result) => {
      updateCachedPerson(result.person);
      setShowPermissions(false);
      await personQuery.refetch();
      pushToast({
        tone: "success",
        title: "Permissions saved",
        message: "Their access updates right away.",
      });
    },
  });

  const orgRoleMutation = useMutation({
    mutationFn: async ({
      orgRole,
      accessToken: actionAccessToken,
    }: {
      orgRole: OrgRole;
      accessToken: string;
    }) => {
      if (!person) throw new Error("Person unavailable");
      return changeMobilePersonOrgRole(actionAccessToken, person.id, {
        orgRole,
        expectedMembershipUpdatedAt: person.membershipUpdatedAt,
        expectedInvitationUpdatedAt: person.pendingInvitation?.updatedAt ?? null,
      });
    },
    onMutate: () => setOrgRoleError(null),
    onSuccess: async (result) => {
      updateCachedPerson(result.person);
      setShowOrgRole(false);
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
      if (result.result === "unchanged") return;
      pushToast({
        tone: "success",
        title:
          result.result === "invitation_replaced" ? "Invitation replaced" : "Access role updated",
        message:
          result.result === "invitation_replaced"
            ? "A replacement invitation is on its way."
            : "Their access changes now. If they have the app open, it updates and tells them.",
      });
    },
  });

  const moveEmailMutation = useMutation({
    mutationFn: async (input: { accessToken: string; email: string }) => {
      if (!person) throw new Error("Person unavailable");
      return moveMobilePersonToNewEmail(input.accessToken, person.id, {
        email: normalizeRequiredStaffEmail(input.email),
        expectedVersion: person.version,
      });
    },
    onSuccess: async (result) => {
      updateCachedPerson(result.person);
      // The edit stays open on the record's new address, which is no longer
      // anyone's sign-in, so the field becomes editable like any other.
      setDraft((current) => (current ? { ...current, email: result.person.email } : current));
      setShowMoveEmail(false);
      pushToast(
        result.invited
          ? {
              tone: "success",
              title: "Moved to a new email",
              message: `Invite sent to ${result.person.email}.`,
            }
          : {
              tone: "warning",
              title: "Moved to a new email",
              message: "They were moved, but the invite didn't send. Send it from their page.",
            },
      );
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
    },
  });

  const moveBackMutation = useMutation({
    mutationFn: async (input: { accessToken: string }) => {
      if (!person) throw new Error("Person unavailable");
      return moveMobilePersonBackToOldEmail(input.accessToken, person.id, {
        expectedVersion: person.version,
      });
    },
    onSuccess: async (result) => {
      updateCachedPerson(result.person);
      setConfirmingMoveBack(false);
      pushToast({
        tone: "success",
        title: "Moved back",
        message: `They can sign in with ${result.person.email} again.`,
      });
      await Promise.all([personQuery.refetch(), bootstrapQuery.refetch()]);
    },
  });

  async function moveBackToOldEmail() {
    setMoveBackError(null);
    try {
      const confirmed = await stepUp.run((actionAccessToken) =>
        moveBackMutation.mutateAsync({ accessToken: actionAccessToken }),
      );
      if (!confirmed) setConfirmingMoveBack(false);
    } catch (error) {
      setMoveBackError(
        parseMobileContactConflict(error)?.message ??
          getClientFriendlyErrorMessage(error, "Couldn't move them back. Try again."),
      );
      void personQuery.refetch();
    }
  }

  async function moveToNewEmail(email: string) {
    setMoveEmailError(null);
    try {
      await stepUp.run((actionAccessToken) =>
        moveEmailMutation.mutateAsync({ accessToken: actionAccessToken, email }),
      );
    } catch (error) {
      const emailRefusal =
        parseMobileContactConflict(error)?.message ?? parseMobileStaffFieldErrors(error)?.email;
      setMoveEmailError(
        emailRefusal
          ? { message: emailRefusal, field: "email" }
          : {
              message: getClientFriendlyErrorMessage(
                error,
                "Couldn't move them to that email. Try again.",
              ),
            },
      );
      void personQuery.refetch();
    }
  }

  const hasChanges = Boolean(draft && person && personDraftHasChanges(draft, person));
  const unsaved = editing && hasChanges;
  useEffect(() => {
    onUnsavedChange?.(unsaved);
  }, [onUnsavedChange, unsaved]);
  useEffect(() => {
    onEditingChange?.(editing);
  }, [onEditingChange, editing]);
  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);
  // `editing && hasChanges`, not just `editing`: on iOS the whole screen is a
  // back-swipe target, so a guard that fired for an untouched open panel would
  // put a confirmation in front of an ordinary swipe back.
  // Save is offered from the prompt only when Save would go straight through:
  // a form with errors, or a staff email change, which asks a question of its
  // own first, gets Discard and Keep editing.
  const canSaveFromPrompt = Boolean(
    editing &&
    hasChanges &&
    person &&
    draft &&
    !Object.values(
      getPersonEditFieldErrors(
        draft,
        serverFieldErrors,
        person.managementDepartmentIds.length > 0,
        focusAreaLabel,
        Boolean(person.userId),
      ),
    ).some(Boolean) &&
    !personEmailChanged(draft, person),
  );
  const guard = useUnsavedChangesGuard({
    isDirty: editing && hasChanges,
    disabled: updateMutation.isPending,
    onDiscard: () => {
      if (person) setDraft(makeDraft(person));
    },
    onClose: () => setEditing(false),
    onSave: canSaveFromPrompt
      ? () =>
          updateMutation.mutateAsync(buildUpdateBody()).then(
            () => true,
            () => false,
          )
      : undefined,
  });
  // Header back, Android hardware back and the iOS back swipe ask too, through
  // this same confirmation rather than a second one of their own.
  useNavigationDiscardGuard(guard);
  const plannedAway =
    person?.status === "active" && person.plannedStatus === "away" && !!person.plannedFrom;
  const plannedSuspension =
    person?.status === "active" && person.plannedStatus === "suspended" && !!person.plannedFrom;
  const plannedReturnDay = person?.status === "removed" ? plannedReturn(person) : null;
  // Picking a row is one tap to redo, so only what was typed or chosen after
  // it counts; a newly picked change starts its dates clear.
  const pickedFresh = statusChoice !== null && statusChoice !== openedChoice;
  const statusGuard = useUnsavedChangesGuard({
    isDirty:
      confirmAction === "status" &&
      (Boolean(inactiveNote.trim()) ||
        returnDate !==
          (person?.status === "inactive"
            ? (person.awayUntil ?? null)
            : plannedAway
              ? (person.plannedUntil ?? null)
              : null) ||
        awayAbsenceTypeId !==
          (person?.status === "inactive"
            ? (person.awayAbsenceTypeId ?? null)
            : plannedAway
              ? (person.plannedAbsenceTypeId ?? null)
              : null) ||
        startDate !==
          (pickedFresh
            ? null
            : plannedAway || plannedSuspension
              ? (person?.plannedFrom ?? null)
              : plannedReturnDay) ||
        suspensionEnd !==
          (pickedFresh
            ? null
            : person?.suspendedAt
              ? (person.suspendedUntil ?? null)
              : plannedSuspension
                ? (person.plannedUntil ?? null)
                : null) ||
        lastDay !== (person?.status === "active" ? plannedLastDay(person) : null)),
    disabled: statusMutation.isPending,
    onClose: closeStatusConfirmation,
  });

  function handleSave() {
    if (!person || !draft) return;
    const firstNameError = getStaffNameError(draft.firstName, "First name");
    const lastNameError = getStaffNameError(draft.lastName, "Last name");
    const emailError = getStaffEmailError(draft.email, Boolean(person.userId));
    const phoneError = getOptionalUsPhoneError(draft.phone);
    const notesError = getStaffNotesError(draft.contactNotes);
    // Someone with management access doesn't need at least one focus area to
    // fall back on — they can come off the schedule entirely and keep managing.
    const hasManagementAccess = person.managementDepartmentIds.length > 0;
    // A conflict the server already told us about counts here too, or Save
    // would keep reopening the confirmation to fail on the same duplicate.
    const serverError = Object.values(serverFieldErrors).find(Boolean) ?? null;
    if (
      firstNameError ||
      lastNameError ||
      emailError ||
      phoneError ||
      notesError ||
      serverError ||
      (draft.focusAreaIds.length === 0 && !hasManagementAccess)
    ) {
      pushToast({
        title: "Check required fields",
        message:
          firstNameError ??
          lastNameError ??
          emailError ??
          phoneError ??
          notesError ??
          serverError ??
          `Select at least one ${singularLabelNoun(focusAreaLabel)}.`,
        tone: "warning",
      });
      return;
    }

    // Only the email is worth stopping for. Coming off the schedule is already
    // stated inline, by the notice above the focus areas, so asking again here
    // warned twice for one action.
    const changesAccessEmail = personEmailChanged(draft, person);
    if (changesAccessEmail) {
      setShowSaveConfirmation(true);
      return;
    }
    return confirmSave();
  }

  async function confirmSave() {
    if (!person || !draft) return;

    return updateMutation.mutateAsync(buildUpdateBody());
  }

  /** Opens the editor, with the keyboard up on a contact field when one was asked for. */
  function startEditing(field: ContactField | null = null) {
    if (!person) return;
    setEditFocusField(field);
    setEditing(true);
    setDraft(makeDraft(person));
  }

  function buildUpdateBody(): MobilePersonUpdateBody {
    return {
      expectedVersion: draft!.baseVersion,
      firstName: normalizeStaffName(draft!.firstName),
      lastName: normalizeStaffName(draft!.lastName),
      employmentType: draft!.employmentType,
      phone: normalizeOptionalUsPhone(draft!.phone),
      email: normalizeOptionalStaffEmail(draft!.email),
      contactNotes: normalizeStaffNotes(draft!.contactNotes),
      certificationId: draft!.certificationId,
      focusAreaIds: draft!.focusAreaIds,
      roleIds: draft!.roleIds,
      departmentIds: draft!.departmentIds,
    };
  }

  function handlePersonScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    // Keep the hero as the identity at rest. Once it begins to pass under the
    // native bar, UIKit's scroll-edge effect takes over and the compact title
    // gives the page a stable identity. A small threshold prevents the title
    // flickering during the scroll view's elastic resting bounce.
    const nextVisible = event.nativeEvent.contentOffset.y > 12;
    setIsCompactTitleVisible((visible) => (visible === nextVisible ? visible : nextVisible));
  }

  if (isSelf) {
    return <Screen bottomPaddingMode="stack" scrollEnabled={false} />;
  }

  if (contentState.kind === "loading") {
    return (
      <Screen
        bottomPaddingMode="stack"
        // A skeleton must not scroll, and there is nothing to pull-to-refresh
        // while the profile is still loading.
        scrollEnabled={false}
      >
        {/* Nothing at all for a blip: a skeleton that appears and vanishes
            inside a few frames reads as a glitch, not as loading. */}
        {/* Drawn for this viewer, not for a manager: the page a colleague gets
            has no contact actions, no Contact list and a Staffing list only
            when a certification exists, so a manager's silhouette promised
            sections that never arrived. Bootstrap is cached from app start,
            so the permissions are known before the person loads; when they
            are not, the smaller page is the safer guess. */}
        {contentState.showSkeleton ? (
          <ProfileSkeleton
            heroAlign="center"
            metaItems={0}
            // The Call and Email pair for anyone shown contact details;
            // nothing when the API redacts them.
            quickActions={canViewEmployeeDetails ? 3 : 0}
            sections={
              canViewEmployeeDetails
                ? // The status card and Access for whoever manages people, then
                  // Contact, Staffing, Assignments at their usual row counts.
                  [
                    ...(canManageEmployees
                      ? [{ rows: 1 }, { rows: 2, rowVariant: "nav" as const }]
                      : []),
                    { rows: 2 },
                    { rows: 3 },
                    { rows: 2 },
                  ]
                : // Assignments alone: the department and the focus area.
                  [{ rows: 2 }]
            }
          />
        ) : null}
      </Screen>
    );
  }

  if (contentState.kind === "error") {
    return (
      <Screen
        bottomPaddingMode="stack"
        onRefresh={manualRefresh.refresh}
        refreshing={manualRefresh.isRefreshing}
      >
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load person"
          variant="centered"
          onAction={() => {
            void personQuery.refetch();
            refetchRequests();
          }}
        />
      </Screen>
    );
  }

  if (!person || !draft) {
    return (
      <Screen
        bottomPaddingMode="stack"
        onRefresh={manualRefresh.refresh}
        refreshing={manualRefresh.isRefreshing}
      >
        <EmptyStateCard
          fillScreen
          body="This teammate isn't in your directory anymore."
          scene="person-not-found"
          title="Person not found"
        />
      </Screen>
    );
  }

  const roleLabel = bootstrapQuery.data?.currentOrg.labels.role ?? "Roles";
  const certificationLabel =
    bootstrapQuery.data?.currentOrg.labels.certification ?? "Certification";
  const departmentLabel = bootstrapQuery.data?.currentOrg.labels.department ?? "Departments";
  const managementDepartments = (bootstrapQuery.data?.departments ?? []).filter(
    (department) => department.type === "management",
  );
  const focusAreaNames = formatIdList(person.focusAreaIds, maps.focusAreas);
  const scheduledDepartmentNames = formatNameList(
    getScheduledDepartmentNames(
      person.focusAreaIds,
      bootstrapQuery.data?.focusAreas,
      bootstrapQuery.data?.departments,
    ),
  );
  const roleNames = formatIdList(person.roleIds, maps.roles);
  const managementDepartmentNames = formatNameList(
    getDepartmentNames(person.managementDepartmentIds, bootstrapQuery.data?.departments),
  );
  const certificationName =
    person.certificationId != null
      ? (maps.certifications.get(person.certificationId) ?? "Unknown")
      : "None";
  // Both are absent from a colleague's record for anyone who doesn't manage
  // staff, so their rows are drawn only when the value came.
  const employmentLabel = person.employmentType
    ? person.employmentType === "part_time"
      ? "Part-time"
      : "Full-time"
    : null;
  const fullName = getFullName(person);
  const phoneDigits = person.phone?.replace(/[^\d+]/g, "");
  const isOnSchedule = person.focusAreaIds.length > 0;
  // Inactive only takes someone off the schedule, so a management-only person
  // can only be removed. Same rule web and the server apply.
  // Through the shared resolver so the hero, the editor's row and the picker
  // inside the sheet can't disagree: an invitation's `roleToAssign` is the
  // role until it is accepted, and reading `orgRole` alone showed a pending
  // Admin as "User".
  const orgRole = getPersonOrgRole(person);
  const canMoveToNewEmail =
    canEdit &&
    canOfferMoveToNewEmail({
      employee: person,
      orgRole,
      currentUserId,
      canGrantElevatedRoles: bootstrapQuery.data?.effectiveRole === "super_admin",
    });
  // Only a Super Admin offboards or restores a Super Admin (51k); the server enforces it too.
  const reach = {
    canOffboard: canOffboardAtTier(
      { isSuperAdmin: bootstrapQuery.data?.effectiveRole === "super_admin", isGridmaster: false },
      orgRole,
    ),
  };
  const shownStatus = statusForViewer(person, canManageEmployees);
  // Where their invite stands, only until they join: the API redacts `userId`
  // and the invite for a viewer without employee details, so for them every
  // colleague would read as not invited, and the row stays out.
  const invitation = person.pendingInvitation;
  const invitationExpired = invitation ? Date.parse(invitation.expiresAt) <= Date.now() : false;
  const canSendInvite = canManageEmployees && Boolean(person.email);
  const inviteRow: { value: string; action?: { label: string; onPress: () => void } } | null =
    !canViewEmployeeDetails || person.userId || person.status === "removed"
      ? null
      : !person.email
        ? { value: "Add an email to send an invite." }
        : invitation && !invitationExpired
          ? {
              value: invitation.updatedAt
                ? `Sent ${formatInviteDay(invitation.updatedAt)} but not accepted yet.`
                : "Sent but not accepted yet.",
              action: canSendInvite
                ? { label: "Resend", onPress: () => setInvitationConfirmAction("resend") }
                : undefined,
            }
          : {
              value: invitation
                ? `The invite expired on ${formatInviteDay(invitation.expiresAt)}.`
                : "The invite hasn't been sent yet.",
              action: canSendInvite
                ? {
                    label: invitation ? "Send again" : "Send",
                    onPress: () => {
                      setInvitationError(null);
                      setShowInviteSheet(true);
                    },
                  }
                : undefined,
            };
  const oldEmail = inviteRow ? (moveBackQuery.data?.email ?? null) : null;
  // The role exists only where something holds it: a membership, or an invite
  // still open. An expired invite holds none until a new one goes out.
  const hasAccessRecord =
    canViewEmployeeDetails &&
    person.status !== "removed" &&
    (person.userId ? person.membershipUpdatedAt != null : invitation != null && !invitationExpired);
  const canChangeOrgRole = hasAccessRecord && canManageManagementAccess && !isSelf;
  // Counted the way the Permissions sheet counts, one level per switch, so the
  // row and the sheet it opens never disagree.
  const adminPermissionCount =
    orgRole === "admin" && person.adminPermissions
      ? (({ enabled, total }) => `${enabled} of ${total}`)(
          countPermissionLevels(buildInitialPermissions(person.adminPermissions)),
        )
      : null;
  // Choosing them is a Super Admin's, for an Admin who has joined, never themselves.
  const canChangePermissions =
    bootstrapQuery.data?.effectiveRole === "super_admin" &&
    !isSelf &&
    Boolean(person.userId) &&
    person.status !== "removed";
  // Their administrative teams are a basic detail, shown to everyone.
  const managesDepartments =
    person.status !== "removed" && person.managementDepartmentIds.length > 0;
  const canChangeManagement = managesDepartments && canManageManagementAccess && !isSelf;
  // A manager reads "None" as a gap to fill; a colleague reads it as noise.
  // The rows that can be empty drop out for viewers without details, and the
  // Staffing section with them when nothing is left in it.
  const showCertificationRow = canViewEmployeeDetails || person.certificationId != null;
  const showRolesRow = canViewEmployeeDetails || person.roleIds.length > 0;
  const showStaffingSection = canViewEmployeeDetails || showCertificationRow;
  const avatarTone = getAvatarTone(resolveAvatarSeed(person), isDark, person.avatarColor);

  const orgToday = getIsoDateInTimeZone(
    new Date(),
    bootstrapQuery.data?.currentOrg.timezone ?? null,
  );
  // Someone with an Away planned (51g1) edits the plan's dates in the sheet.
  const hasPlan =
    person.status === "active" && person.plannedStatus === "away" && !!person.plannedFrom;
  // A start after today plans the Away rather than starting it.
  const laterStart = startDate && startDate > orgToday ? startDate : null;
  // Clearing a planned away's start date starts it today instead.
  const startsNow = hasPlan && !startDate && statusOpening.focus !== "status";
  // A last day planned ahead (51g2) is edited in the sheet like a planned Away.
  const plannedLeave = person.status === "active" ? plannedLastDay(person) : null;
  // A plan needs someone Active and not suspended.
  const canPlanLastDay = person.status === "active" && !person.suspendedAt;
  const lastDayChanged = !!plannedLeave && !!lastDay && lastDay !== plannedLeave;
  // Clearing a planned last day offboards them today instead.
  const offboardsNow = !!plannedLeave && !lastDay && statusOpening.focus !== "status";
  // A suspension's end sits beside it, and a planned one's dates are its plan's (51g3).
  const isSuspended = person.status === "active" && Boolean(person.suspendedAt);
  const hasSuspensionPlan =
    person.status === "active" && person.plannedStatus === "suspended" && !!person.plannedFrom;
  const suspensionEndChanged =
    isSuspended && !statusChoice && suspensionEnd !== (person.suspendedUntil ?? null);
  const suspensionPlanChanged =
    hasSuspensionPlan &&
    !!laterStart &&
    (laterStart !== person.plannedFrom || suspensionEnd !== (person.plannedUntil ?? null));
  // Clearing a planned suspension's start date suspends them today instead.
  const suspendsNow = hasSuspensionPlan && !startDate && statusOpening.focus !== "status";
  // An Offboarded person's planned return (51l) is edited in the sheet too.
  const returnDay = person.status === "removed" ? plannedReturn(person) : null;
  const returnPlanChanged = !!returnDay && !!laterStart && laterStart !== returnDay;
  // Clearing a planned return's date restores them today instead.
  const restoresNow = !!returnDay && !laterStart && statusOpening.focus !== "status";
  // Starts and Last day reach a year ahead, as the server allows.
  const latestPlannedDay = addDaysToIsoDate(orgToday, PLANNED_START_MAX_DAYS);

  function confirmStatusAction(override?: StatusAction): Promise<void> | undefined {
    if (confirmAction !== "status" || !person) return;
    const choice: StatusAction =
      override ??
      statusChoice ??
      (detailsPicked
        ? isSuspended
          ? "setSuspendedUntil"
          : "setReturnDate"
        : returnDay
          ? restoresNow
            ? "restore"
            : "setPlannedChange"
          : plannedLeave
            ? offboardsNow
              ? "archive"
              : "setPlannedChange"
            : hasSuspensionPlan
              ? suspendsNow
                ? "suspend"
                : "setPlannedChange"
              : isSuspended
                ? "setSuspendedUntil"
                : startsNow
                  ? "markAway"
                  : hasPlan
                    ? "setPlannedChange"
                    : "setReturnDate");
    // A suspension's dates (51g3) travel as a start date and a return date.
    if (
      choice === "suspend" ||
      choice === "setSuspendedUntil" ||
      (hasSuspensionPlan && choice === "setPlannedChange")
    ) {
      const suspensionInput = {
        action: STATUS_REQUEST[choice],
        copyAction: choice,
        expectedVersion: person.version,
        fromReturnDate: person.suspendedUntil ?? null,
        returnDate: choice === "suspend" ? (suspensionEnd ?? undefined) : suspensionEnd,
        startDate: choice === "setSuspendedUntil" ? undefined : (laterStart ?? undefined),
        note: choice === "suspend" ? inactiveNote.trim() || undefined : undefined,
        fromPlannedStatus: person.plannedStatus ?? null,
      };
      return new Promise<void>((resolve) => {
        statusMutation.mutate(suspensionInput, { onSettled: () => resolve() });
      });
    }
    const dated =
      choice === "markAway" || choice === "setReturnDate" || choice === "setPlannedChange";
    const input = {
      action: STATUS_REQUEST[choice],
      copyAction: choice,
      expectedVersion: person.version,
      fromReturnDate: person.awayUntil,
      note:
        choice === "markAway" || choice === "archive"
          ? inactiveNote.trim() || undefined
          : undefined,
      returnDate:
        choice === "setReturnDate" || choice === "setPlannedChange"
          ? returnDate
          : dated && returnDate
            ? returnDate
            : undefined,
      absenceTypeId:
        choice === "setReturnDate" || (dated && returnDate) ? chosenAbsenceTypeId : undefined,
      startDate:
        (choice === "setPlannedChange" && !plannedLeave) ||
        ((choice === "markAway" || choice === "restore") && laterStart)
          ? laterStart
          : undefined,
      lastDay:
        (choice === "setPlannedChange" && plannedLeave) ||
        (statusChoice === "archive" && canPlanLastDay)
          ? lastDay
          : undefined,
      fromPlannedStatus: person.plannedStatus ?? null,
    };
    return new Promise<void>((resolve) => {
      statusMutation.mutate(input, { onSettled: () => resolve() });
    });
  }

  function openStatusSheet(opening: StatusSheetOpening = {}) {
    if (!person) return;
    const away = person.status === "inactive";
    setStatusOpening(opening);
    // A button that named its change has nothing to pick; Change status always opens the list.
    const picked =
      statusChoices(person, reach).find(
        (choice) => choice.available && choice.action === opening.only,
      )?.action ?? null;
    setStatusChoice(picked);
    setOpenedChoice(picked);
    setDetailsPicked(false);
    setInactiveNote("");
    setReturnDate(
      away ? (person.awayUntil ?? null) : hasPlan ? (person.plannedUntil ?? null) : null,
    );
    setAwayAbsenceTypeId(
      away
        ? (person.awayAbsenceTypeId ?? null)
        : hasPlan
          ? (person.plannedAbsenceTypeId ?? null)
          : null,
    );
    setStartDate(hasPlan || hasSuspensionPlan ? (person.plannedFrom ?? null) : returnDay);
    setLastDay(plannedLeave);
    setSuspensionEnd(
      isSuspended
        ? (person.suspendedUntil ?? null)
        : hasSuspensionPlan
          ? (person.plannedUntil ?? null)
          : null,
    );
    setConfirmingPlanCancel(false);
    setConfirmationError(null);
    setConfirmAction("status");
  }

  function closeStatusConfirmation() {
    setConfirmAction(null);
    setStatusChoice(null);
    setDetailsPicked(false);
    setConfirmationError(null);
    // The note is typed inside this modal and never survives it, so clearing it
    // here stops the next status change opening with the last one's reason.
    setInactiveNote("");
    setReturnDate(null);
    setAwayAbsenceTypeId(null);
    setStartDate(null);
    setLastDay(null);
    setSuspensionEnd(null);
    setConfirmingPlanCancel(false);
  }

  function confirmInvitationAction(): Promise<void> | undefined {
    if (!invitationConfirmAction) return;
    return new Promise<void>((resolve) => {
      invitationMutation.mutate(
        { action: invitationConfirmAction },
        { onSettled: () => resolve() },
      );
    });
  }

  const absenceTypes = bootstrapQuery.data?.absenceTypes ?? [];
  const chosenAbsenceTypeId = returnDate ? awayAbsenceTypeId : null;
  const chosenAbsence = absenceTypes.find((absenceType) => absenceType.id === chosenAbsenceTypeId);
  const chosenAbsenceName = chosenAbsence ? (chosenAbsence.name ?? chosenAbsence.label) : null;
  // The absence fills the days up to the return date, so it waits for one.
  const awayAbsenceChoices =
    absenceTypes.length > 0 ? (
      <View style={styles.statusTop}>
        <ProfileChoiceGroup
          items={[
            { id: -1, name: "No absence", disabled: !returnDate },
            ...absenceTypes.map((absenceType) => ({
              id: absenceType.id,
              name: absenceType.name ?? absenceType.label,
              disabled: !returnDate,
            })),
          ]}
          label="Absence"
          selection="single"
          selectedIds={[chosenAbsenceTypeId ?? -1]}
          onToggle={(id) => setAwayAbsenceTypeId(id === -1 ? null : id)}
        />
        {returnDate ? null : (
          <Text style={styles.statusMessage}>{AWAY_ABSENCE_NEEDS_DATE_MESSAGE}</Text>
        )}
      </View>
    ) : null;
  const isAway = person.status === "inactive";
  const startField = (
    <ReturnDateField
      disabled={statusMutation.isPending}
      emptyLabel="Today"
      hint={
        hasPlan && !statusChoice
          ? "Clear it to start their time away today."
          : hasSuspensionPlan && !statusChoice
            ? "Clear it to suspend them today."
            : returnDay && !statusChoice
              ? "Clear it to restore them today."
              : statusChoice === "restore"
                ? "Leave it empty to restore them today."
                : null
      }
      label="Starts"
      maxDate={latestPlannedDay}
      minDate={orgToday}
      onChange={setStartDate}
      value={startDate}
    />
  );
  // Every other status is listed, an unavailable one disabled with its reason.
  const choices = statusChoices(person, reach).filter(
    (choice) => choice.action !== statusOpening.exclude,
  );
  const onlyChoice =
    statusOpening.focus === "plan" || !statusOpening.only
      ? null
      : (choices.find((choice) => choice.available && choice.action === statusOpening.only) ??
        null);
  const awayDetailsChanged =
    isAway &&
    (returnDate !== (person.awayUntil ?? null) ||
      chosenAbsenceTypeId !== (person.awayAbsenceTypeId ?? null));
  const planChanged =
    hasPlan &&
    !!laterStart &&
    (laterStart !== person.plannedFrom ||
      returnDate !== (person.plannedUntil ?? null) ||
      chosenAbsenceTypeId !== (person.plannedAbsenceTypeId ?? null));
  const showChoices = !onlyChoice && statusOpening.focus !== "plan";
  // A return date is the first day back, so the organization's tomorrow at the
  // earliest, or the day after a planned Away's start.
  const firstReturnDate = addDaysToIsoDate(laterStart ?? orgToday, 1);
  // A plan's dates and a return or end date open on their own (Edit plan); in
  // the list they show under the row that picks them.
  const hasStatusTopFields =
    !statusChoice &&
    statusOpening.focus !== "status" &&
    (isAway || isSuspended || hasSuspensionPlan || !!returnDay || !!plannedLeave || hasPlan);
  // Edit time away or Set end date sits in the list after the change most
  // people want next, as the card's menu put it beside that button.
  const detailsItem =
    isAway || isSuspended
      ? {
          id: "details" as const,
          name: isAway
            ? describeStatusAction("setReturnDate", "", {
                currentReturnDate: person.awayUntil ?? null,
                returnDate: person.awayUntil ?? null,
              }).label
            : describeStatusAction("setSuspendedUntil", "", {
                currentReturnDate: person.suspendedUntil ?? null,
                returnDate: person.suspendedUntil ?? null,
              }).label,
          detail: isAway
            ? person.awayUntil
              ? `Back ${formatReturnDate(person.awayUntil, { weekday: true })}.`
              : "No return date."
            : person.suspendedUntil
              ? `Until ${formatReturnDate(person.suspendedUntil, { weekday: true })}.`
              : "No end date.",
          disabled: false,
          leading: (
            <StatusIconCircle name="calendar" size={30} tone={isAway ? "warning" : "danger"} />
          ),
        }
      : null;
  const choiceItems = choices.map((choice) => ({
    id: choice.action as StatusAction | "details",
    name: choice.label,
    detail: choice.unavailableReason ?? choice.detail,
    disabled: !choice.available,
    leading: (
      <StatusIconCircle
        name={STATUS_KIND_ICONS[choice.kind]}
        size={30}
        tone={STATUS_KIND_TONES[choice.kind]}
      />
    ),
  }));
  const listItems = detailsItem
    ? [...choiceItems.slice(0, 1), detailsItem, ...choiceItems.slice(1)]
    : choiceItems;
  const awayDetailFields = (
    <>
      <ReturnDateField
        disabled={statusMutation.isPending}
        minDate={firstReturnDate}
        onChange={setReturnDate}
        value={returnDate}
      />
      {awayAbsenceChoices}
    </>
  );
  const suspensionEndField = (
    <ReturnDateField
      disabled={statusMutation.isPending}
      emptyLabel="No end date"
      hint={SUSPENSION_END_HINT}
      label="Ends"
      minDate={firstReturnDate}
      onChange={setSuspensionEnd}
      value={suspensionEnd}
    />
  );
  const plannedAbsence = absenceTypes.find(
    (absenceType) => absenceType.id === person.plannedAbsenceTypeId,
  );
  // Ending a plan says what it changes, from the row that asks (owner, 2026-11-01).
  const cancelPlanCopy = describeStatusAction("cancelPlannedChange", getFullName(person), {
    plannedStatus: returnDay
      ? "active"
      : hasSuspensionPlan
        ? "suspended"
        : plannedLeave
          ? "removed"
          : null,
    absenceName: plannedAbsence ? (plannedAbsence.name ?? plannedAbsence.label) : null,
  });
  // The absence a planned Away fills its days with, which ending or shortening it takes off.
  const planAbsenceName =
    hasPlan && person.plannedAbsenceTypeId != null
      ? plannedAbsence
        ? (plannedAbsence.name ?? plannedAbsence.label)
        : UNNAMED_ABSENCE
      : null;
  // The absence an Away person's days hold now, which Mark active or an earlier date takes off.
  const currentAwayAbsence = absenceTypes.find(
    (absenceType) => absenceType.id === person.awayAbsenceTypeId,
  );
  const awayAbsenceName =
    isAway && person.awayUntil && person.awayAbsenceTypeId != null
      ? currentAwayAbsence
        ? (currentAwayAbsence.name ?? currentAwayAbsence.label)
        : UNNAMED_ABSENCE
      : null;
  const statusCopy = statusChoice
    ? describeStatusAction(statusChoice, getFullName(person), {
        hasAccount: Boolean(person.userId),
        returnDate:
          statusChoice === "markAway"
            ? returnDate
            : statusChoice === "suspend"
              ? suspensionEnd
              : null,
        absenceName: statusChoice === "markAway" ? chosenAbsenceName : null,
        startDate:
          statusChoice === "markAway" || statusChoice === "suspend" || statusChoice === "restore"
            ? laterStart
            : null,
        lastDay: statusChoice === "archive" && canPlanLastDay ? lastDay : null,
        // Any other change replaces the plan, and says so.
        plannedFrom:
          plannedLeave ||
          hasSuspensionPlan ||
          (hasPlan && !(statusChoice === "markAway" && laterStart))
            ? person.plannedFrom
            : null,
        plannedStatus: person.plannedStatus ?? null,
        currentAbsenceName:
          statusChoice === "markActive" ? awayAbsenceName : hasPlan ? planAbsenceName : null,
      })
    : restoresNow
      ? describeStatusAction("restore", getFullName(person))
      : returnPlanChanged
        ? describeStatusAction("setPlannedChange", getFullName(person), {
            plannedStatus: "active",
            startDate: laterStart,
            hasAccount: Boolean(person.userId),
          })
        : suspendsNow
          ? describeStatusAction("suspend", getFullName(person), { returnDate: suspensionEnd })
          : suspensionPlanChanged
            ? describeStatusAction("setPlannedChange", getFullName(person), {
                plannedStatus: "suspended",
                startDate: laterStart,
                returnDate: suspensionEnd,
              })
            : suspensionEndChanged
              ? describeStatusAction("setSuspendedUntil", getFullName(person), {
                  returnDate: suspensionEnd,
                  currentReturnDate: person.suspendedUntil ?? null,
                })
              : offboardsNow
                ? describeStatusAction("archive", getFullName(person), {
                    hasAccount: Boolean(person.userId),
                  })
                : lastDayChanged
                  ? describeStatusAction("setPlannedChange", getFullName(person), {
                      plannedStatus: "removed",
                      lastDay,
                      hasAccount: Boolean(person.userId),
                    })
                  : startsNow
                    ? describeStatusAction("markAway", getFullName(person), {
                        hasAccount: Boolean(person.userId),
                        returnDate,
                        absenceName: chosenAbsenceName,
                      })
                    : planChanged
                      ? describeStatusAction("setPlannedChange", getFullName(person), {
                          startDate: laterStart,
                          returnDate,
                          absenceName: chosenAbsenceName,
                          plannedFrom: person.plannedFrom ?? null,
                          currentReturnDate: person.plannedUntil ?? null,
                          currentAbsenceName: planAbsenceName,
                        })
                      : awayDetailsChanged
                        ? describeStatusAction("setReturnDate", getFullName(person), {
                            returnDate,
                            currentReturnDate: person.awayUntil,
                            absenceName: chosenAbsenceName,
                            currentAbsenceName: awayAbsenceName,
                          })
                        : null;
  const moveBackCopy = oldEmail
    ? describeMoveBack(oldEmail, Boolean(invitation && !invitationExpired))
    : null;
  const invitationConfirmationTitle =
    invitationConfirmAction === "create"
      ? `Send an invitation to ${person.email}?`
      : invitationConfirmAction === "resend"
        ? `Resend the invitation to ${person.email}?`
        : `Revoke the invitation to ${person.email}?`;
  const invitationConfirmationLead =
    invitationConfirmAction === "create"
      ? undefined
      : invitationConfirmAction === "resend"
        ? "They get a new link, and the old one stops working."
        : "The invite link stops working.";
  const invitationConfirmationLabel =
    invitationConfirmAction === "create"
      ? "Send invitation"
      : invitationConfirmAction === "resend"
        ? "Resend"
        : "Revoke";
  const invitationPendingLabel = invitationConfirmAction === "revoke" ? "Revoking" : "Sending";

  const editFieldErrors = editing
    ? getPersonEditFieldErrors(
        draft,
        serverFieldErrors,
        person.managementDepartmentIds.length > 0,
        focusAreaLabel,
      )
    : null;
  const hasEditValidationErrors = editFieldErrors
    ? Object.values(editFieldErrors).some(Boolean)
    : false;
  const footer = editing ? (
    <View>
      {confirmationError && !showSaveConfirmation ? (
        <InlineError message={confirmationError} />
      ) : null}
      <View style={styles.actionsRow}>
        <View style={styles.actionButton}>
          <Button
            compact
            disabled={updateMutation.isPending}
            // Same tri-state web uses. Discard resets the fields and stays on
            // the panel; leaving with edits in hand is the back gesture, which
            // goes through this guard's confirmation.
            label={getMobileEditorDismissLabel({ hasUnsavedChanges: hasChanges })}
            onPress={hasChanges ? guard.discard : guard.requestClose}
            tone="plain"
          />
        </View>
        <View style={styles.actionButton}>
          <Button
            compact
            disabled={updateMutation.isPending || !hasChanges || hasEditValidationErrors}
            label="Save"
            loading={updateMutation.isPending}
            onPress={handleSave}
          />
        </View>
      </View>
    </View>
  ) : null;

  return (
    <Screen
      bottomPaddingMode="stack"
      footer={
        IS_NATIVE_LIST ? (
          editing && confirmationError && !showSaveConfirmation ? (
            <InlineError message={confirmationError} />
          ) : null
        ) : (
          footer
        )
      }
      onRefresh={manualRefresh.refresh}
      onScroll={handlePersonScroll}
      refreshing={manualRefresh.isRefreshing}
      scrollEventThrottle={16}
    >
      {/* No large title above it in a pane, so the page keeps its own room
          under the top edge, level with the list's header. */}
      {/* The native inline header is deliberately the person, not "Staff
          Profile". It stays compact and gets UIKit's scroll-edge blur from the
          route while the hero below scrolls beneath it, the same pattern
          ProfileScreen uses for the signed-in user's own name. */}
      {embedded ? null : (
        <Stack.Screen
          options={{
            title: fullName,
            headerTitleStyle: {
              color: isCompactTitleVisible ? mobileColors.textPrimary : "transparent",
              fontFamily: mobileTypography.fontFamily.bold,
            },
          }}
        />
      )}
      {/* Edit lives in the bar, where iOS puts it, not in the action row: it
          is the one action about the page rather than about the person.
          While editing, the phones put Save and Cancel in the bar too; the web
          build keeps them in the footer. */}
      {/* In a split view's detail pane the bar is the side column, where only
          symbols stand; text-only items don't go vertical. */}
      {embedded ? (
        canEdit && !editing ? (
          <HeaderBarAction
            icon="edit"
            iconOnly
            label="Edit"
            placement="right"
            onPress={() => startEditing()}
          />
        ) : null
      ) : (
        <HeaderTextBarAction
          action={
            canEdit && !editing
              ? {
                  label: "Edit",
                  symbol: "edit",
                  accessibilityHint: "Opens the staff details editor",
                  onPress: () => startEditing(),
                }
              : null
          }
        />
      )}
      {editing && IS_NATIVE_LIST ? (
        <EditBarActions
          discard={{
            label: getMobileEditorDismissLabel({ hasUnsavedChanges: hasChanges }),
            onPress: hasChanges ? guard.discard : guard.requestClose,
            confirm: hasChanges ? DISCARD_CONFIRM : undefined,
          }}
          save={{
            label: "Save",
            accessibilityLabel: "Save",
            disabled: updateMutation.isPending || !hasChanges || hasEditValidationErrors,
            loading: updateMutation.isPending,
            onPress: handleSave,
          }}
        />
      ) : null}
      <AccountLinkChallengeModal
        challenge={accountLinkChallenge}
        error={invitationError}
        isPending={invitationMutation.isPending}
        onCancel={() => {
          setInvitationError(null);
          setAccountLinkChallenge(null);
        }}
        onConfirm={() =>
          invitationMutation.mutate({
            action: "create",
            linkExistingAccount: true,
            reconcileName: accountLinkChallenge?.kind === "name_mismatch",
          })
        }
      />

      {/* The hero is the avatar, the name and the tier's insignia beside it,
          nothing else. A pill under the name used to spell the tier out too,
          and status and account chips sat there before that; each made a
          second heading out of a fact stated elsewhere. Status is the icon
          after the name and the status card below, and the role is the
          editor's Access row. */}
      <ProfileHero
        align="center"
        avatarTone={avatarTone}
        initials={getProfileInitials(fullName)}
        orgRole={orgRole}
        title={fullName}
        titleAdornment={shownStatus ? <StatusMarkIcon person={shownStatus} size={18} /> : null}
      />

      {/* The contact buttons, always all three, each named under its circle: a
          missing number or address dims its button rather than dropping it, so
          the row keeps its shape from one person to the next. Change status
          sits in the status card below; the rest that manages the person sits
          at the foot of the page. A viewer the API
          redacts contact details for gets no row at all: buttons that can never
          light up would only be things to wonder about. */}
      {!editing && canViewEmployeeDetails ? (
        <ProfileQuickActions>
          <ProfileQuickAction
            disabled={!person.phone}
            icon="call"
            label="Call"
            onPress={() => {
              openContact(`tel:${phoneDigits}`, "call");
            }}
          />
          <ProfileQuickAction
            disabled={!person.phone}
            icon="message"
            label="Message"
            onPress={() => {
              openContact(`sms:${phoneDigits}`, "message");
            }}
          />
          <ProfileQuickAction
            disabled={!person.email}
            icon="mail"
            label="Email"
            onPress={() => {
              openContact(`mailto:${person.email}`, "email");
            }}
          />
        </ProfileQuickActions>
      ) : null}

      {!editing && theirRequests.length > 0 ? (
        <WaitingRequestRows
          requests={theirRequests}
          timeZone={requestTimeZone}
          onOpen={(request) => requestSheet.open(request)}
        />
      ) : null}
      {requestSheet.sheet}

      {/* Where they stand, under the contact buttons: one row that opens Change
          staff status, then a line for a plan. */}
      {!editing && canManageEmployees ? (
        <StaffStatusCard
          absenceTypes={absenceTypes}
          disabled={statusMutation.isPending}
          onChangeStatus={!isSelf ? openStatusSheet : undefined}
          person={person}
        />
      ) : !editing && shownStatus ? (
        // Someone who can't change statuses only opens Active colleagues, so
        // all there is to tell them is a planned away, with no Active above it.
        <ProfileList>
          <ProfileInfoRow
            iconName="calendar"
            isLast
            label="Status"
            value={describePlannedLine(shownStatus) ?? ""}
          />
        </ProfileList>
      ) : null}

      {editing ? (
        <>
          <EditPanel
            certificationLabel={certificationLabel}
            certifications={bootstrapQuery.data?.certifications ?? []}
            saving={updateMutation.isPending}
            draft={draft}
            focusAreaLabel={focusAreaLabel}
            focusAreas={bootstrapQuery.data?.focusAreas ?? []}
            hasManagementAccess={person.managementDepartmentIds.length > 0}
            hasAccount={Boolean(person.userId)}
            initialFocusField={editFocusField}
            onLockedEmailPress={() => {
              setMoveEmailError(null);
              setShowMoveEmail(true);
            }}
            serverFieldErrors={serverFieldErrors}
            onChange={(next) => {
              // A server verdict only holds for the value it was given. Editing
              // the field retires it and lets the debounced check speak again.
              setServerFieldErrors((current) => {
                const cleared = { ...current };
                for (const key of SERVER_CHECKED_FIELDS) {
                  if (draft[key] !== next[key]) cleared[key] = undefined;
                }
                return cleared;
              });
              setDraft(next);
            }}
            roleLabel={roleLabel}
            roles={bootstrapQuery.data?.roles ?? []}
            useCompactRoleCertificationLabels={useCompactRoleCertificationLabels}
          />
        </>
      ) : (
        <>
          {/* What they can do in the app, on the page rather than behind
              Edit: the invite until they join, then the role, which applies on
              its own through the sheet's confirmation, since changing it may
              revoke and resend an invite. */}
          {inviteRow || hasAccessRecord || managesDepartments ? (
            <ProfileSection>
              <ProfileList>
                {inviteRow ? (
                  <ProfileInfoRow
                    emphasis="label"
                    iconName="mail"
                    isLast={!oldEmail && !hasAccessRecord && !managesDepartments}
                    label="App invite"
                    value={inviteRow.value}
                    trailing={
                      inviteRow.action ? (
                        <Button
                          disabled={invitationMutation.isPending}
                          fullWidth={false}
                          label={inviteRow.action.label}
                          onPress={inviteRow.action.onPress}
                          size="sm"
                          tone="link"
                        />
                      ) : undefined
                    }
                  />
                ) : null}
                {oldEmail ? (
                  <ProfileInfoRow
                    emphasis="label"
                    iconName="mail"
                    isLast={!hasAccessRecord && !managesDepartments}
                    label="Old email"
                    value={oldEmail}
                    trailing={
                      <Button
                        accessibilityLabel={MOVE_BACK_LABEL}
                        disabled={moveBackMutation.isPending}
                        fullWidth={false}
                        label="Move back"
                        onPress={() => {
                          setMoveBackError(null);
                          setConfirmingMoveBack(true);
                        }}
                        size="sm"
                        tone="link"
                      />
                    }
                  />
                ) : null}
                {hasAccessRecord ? (
                  canChangeOrgRole ? (
                    <ProfileNavRow
                      iconName="key"
                      isLast={!adminPermissionCount && !managesDepartments}
                      label="Access role"
                      opensPage={false}
                      value={ORG_ROLE_LABELS[orgRole]}
                      onPress={() => {
                        setOrgRoleError(null);
                        setShowOrgRole(true);
                      }}
                    />
                  ) : (
                    <ProfileInfoRow
                      emphasis="label"
                      iconName="key"
                      isLast={!adminPermissionCount && !managesDepartments}
                      label="Access role"
                      value={ORG_ROLE_LABELS[orgRole]}
                    />
                  )
                ) : null}
                {hasAccessRecord && adminPermissionCount ? (
                  canChangePermissions ? (
                    <ProfileNavRow
                      iconName="permissions"
                      isLast={!managesDepartments}
                      label="Permissions"
                      opensPage={false}
                      value={adminPermissionCount}
                      onPress={() => {
                        setPermissionsError(null);
                        setShowPermissions(true);
                      }}
                    />
                  ) : (
                    <ProfileInfoRow
                      emphasis="label"
                      iconName="permissions"
                      isLast={!managesDepartments}
                      label="Permissions"
                      value={adminPermissionCount}
                    />
                  )
                ) : null}
                {managesDepartments ? (
                  canChangeManagement ? (
                    <ProfileNavRow
                      iconName="job"
                      isLast
                      label={ADMINISTRATIVE_TEAM_LABELS.plural}
                      opensPage={false}
                      value={managementDepartmentNames}
                      onPress={() => setShowManagementAccess(true)}
                    />
                  ) : (
                    <ProfileInfoRow
                      emphasis="label"
                      iconName="job"
                      isLast
                      label={ADMINISTRATIVE_TEAM_LABELS.plural}
                      value={managementDepartmentNames}
                    />
                  )
                ) : null}
              </ProfileList>
            </ProfileSection>
          ) : null}

          {/* Contact details are a manager's view; the API blanks them for
              everyone else, and "No email on file" would state a blank as a
              fact. Managers still see the placeholder for a genuinely empty
              field. */}
          {canViewEmployeeDetails ? (
            <ProfileSection>
              <ProfileList>
                {/* The page only shows what's on file; everything changes in
                    Edit. An empty field is a row that opens Edit with the
                    keyboard on it, as adding a detail in Contacts is done in
                    its editor (owner, 2026-11-02). */}
                {!person.email && canEdit ? (
                  <ProfileInfoRow
                    iconName="mail"
                    label="Email"
                    value="Add email"
                    onPress={() => startEditing("email")}
                  />
                ) : (
                  <ProfileInfoRow
                    iconName="mail"
                    label="Email"
                    value={person.email || "No email on file"}
                  />
                )}
                {!person.phone && canEdit ? (
                  <ProfileInfoRow
                    iconName="call"
                    isLast
                    label="Phone"
                    value="Add phone"
                    onPress={() => startEditing("phone")}
                  />
                ) : (
                  <ProfileInfoRow
                    iconName="call"
                    isLast
                    label="Phone"
                    value={person.phone || "No phone on file"}
                  />
                )}
              </ProfileList>
            </ProfileSection>
          ) : null}

          {/* Split the way the edit panel below splits the same fields: what
              the person is hired as here, where they are placed under
              Assignments. The name row is gone with it, since the native header
              already carries it. */}
          {showStaffingSection ? (
            <ProfileSection>
              <ProfileList>
                {/* Web prints this beside the name in its staff header, and it is
                  how people are identified in payroll conversations. Regular
                  users have no business with a colleague's payroll identifier,
                  so it rides on the same permission web gates it behind. */}
                {canViewEmployeeDetails && person.employeeNumber != null ? (
                  <ProfileInfoRow
                    iconName="idCard"
                    label="Employee ID"
                    value={`#${person.employeeNumber}`}
                  />
                ) : null}
                {/* Full-time or part-time is an HR fact; the web roster hides
                  the column from regular users and so does this row. */}
                {canViewEmployeeDetails && employmentLabel ? (
                  <ProfileInfoRow iconName="job" label="Employment" value={employmentLabel} />
                ) : null}
                {canViewEmployeeDetails && person.firstDay ? (
                  <ProfileInfoRow
                    iconName="calendar"
                    label="First day"
                    value={formatFirstDay(person.firstDay)}
                  />
                ) : null}
                {showCertificationRow ? (
                  <ProfileInfoRow
                    iconName="certification"
                    isLast={!canManageEmployees || (!person.statusChangedAt && !person.statusNote)}
                    label={certificationLabel}
                    value={certificationName}
                  />
                ) : null}
                {canManageEmployees && person.statusChangedAt ? (
                  <ProfileInfoRow
                    iconName="calendar"
                    isLast={!person.statusNote}
                    label="Status updated"
                    value={formatDate(person.statusChangedAt)}
                  />
                ) : null}
                {canManageEmployees && person.statusNote ? (
                  <ProfileInfoRow
                    iconName="document"
                    isLast
                    label="Status note"
                    value={person.statusNote}
                  />
                ) : null}
              </ProfileList>
            </ProfileSection>
          ) : null}

          <ProfileSection>
            <ProfileList>
              {/* The two kinds of department are different facts about a
                  person — where they are scheduled, and what they manage — so
                  they take a row each rather than one merged list. The
                  management row sits directly under its scheduled counterpart
                  instead of in a section of its own, which read as a second
                  Assignments block for anyone who had both. */}
              <ProfileInfoRow
                iconName="organization"
                label={departmentLabel}
                value={scheduledDepartmentNames}
              />
              <ProfileInfoRow
                iconName="focusAreas"
                isLast={!showRolesRow}
                label={focusAreaLabel}
                value={focusAreaNames}
              />
              {showRolesRow ? (
                <ProfileInfoRow iconName="role" isLast label={roleLabel} value={roleNames} />
              ) : null}
            </ProfileList>
          </ProfileSection>

          {canManageEmployees && person.contactNotes ? (
            <ProfileSection title="Internal notes">
              <ProfilePanel>
                <Text style={styles.noteText}>{person.contactNotes}</Text>
              </ProfilePanel>
            </ProfileSection>
          ) : null}

          {/* The management actions end the page, untitled: every button
              names its own action. Full width, one under the other, in web's
              staff-panel order: access first, status last, so granting the
              app is the everyday action and the one that takes them off it
              sits at the very bottom on its own. */}
          {canManageEmployees ? (
            <ProfileActionGroup
              actions={[
                // Sending and resending live on the status card's invitation line.
                ...(!person.userId &&
                person.status !== "removed" &&
                person.email &&
                person.pendingInvitation &&
                !invitationExpired
                  ? [
                      {
                        key: "revoke",
                        disabled: invitationMutation.isPending,
                        label: "Revoke invitation",
                        onPress: () => setInvitationConfirmAction("revoke"),
                        tone: "danger" as const,
                      },
                    ]
                  : []),
                // Only offered to someone who isn't on the grid at all. Anyone
                // with focus areas changes them in the edit panel, where
                // clearing them all is what takes them back off it.
                ...(person.status !== "removed" && !isOnSchedule
                  ? [
                      {
                        key: "schedule",
                        label: "Add to schedule",
                        onPress: () =>
                          router.push({
                            pathname: "/person/[id]/schedule",
                            params: { id: person.id },
                          }),
                      },
                    ]
                  : []),
                // Granting management access to someone with no account sends
                // an invitation, and an invitation needs an address. With no
                // email on file the action stays off the page rather than
                // opening a sheet that can only say so; the editor is where an
                // address gets added. Existing access is still editable and
                // removable whatever the contact details say.
                // Someone who already manages changes it from the Administrative Teams row.
                ...(canManageManagementAccess &&
                person.status !== "removed" &&
                !isSelf &&
                !managesDepartments &&
                person.email
                  ? [
                      {
                        key: "management",
                        label: "Add to an administrative team",
                        onPress: () => setShowManagementAccess(true),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </>
      )}

      <ConfirmationModal
        body="Check the address before saving."
        confirmLabel="Save"
        error={confirmationError}
        loading={updateMutation.isPending}
        onCancel={() => {
          setConfirmationError(null);
          setShowSaveConfirmation(false);
        }}
        onConfirm={confirmSave}
        title={
          draft?.email.trim()
            ? `Change the staff email to ${draft.email.trim()}?`
            : "Change the staff email?"
        }
        visible={showSaveConfirmation}
      />
      {focusAreaQuestion.modal}
      <ConfirmationModal {...guard.confirmationProps} />
      <BottomSheetModal
        debugName="Change status"
        dismissDisabled={statusMutation.isPending}
        hasUnsavedChanges={statusGuard.isDirty}
        header={
          <SheetHeader
            title={
              statusCopy?.title ??
              (statusOpening.focus === "plan" || detailsPicked
                ? isAway
                  ? `Change ${getFullName(person)}'s time away?`
                  : isSuspended
                    ? `Change when ${getFullName(person)}'s suspension ends?`
                    : returnDay
                      ? `Change ${getFullName(person)}'s planned return?`
                      : hasSuspensionPlan
                        ? `Change ${getFullName(person)}'s planned suspension?`
                        : plannedLeave
                          ? `Change ${getFullName(person)}'s last day?`
                          : `Change ${getFullName(person)}'s planned time away?`
                : "Change staff status")
            }
          />
        }
        // The discard prompt rides inside the sheet: iOS refuses a second
        // Modal while this one is up, so as a sibling it never appeared and a
        // dismissal with a reason typed or a status picked went nowhere.
        overlay={<ConfirmationModal presentation="inline" {...statusGuard.confirmationProps} />}
        scrollable
        visible={confirmAction === "status"}
        onDismiss={statusGuard.requestClose}
        footer={
          <>
            {confirmationError ? <InlineError message={confirmationError} /> : null}
            <SheetActions
              primaryAction={
                <Button
                  disabled={
                    !statusChoice &&
                    !awayDetailsChanged &&
                    !planChanged &&
                    !lastDayChanged &&
                    !suspensionEndChanged &&
                    !suspensionPlanChanged &&
                    !returnPlanChanged &&
                    !restoresNow &&
                    !startsNow &&
                    !offboardsNow &&
                    !suspendsNow
                  }
                  label={
                    statusChoice || startsNow || offboardsNow || suspendsNow || restoresNow
                      ? (statusCopy?.label ?? "")
                      : detailsPicked || hasStatusTopFields
                        ? "Save"
                        : "Change status"
                  }
                  loading={statusMutation.isPending}
                  onPress={() => confirmStatusAction()}
                  tone={
                    statusChoice === "archive" ||
                    statusChoice === "suspend" ||
                    offboardsNow ||
                    suspendsNow
                      ? "danger"
                      : statusChoice === "markAway" || startsNow
                        ? "warning"
                        : "primary"
                  }
                />
              }
            />
          </>
        }
      >
        {/* Where they stand is on the page behind the sheet, so the sheet
            starts at what can change (owner, 2026-10-31). */}
        {hasStatusTopFields ? (
          <View
            style={[
              styles.statusTop,
              showChoices && [
                styles.statusTopDivided,
                { borderBottomColor: sheetColors.borderSubtle },
              ],
            ]}
          >
            {isAway && !statusChoice ? awayDetailFields : null}
            {isSuspended && !statusChoice ? suspensionEndField : null}
            {hasSuspensionPlan && !statusChoice && statusOpening.focus !== "status" ? (
              <>
                {startField}
                <ReturnDateField
                  disabled={statusMutation.isPending}
                  emptyLabel="No end date"
                  hint={SUSPENSION_END_HINT}
                  label="Ends"
                  minDate={firstReturnDate}
                  onChange={setSuspensionEnd}
                  value={suspensionEnd}
                />
                <PlanCancelRow
                  copy={cancelPlanCopy}
                  confirming={confirmingPlanCancel}
                  disabled={statusMutation.isPending}
                  onConfirm={() => {
                    setConfirmingPlanCancel(false);
                    return confirmStatusAction("cancelPlannedChange");
                  }}
                  onDismiss={() => setConfirmingPlanCancel(false)}
                  onRequest={() => setConfirmingPlanCancel(true)}
                />
              </>
            ) : null}
            {returnDay && !statusChoice && statusOpening.focus !== "status" ? (
              <>
                {startField}
                <PlanCancelRow
                  copy={cancelPlanCopy}
                  confirming={confirmingPlanCancel}
                  disabled={statusMutation.isPending}
                  onConfirm={() => {
                    setConfirmingPlanCancel(false);
                    return confirmStatusAction("cancelPlannedChange");
                  }}
                  onDismiss={() => setConfirmingPlanCancel(false)}
                  onRequest={() => setConfirmingPlanCancel(true)}
                />
              </>
            ) : null}
            {plannedLeave && !statusChoice && statusOpening.focus !== "status" ? (
              <>
                <ReturnDateField
                  disabled={statusMutation.isPending}
                  emptyLabel="Offboard now"
                  hint="Clear it to offboard them today."
                  label="Last day"
                  maxDate={latestPlannedDay}
                  minDate={orgToday}
                  onChange={setLastDay}
                  value={lastDay}
                />
                <PlanCancelRow
                  copy={cancelPlanCopy}
                  confirming={confirmingPlanCancel}
                  disabled={statusMutation.isPending}
                  onConfirm={() => {
                    setConfirmingPlanCancel(false);
                    return confirmStatusAction("cancelPlannedChange");
                  }}
                  onDismiss={() => setConfirmingPlanCancel(false)}
                  onRequest={() => setConfirmingPlanCancel(true)}
                />
              </>
            ) : null}
            {hasPlan && !statusChoice && statusOpening.focus !== "status" ? (
              <>
                {startField}
                <ReturnDateField
                  disabled={statusMutation.isPending}
                  minDate={firstReturnDate}
                  onChange={setReturnDate}
                  value={returnDate}
                />
                {awayAbsenceChoices}
                <PlanCancelRow
                  copy={cancelPlanCopy}
                  confirming={confirmingPlanCancel}
                  disabled={statusMutation.isPending}
                  onConfirm={() => {
                    setConfirmingPlanCancel(false);
                    return confirmStatusAction("cancelPlannedChange");
                  }}
                  onDismiss={() => setConfirmingPlanCancel(false)}
                  onRequest={() => setConfirmingPlanCancel(true)}
                />
              </>
            ) : null}
          </View>
        ) : null}
        {onlyChoice ? (
          <Text style={styles.statusMessage}>{onlyChoice.outcome}</Text>
        ) : !showChoices ? null : (
          <ProfileChoiceGroup
            items={listItems}
            selection="single"
            selectedIds={statusChoice ? [statusChoice] : detailsPicked ? ["details"] : []}
            onToggle={(id) => {
              if (id === "details") {
                // Their current dates, as Edit time away or Set end date opens with.
                setStatusChoice(null);
                setDetailsPicked(true);
                if (isAway) {
                  setReturnDate(person.awayUntil ?? null);
                  setAwayAbsenceTypeId(person.awayAbsenceTypeId ?? null);
                } else {
                  setSuspensionEnd(person.suspendedUntil ?? null);
                }
                return;
              }
              setDetailsPicked(false);
              setStatusChoice(id);
              // A plan's dates fill these for Edit plan; a new choice starts clear.
              setStartDate(null);
              setSuspensionEnd(null);
            }}
          />
        )}
        {showChoices && detailsPicked && isAway ? awayDetailFields : null}
        {showChoices && detailsPicked && isSuspended ? suspensionEndField : null}
        {statusChoice === "markAway" || statusChoice === "suspend" || statusChoice === "archive" ? (
          <ProfileTextInput
            editable={!statusMutation.isPending}
            accessibilityLabel="Reason"
            autoCapitalize="sentences"
            label="Reason"
            placeholder={
              statusChoice === "archive"
                ? "Optional, e.g. Left the company"
                : statusChoice === "suspend"
                  ? "Optional, e.g. Under review"
                  : "Optional, e.g. Family leave"
            }
            value={inactiveNote}
            onChangeText={setInactiveNote}
          />
        ) : null}
        {statusChoice === "markAway" ? (
          <>
            {startField}
            <ReturnDateField
              disabled={statusMutation.isPending}
              minDate={firstReturnDate}
              onChange={setReturnDate}
              value={returnDate}
            />
            {awayAbsenceChoices}
          </>
        ) : null}
        {statusChoice === "restore" ? startField : null}
        {statusChoice === "suspend" ? (
          <>
            {startField}
            <ReturnDateField
              disabled={statusMutation.isPending}
              emptyLabel="No end date"
              hint={SUSPENSION_END_HINT}
              label="Ends"
              minDate={firstReturnDate}
              onChange={setSuspensionEnd}
              value={suspensionEnd}
            />
          </>
        ) : null}
        {statusChoice === "archive" && canPlanLastDay ? (
          <ReturnDateField
            disabled={statusMutation.isPending}
            emptyLabel="Offboard now"
            hint={LAST_DAY_HINT}
            label="Last day"
            maxDate={latestPlannedDay}
            minDate={orgToday}
            onChange={setLastDay}
            value={lastDay}
          />
        ) : null}
        {statusCopy?.message ? (
          <Text style={styles.statusMessage}>{statusCopy.message}</Text>
        ) : null}
        {statusCopy ? (
          <ConfirmSummaryBox summary={{ title: "Changes", points: statusCopy.points }} />
        ) : null}
        {statusCopy ? (
          <ConfirmSummaryBox summary={{ title: "Stays the same", points: statusCopy.unchanged }} />
        ) : null}
      </BottomSheetModal>
      <ManagementAccessSheet
        managementDepartments={managementDepartments}
        onDismiss={() => setShowManagementAccess(false)}
        person={person}
        visible={showManagementAccess}
      />
      <PersonInviteSheet
        canGrantElevatedRoles={bootstrapQuery.data?.effectiveRole === "super_admin"}
        email={person.email}
        permissionLabels={{ focusAreaLabel, certificationLabel, roleLabel }}
        error={invitationError}
        isPending={invitationMutation.isPending}
        onDismiss={() => {
          setInvitationError(null);
          setShowInviteSheet(false);
        }}
        onSend={(orgRole, adminPermissions) =>
          new Promise<void>((resolve) => {
            invitationMutation.mutate(
              { action: "create", orgRole, adminPermissions },
              { onSettled: () => resolve() },
            );
          })
        }
        personName={fullName}
        visible={showInviteSheet}
      />
      <MoveEmailSheet
        emailError={moveEmailError?.field === "email" ? moveEmailError.message : null}
        error={moveEmailError?.field === "email" ? null : moveEmailError?.message}
        hidden={stepUp.active}
        isPending={moveEmailMutation.isPending}
        onDismiss={() => {
          setMoveEmailError(null);
          setShowMoveEmail(false);
        }}
        onEmailChange={() => setMoveEmailError(null)}
        onMove={moveToNewEmail}
        canMove={canMoveToNewEmail}
        email={person.email ?? ""}
        firstName={person.firstName}
        orgName={bootstrapQuery.data?.currentOrg.name}
        viewerEmail={bootstrapQuery.data?.user?.email}
        visible={showMoveEmail}
      />
      {stepUp.sheet}
      <PermissionsSheet
        error={permissionsError}
        isPending={permissionsMutation.isPending}
        labels={{ focusAreaLabel, certificationLabel, roleLabel }}
        onDismiss={() => {
          setPermissionsError(null);
          setShowPermissions(false);
        }}
        hidden={stepUp.active}
        onSave={async (next) => {
          try {
            return await stepUp.run((actionAccessToken) =>
              permissionsMutation.mutateAsync({
                adminPermissions: next,
                accessToken: actionAccessToken,
              }),
            );
          } catch (error) {
            // Here rather than in the mutation's onError, which also sees the
            // identity check a grant asks for first (F-249).
            setPermissionsError(
              getClientFriendlyErrorMessage(error, "Couldn't save those permissions."),
            );
            void personQuery.refetch();
            return false;
          }
        }}
        personName={fullName}
        stored={person.adminPermissions}
        visible={showPermissions}
      />
      <OrgRoleSheet
        error={orgRoleError}
        isPending={orgRoleMutation.isPending}
        onDismiss={() => {
          setOrgRoleError(null);
          setShowOrgRole(false);
        }}
        hidden={stepUp.active}
        onSubmit={async (orgRole) => {
          try {
            await stepUp.run((actionAccessToken) =>
              orgRoleMutation.mutateAsync({ orgRole, accessToken: actionAccessToken }),
            );
          } catch (error) {
            setOrgRoleError(getClientFriendlyErrorMessage(error, "Couldn't change that role."));
          }
        }}
        subject={getPersonOrgRoleSubject(person)}
        visible={showOrgRole}
      />
      {moveBackCopy ? (
        <ConfirmationModal
          body={moveBackCopy.message}
          confirmLabel={moveBackCopy.confirmLabel}
          confirmTone="primary"
          error={moveBackError}
          loading={moveBackMutation.isPending}
          onCancel={() => {
            setMoveBackError(null);
            setConfirmingMoveBack(false);
          }}
          onConfirm={moveBackToOldEmail}
          summary={{ points: moveBackCopy.points }}
          title={moveBackCopy.title}
          visible={confirmingMoveBack}
        />
      ) : null}
      <ConfirmationModal
        body={invitationConfirmationLead}
        confirmLabel={invitationConfirmationLabel}
        confirmTone={invitationConfirmAction === "revoke" ? "danger" : "primary"}
        error={invitationError}
        loading={invitationMutation.isPending}
        onCancel={() => {
          setInvitationError(null);
          setInvitationConfirmAction(null);
        }}
        onConfirm={confirmInvitationAction}
        title={invitationConfirmationTitle}
        visible={invitationConfirmAction != null}
      />
    </Screen>
  );
}

/**
 * Ends a planned change: a destructive row at the end of the plan's form, as
 * Calendar's Delete Event is (owner, 2026-11-01). It asks once, from the row
 * on iOS and as the system alert elsewhere, saying what the cancel changes,
 * then cancels the plan and closes the sheet. There is no mode to undo: the
 * plan stays as it is until the answer is yes.
 */
function PlanCancelRow({
  copy,
  confirming,
  disabled,
  onConfirm,
  onDismiss,
  onRequest,
}: {
  copy: StatusActionCopy;
  confirming: boolean;
  disabled: boolean;
  onConfirm: () => Promise<void> | undefined;
  onDismiss: () => void;
  onRequest: () => void;
}) {
  const body = [copy.message, ...copy.points, ...copy.unchanged].filter(Boolean).join(" ");
  const keepLabel = copy.label.replace(/^Cancel /, "Keep ");
  return (
    <>
      {/* Its own group, apart from the plan's fields, as Delete Event is. */}
      <View style={planCancelStyles.group}>
        <ProfileList>
          <ProfileListAction
            align="center"
            disabled={disabled}
            isLast
            label={copy.label}
            onPress={onRequest}
            tone="danger"
          />
        </ProfileList>
      </View>
      <ConfirmationModal
        body={body}
        cancelLabel={keepLabel}
        confirmLabel={copy.label}
        confirmTone="danger"
        onCancel={onDismiss}
        onConfirm={() => onConfirm() ?? undefined}
        title={copy.title}
        visible={confirming}
      />
    </>
  );
}

const planCancelStyles = StyleSheet.create({ group: { marginTop: mobileSpace.md } });

function AccountLinkChallengeModal({
  challenge,
  error,
  isPending,
  onCancel,
  onConfirm,
}: {
  challenge: MobileAccountLinkChallenge | null;
  error: string | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const mobileColors = useSheetColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const [displayed, setDisplayed] = useState(challenge);

  useEffect(() => {
    if (challenge) setDisplayed(challenge);
  }, [challenge]);

  if (!displayed) return null;

  const accountName =
    `${displayed.details.accountFirstName} ${displayed.details.accountLastName}`.trim() ||
    "this account";
  const employeeName =
    `${displayed.details.employeeFirstName} ${displayed.details.employeeLastName}`.trim() ||
    "this staff profile";
  const isMismatch = displayed.kind === "name_mismatch";
  const title = isMismatch ? "Name mismatch found" : "Account found";

  return (
    <BottomSheetModal
      dismissDisabled={isPending}
      footer={
        <>
          {error ? <InlineError message={error} /> : null}
          <SheetActions
            primaryAction={
              <Button
                disabled={isPending}
                label={isMismatch ? "Use account name" : "Link existing account"}
                loading={isPending}
                onPress={onConfirm}
              />
            }
          />
        </>
      }
      header={<SheetHeader title={title} />}
      onDismiss={onCancel}
      visible={challenge != null}
    >
      <View style={styles.modalInfoPanel}>
        <Text style={styles.modalInfoText}>
          {isMismatch
            ? "Linking updates the staff profile to the account name."
            : "Link it instead of sending a new invitation."}
        </Text>
      </View>

      <ProfileList>
        <ProfileInfoRow label="Staff profile" value={employeeName} />
        <ProfileInfoRow isLast label="Account name" value={accountName} />
      </ProfileList>
    </BottomSheetModal>
  );
}

function buildLookupMaps(data: MobileBootstrapResponse | undefined) {
  const useCompactLabels = data?.currentOrg?.useCompactRoleCertificationLabels ?? false;
  return {
    focusAreas: new Map((data?.focusAreas ?? []).map((item) => [item.id, item.name])),
    roles: new Map(
      (data?.roles ?? []).map((item) => [
        item.id,
        useCompactLabels ? item.abbr || item.name : item.name,
      ]),
    ),
    certifications: new Map(
      (data?.certifications ?? []).map((item) => [
        item.id,
        useCompactLabels ? item.abbr || item.name : item.name,
      ]),
    ),
  };
}

/** Names in the map's order, which is the order Settings lists them. */
function formatIdList(ids: number[], map: Map<number, string>): string {
  return formatNameList(
    [...map].filter(([id, name]) => ids.includes(id) && Boolean(name)).map(([, name]) => name),
  );
}

function formatNameList(names: string[]): string {
  return names.length > 0 ? names.join(", ") : "None";
}

function EditPanel({
  draft,
  saving,
  focusAreaLabel,
  focusAreas,
  certificationLabel,
  certifications,
  roleLabel,
  roles,
  useCompactRoleCertificationLabels,
  hasManagementAccess,
  hasAccount,
  initialFocusField,
  serverFieldErrors,
  onChange,
  onLockedEmailPress,
}: {
  draft: EditDraft;
  saving: boolean;
  focusAreaLabel: string;
  focusAreas: MobileFocusArea[];
  certificationLabel: string;
  certifications: MobileNamedItem[];
  roleLabel: string;
  hasManagementAccess: boolean;
  hasAccount: boolean;
  /** The contact field the editor opens with the keyboard on. */
  initialFocusField: ContactField | null;
  roles: MobileBootstrapRole[];
  useCompactRoleCertificationLabels: boolean;
  serverFieldErrors: Partial<Record<MobileStaffField, string>>;
  onChange: (draft: EditDraft) => void;
  /** A joined person's email is theirs to change; tapping it says so. */
  onLockedEmailPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const [focusedField, setFocusedField] = useState<
    "firstName" | "lastName" | "phone" | "email" | "contactNotes" | null
  >(null);
  const fieldErrors = getPersonEditFieldErrors(
    draft,
    serverFieldErrors,
    hasManagementAccess,
    focusAreaLabel,
    hasAccount,
  );
  const setField = <K extends keyof EditDraft>(key: K, value: EditDraft[K]) => {
    onChange({ ...draft, [key]: value });
  };
  const assignmentNotices =
    hasManagementAccess && draft.focusAreaIds.length === 0
      ? ["Saving now removes them from the schedule. They'll stay on their administrative teams."]
      : [];
  const toggle = (key: "focusAreaIds" | "roleIds", id: number) => {
    const current = draft[key];
    setField(
      key,
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  return (
    <>
      <ProfileSection>
        <ProfilePanel>
          <ProfileTextInput
            accessibilityLabel="First name"
            autoCapitalize="words"
            editable={!saving}
            error={fieldErrors.firstName}
            focused={focusedField === "firstName"}
            label="First name"
            placeholder="First name"
            value={draft.firstName}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("firstName", value)}
            onFocus={() => setFocusedField("firstName")}
          />
          <ProfileTextInput
            accessibilityLabel="Last name"
            autoCapitalize="words"
            editable={!saving}
            error={fieldErrors.lastName}
            focused={focusedField === "lastName"}
            label="Last name"
            placeholder="Last name"
            value={draft.lastName}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("lastName", value)}
            onFocus={() => setFocusedField("lastName")}
          />
        </ProfilePanel>
      </ProfileSection>

      <ProfileSection>
        <ProfilePanel>
          <ProfileTextInput
            accessibilityLabel="Phone"
            autoFocus={initialFocusField === "phone"}
            editable={!saving}
            error={fieldErrors.phone}
            focused={focusedField === "phone"}
            keyboardType="phone-pad"
            autoComplete="tel"
            label="Phone"
            placeholder="Phone"
            value={draft.phone}
            onBlur={() => {
              setFocusedField(null);
              if (!fieldErrors.phone && draft.phone.trim()) {
                setField("phone", normalizeOptionalUsPhone(draft.phone));
              }
            }}
            onChangeText={(value) => setField("phone", value)}
            onFocus={() => setFocusedField("phone")}
          />
          {hasAccount ? (
            <ProfileLockedField label="Email" value={draft.email} onPress={onLockedEmailPress} />
          ) : (
            <ProfileTextInput
              accessibilityLabel="Email"
              autoCapitalize="none"
              autoFocus={initialFocusField === "email"}
              editable={!saving}
              error={fieldErrors.email}
              focused={focusedField === "email"}
              keyboardType="email-address"
              autoComplete="email"
              autoCorrect={false}
              label="Email"
              placeholder="Email"
              value={draft.email}
              onBlur={() => setFocusedField(null)}
              onChangeText={(value) => setField("email", value)}
              onFocus={() => setFocusedField("email")}
            />
          )}
        </ProfilePanel>
      </ProfileSection>

      <ProfileSection holdsGroups>
        <ProfileChoiceGroup
          items={[
            { id: 0, name: "Full-time" },
            { id: 1, name: "Part-time" },
          ]}
          label="Employment"
          selection="single"
          selectedIds={[draft.employmentType === "part_time" ? 1 : 0]}
          onToggle={(id) => setField("employmentType", id === 1 ? "part_time" : "full_time")}
        />
        <ProfileChoiceGroup
          items={[
            { id: -1, name: "None" },
            ...certifications.map((item) => ({
              id: item.id,
              name: useCompactRoleCertificationLabels ? item.abbr || item.name : item.name,
            })),
          ]}
          label={certificationLabel}
          selection="single"
          selectedIds={draft.certificationId == null ? [-1] : [draft.certificationId]}
          onToggle={(id) => setField("certificationId", id === -1 ? null : id)}
        />
      </ProfileSection>

      <ProfileSection holdsGroups>
        {/* Raised once for the whole section rather than under the chips that
            produced it. Only management users can come off the schedule at
            all - for anyone else an empty set is the group's own validation
            error, which stays where it is. */}
        <SectionNotice messages={assignmentNotices} />
        <ProfileChoiceGroup
          error={fieldErrors.focusAreaIds}
          items={focusAreas.map((item) => ({
            id: item.id,
            name: item.name,
          }))}
          label={focusAreaLabel}
          selectedIds={draft.focusAreaIds}
          onToggle={(id) => toggle("focusAreaIds", id)}
        />
        <ProfileChoiceGroup
          items={roles
            .filter(
              (item) =>
                !isRoleCertificationBlocked({
                  role: item,
                  certificationId: draft.certificationId,
                  selectedRoleIds: draft.roleIds,
                  roleId: item.id,
                }),
            )
            .map((item) => ({
              id: item.id,
              name: useCompactRoleCertificationLabels ? item.abbr || item.name : item.name,
            }))}
          label={roleLabel}
          selectedIds={draft.roleIds}
          onToggle={(id) => toggle("roleIds", id)}
        />
      </ProfileSection>

      <ProfileSection title="Internal notes">
        <ProfilePanel>
          <ProfileTextInput
            accessibilityLabel="Internal notes"
            editable={!saving}
            error={fieldErrors.contactNotes}
            focused={focusedField === "contactNotes"}
            label="Internal notes"
            multiline
            placeholder="Add notes"
            value={draft.contactNotes}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("contactNotes", value)}
            onFocus={() => setFocusedField("contactNotes")}
          />
        </ProfilePanel>
      </ProfileSection>
    </>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    actionsRow: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    actionButton: {
      flex: 1,
    },
    statusTop: {
      gap: mobileSpace.md,
    },
    statusTopDivided: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
      paddingBottom: mobileSpace.lg,
    },
    statusMessage: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    noteText: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    modalInfoPanel: IS_NATIVE_LIST
      ? {
          ...mobileSheetNote(mobileColors),
          borderRadius: mobileRadii.card,
          gap: 8,
          padding: 16,
        }
      : {
          backgroundColor: mobileColors.surfaceSecondary,
          borderColor: mobileColors.borderSubtle,
          borderRadius: mobileRadii.card,
          borderWidth: 1,
          gap: 8,
          padding: 16,
        },
    modalInfoText: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
