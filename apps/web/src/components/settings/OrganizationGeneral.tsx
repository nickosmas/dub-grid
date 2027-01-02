"use client";

import { changeFailedMessage } from "@/lib/organization-view-cookie";
import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { Organization } from "@/types";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import { useMediaQuery, MOBILE, useEmployeeCount } from "@/hooks";
import { SectionCard, labelStyle } from "./shared";
import { UnsavedChangesBar } from "@/components/ui/UnsavedChangesBar";
import OrganizationLocationFields from "@/components/organization/OrganizationLocationFields";
import OrganizationChangeReviewModal from "@/components/organization/OrganizationChangeReviewModal";
import {
  getOrganizationAddressFields,
  withComposedOrganizationAddress,
} from "@/lib/organization-profile";
import {
  buildOrganizationSettingsChanges,
  pickOrganizationSettings,
} from "@/lib/organization-settings";
import {
  getLineTextError,
  getOptionalUsPhoneFieldError,
  normalizeLineText,
} from "@/lib/form-validation";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { useRegisterWizardEditor, useWizardMode } from "@/components/onboarding/WizardModeContext";
import { changedElsewhereMessage } from "@dubgrid/domain";

export default function OrganizationGeneral({
  organization,
  onSave,
}: {
  organization: Organization;
  onSave: (o: Organization) => void;
}) {
  const isWizardMode = useWizardMode();
  const isMobile = useMediaQuery(MOBILE);
  const { employeeCount, loading: employeeCountLoading } = useEmployeeCount(organization.id);
  const buildForm = useCallback(
    (source: Organization = organization) => ({
      name: source.name,
      phone: source.phone,
      timezone: source.timezone ?? "",
      ...getOrganizationAddressFields(source),
    }),
    [organization],
  );
  const [form, setForm] = useState(() => buildForm());
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  // Someone else's save brings in the fields they changed; what is being typed
  // in the others stays.
  const savedForm = useRef(form);
  useEffect(() => {
    const before = savedForm.current;
    const now = buildForm();
    savedForm.current = now;
    const changed = (Object.keys(now) as (keyof typeof now)[]).filter(
      (key) => now[key] !== before[key],
    );
    if (changed.length > 0) {
      setForm((current) => ({
        ...current,
        ...Object.fromEntries(changed.map((key) => [key, now[key]])),
      }));
    }
  }, [buildForm]);

  const nextOrganization = useMemo<Organization>(
    () => ({
      ...organization,
      name: form.name.trim(),
      phone: form.phone.trim(),
      ...withComposedOrganizationAddress({
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        addressCity: form.addressCity.trim(),
        addressState: form.addressState.trim(),
        addressPostalCode: form.addressPostalCode.trim(),
        addressCountry: form.addressCountry.trim(),
      }),
      timezone: form.timezone || null,
    }),
    [form, organization],
  );

  const changes = useMemo(
    () =>
      buildOrganizationSettingsChanges(
        pickOrganizationSettings(organization),
        pickOrganizationSettings(nextOrganization),
      ),
    [organization, nextOrganization],
  );

  const isModified = changes.length > 0;
  // A new name or time zone reaches everyone, so those are read over first.
  const needsReview = changes.some((change) => change.key === "name" || change.key === "timezone");
  const nameError = getLineTextError(form.name, {
    label: "Organization name",
    maxLength: 60,
    required: true,
  });
  const phoneError = getOptionalUsPhoneFieldError(form.phone);
  const hasValidationErrors = Boolean(nameError || phoneError);

  // Covers both the sidebar click and the tab close; the provider owns the
  // `beforeunload` this panel used to register for itself.
  // The Unsaved changes bar asks outside the wizard; in it, this one does.
  useNavigationGuard("organization-general", { isDirty: () => isModified }, isWizardMode);

  // Tracks whether the most recent handleSave call completed successfully.
  // Wizard mode reads this after `save()` returns to decide whether to advance.
  const lastSaveErrorRef = useRef<unknown>(null);

  const handleSave = useCallback(async (): Promise<boolean> => {
    lastSaveErrorRef.current = null;
    if (nameError || phoneError) {
      lastSaveErrorRef.current = new Error("Validation errors prevent save.");
      return false;
    }
    if (!organization.updatedAt) {
      lastSaveErrorRef.current = new Error(changedElsewhereMessage("these settings"));
      toast.error(changedElsewhereMessage("these settings"));
      return false;
    }
    setSaving(true);
    try {
      const normalizedName = normalizeLineText(form.name, {
        label: "Organization name",
        maxLength: 60,
        required: true,
      });
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: organization,
        input: {
          orgId: organization.id,
          expectedUpdatedAt: organization.updatedAt,
          name: normalizedName,
          phone: nextOrganization.phone,
          addressLine1: nextOrganization.addressLine1,
          addressLine2: nextOrganization.addressLine2,
          addressCity: nextOrganization.addressCity,
          addressState: nextOrganization.addressState,
          addressPostalCode: nextOrganization.addressPostalCode,
          addressCountry: nextOrganization.addressCountry,
          timezone: nextOrganization.timezone ?? "",
        },
      });
      onSave(result.organization);
      if (result.status === "changed_elsewhere") {
        setForm(buildForm(result.organization));
        setReviewOpen(false);
        toast.info("Organization details were refreshed to the latest saved values.");
        return false;
      }
      setReviewOpen(false);
      toast.success("Settings saved");
      return true;
    } catch (err) {
      lastSaveErrorRef.current = err;
      toast.error(changeFailedMessage("Couldn't save those settings. Try again."));
      Sentry.captureException(err);
      return false;
    } finally {
      setSaving(false);
    }
  }, [
    buildForm,
    form.name,
    nameError,
    nextOrganization,
    onSave,
    organization.id,
    organization.updatedAt,
    phoneError,
  ]);

  const requestSave = useCallback(() => {
    if (!isModified || saving || hasValidationErrors) return;
    if (needsReview) setReviewOpen(true);
    else return handleSave();
  }, [handleSave, hasValidationErrors, isModified, needsReview, saving]);

  // Wizard mode: expose save() so the wizard's Continue button can save this
  // section without the user clicking Review and save first. The review modal
  // is bypassed during onboarding — there's no production data to protect yet.
  useRegisterWizardEditor(
    "organization-general",
    {
      isDirty: () => isModified,
      hasErrors: () => hasValidationErrors,
      save: async () => {
        await handleSave();
        if (lastSaveErrorRef.current) throw lastSaveErrorRef.current;
      },
    },
    isWizardMode,
  );

  const handleDiscard = useCallback(() => {
    setReviewOpen(false);
    setForm(buildForm());
  }, [buildForm]);

  return (
    <SectionCard
      saveBar={
        isWizardMode ? null : (
          <UnsavedChangesBar
            dirty={isModified}
            saveLabel={needsReview ? "Review and save" : "Save"}
            saving={saving}
            saveDisabled={hasValidationErrors}
            onDiscard={handleDiscard}
            onSave={requestSave}
            leaveSave={needsReview ? undefined : handleSave}
          />
        )
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <OrganizationLocationFields
          value={form}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          phoneError={phoneError}
          employeeCount={employeeCount}
          employeeCountLoading={employeeCountLoading}
          gridTemplateColumns={isMobile ? "minmax(0, 1fr)" : "1fr 1fr"}
        >
          <div>
            <label htmlFor="organization-name" style={labelStyle}>
              Organization name
            </label>
            <input
              id="organization-name"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              maxLength={60}
              className="dg-input"
            />
            {nameError ? (
              <p
                role="alert"
                style={{
                  margin: "6px 0 0",
                  fontSize: "var(--dg-fs-footnote)",
                  color: "var(--dg-color-danger-text)",
                }}
              >
                {nameError}
              </p>
            ) : null}
          </div>
        </OrganizationLocationFields>

        {reviewOpen ? (
          <OrganizationChangeReviewModal
            changes={changes}
            saving={saving}
            onCancel={() => {
              if (!saving) setReviewOpen(false);
            }}
            onConfirm={() => handleSave()}
          />
        ) : null}
      </div>
    </SectionCard>
  );
}
