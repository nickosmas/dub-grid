"use client";

import { changeFailedMessage } from "@/lib/organization-view-cookie";
import React, { useEffect, useState, useCallback, useRef } from "react";
import { Organization } from "@/types";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import { useMediaQuery, MOBILE } from "@/hooks";
import { getLineTextError, normalizeLineText } from "@/lib/form-validation";
import { SectionCard, labelStyle } from "./shared";
import { UnsavedChangesBar } from "@/components/ui/UnsavedChangesBar";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { useRegisterWizardEditor, useWizardMode } from "@/components/onboarding/WizardModeContext";
import {
  changedElsewhereMessage,
  DEFAULT_ORGANIZATION_LABELS,
  organizationLabelHint,
} from "@dubgrid/domain";

export default function OrganizationLabels({
  organization,
  onSave,
  readOnly = false,
}: {
  organization: Organization;
  onSave: (o: Organization) => void;
  readOnly?: boolean;
}) {
  const isMobile = useMediaQuery(MOBILE);
  const isWizardMode = useWizardMode();
  const buildForm = useCallback(
    () => ({
      focusAreaLabel: organization.focusAreaLabel,
      certificationLabel: organization.certificationLabel,
      roleLabel: organization.roleLabel,
    }),
    [organization.focusAreaLabel, organization.certificationLabel, organization.roleLabel],
  );
  const [form, setForm] = useState(buildForm);
  // Only a changed label resets the form, as someone else saving here does;
  // left alone, the next Save would quietly put the old labels back.
  useEffect(() => {
    setForm(buildForm());
  }, [buildForm]);
  const [saving, setSaving] = useState(false);
  const fieldErrors = {
    focusAreaLabel:
      form.focusAreaLabel.trim().length > 0
        ? getLineTextError(form.focusAreaLabel, {
            label: "Schedule area label",
            maxLength: 50,
            required: true,
            disallowUrl: true,
          })
        : null,
    certificationLabel:
      form.certificationLabel.trim().length > 0
        ? getLineTextError(form.certificationLabel, {
            label: "Certification label",
            maxLength: 50,
            required: true,
            disallowUrl: true,
          })
        : null,
    roleLabel:
      form.roleLabel.trim().length > 0
        ? getLineTextError(form.roleLabel, {
            label: "Role label",
            maxLength: 50,
            required: true,
            disallowUrl: true,
          })
        : null,
  } as const;
  const hasFieldErrors = Object.values(fieldErrors).some(Boolean);

  const isModified =
    form.focusAreaLabel !== organization.focusAreaLabel ||
    form.certificationLabel !== organization.certificationLabel ||
    form.roleLabel !== organization.roleLabel;

  // Covers both the sidebar click and the tab close; the provider owns the
  // `beforeunload` this panel used to register for itself.
  // The Unsaved changes bar asks outside the wizard; in it, this one does.
  useNavigationGuard("organization-labels", { isDirty: () => isModified }, isWizardMode);

  const lastSaveErrorRef = useRef<unknown>(null);

  const handleSave = useCallback(async (): Promise<boolean> => {
    lastSaveErrorRef.current = null;
    if (hasFieldErrors) {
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
      const updated: Organization = {
        ...organization,
        focusAreaLabel: form.focusAreaLabel.trim()
          ? normalizeLineText(form.focusAreaLabel, {
              label: "Schedule area label",
              maxLength: 50,
              required: true,
              disallowUrl: true,
            })
          : DEFAULT_ORGANIZATION_LABELS.focusArea,
        certificationLabel: form.certificationLabel.trim()
          ? normalizeLineText(form.certificationLabel, {
              label: "Certification label",
              maxLength: 50,
              required: true,
              disallowUrl: true,
            })
          : DEFAULT_ORGANIZATION_LABELS.certification,
        roleLabel: form.roleLabel.trim()
          ? normalizeLineText(form.roleLabel, {
              label: "Role label",
              maxLength: 50,
              required: true,
              disallowUrl: true,
            })
          : DEFAULT_ORGANIZATION_LABELS.role,
      };
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: organization,
        input: {
          orgId: organization.id,
          expectedUpdatedAt: organization.updatedAt,
          focusAreaLabel: updated.focusAreaLabel,
          certificationLabel: updated.certificationLabel,
          roleLabel: updated.roleLabel,
        },
      });
      onSave(result.organization);
      if (result.status === "changed_elsewhere") {
        setForm({
          focusAreaLabel: result.organization.focusAreaLabel,
          certificationLabel: result.organization.certificationLabel,
          roleLabel: result.organization.roleLabel,
        });
        toast.info("Labels were refreshed to the latest saved values.");
        return false;
      }
      toast.success("Labels saved");
      return true;
    } catch (err) {
      lastSaveErrorRef.current = err;
      toast.error(changeFailedMessage("Couldn't save your labels. Try again."));
      Sentry.captureException(err);
      return false;
    } finally {
      setSaving(false);
    }
  }, [form, hasFieldErrors, organization, onSave]);

  const handleDiscard = useCallback(() => {
    setForm(buildForm());
  }, [buildForm]);

  useRegisterWizardEditor(
    "organization-labels",
    {
      isDirty: () => isModified,
      hasErrors: () => hasFieldErrors,
      save: async () => {
        await handleSave();
        if (lastSaveErrorRef.current) throw lastSaveErrorRef.current;
      },
    },
    isWizardMode && !readOnly,
  );

  return (
    <SectionCard
      saveBar={
        readOnly || isWizardMode ? null : (
          <UnsavedChangesBar
            dirty={isModified}
            saving={saving}
            saveDisabled={hasFieldErrors}
            onDiscard={handleDiscard}
            onSave={() => void handleSave()}
            leaveSave={handleSave}
          />
        )
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
            gap: 16,
          }}
        >
          <div>
            <label htmlFor="organization-focusAreaLabel" style={labelStyle}>
              Schedule areas label
            </label>
            <input
              id="organization-focusAreaLabel"
              value={form.focusAreaLabel}
              onChange={(e) => setForm((p) => ({ ...p, focusAreaLabel: e.target.value }))}
              placeholder={DEFAULT_ORGANIZATION_LABELS.focusArea}
              maxLength={30}
              className="dg-input"
              readOnly={readOnly}
              style={
                fieldErrors.focusAreaLabel ? { borderColor: "var(--dg-color-danger)" } : undefined
              }
            />
            {fieldErrors.focusAreaLabel ? (
              <p
                role="alert"
                style={{
                  fontSize: "var(--dg-fs-footnote)",
                  color: "var(--dg-color-danger-text)",
                  margin: "4px 0 0",
                }}
              >
                {fieldErrors.focusAreaLabel}
              </p>
            ) : null}
            <p
              style={{
                fontSize: "var(--dg-fs-footnote)",
                color: "var(--dg-color-text-muted)",
                margin: "4px 0 0",
              }}
            >
              {organizationLabelHint("focusArea")}
            </p>
          </div>
          <div>
            <label htmlFor="organization-certificationLabel" style={labelStyle}>
              Certifications label
            </label>
            <input
              id="organization-certificationLabel"
              value={form.certificationLabel}
              onChange={(e) => setForm((p) => ({ ...p, certificationLabel: e.target.value }))}
              placeholder={DEFAULT_ORGANIZATION_LABELS.certification}
              maxLength={30}
              className="dg-input"
              readOnly={readOnly}
              style={
                fieldErrors.certificationLabel
                  ? { borderColor: "var(--dg-color-danger)" }
                  : undefined
              }
            />
            {fieldErrors.certificationLabel ? (
              <p
                role="alert"
                style={{
                  fontSize: "var(--dg-fs-footnote)",
                  color: "var(--dg-color-danger-text)",
                  margin: "4px 0 0",
                }}
              >
                {fieldErrors.certificationLabel}
              </p>
            ) : null}
            <p
              style={{
                fontSize: "var(--dg-fs-footnote)",
                color: "var(--dg-color-text-muted)",
                margin: "4px 0 0",
              }}
            >
              {organizationLabelHint("certification")}
            </p>
          </div>
          <div>
            <label htmlFor="organization-roleLabel" style={labelStyle}>
              Roles label
            </label>
            <input
              id="organization-roleLabel"
              value={form.roleLabel}
              onChange={(e) => setForm((p) => ({ ...p, roleLabel: e.target.value }))}
              placeholder={DEFAULT_ORGANIZATION_LABELS.role}
              maxLength={30}
              className="dg-input"
              readOnly={readOnly}
              style={fieldErrors.roleLabel ? { borderColor: "var(--dg-color-danger)" } : undefined}
            />
            {fieldErrors.roleLabel ? (
              <p
                role="alert"
                style={{
                  fontSize: "var(--dg-fs-footnote)",
                  color: "var(--dg-color-danger-text)",
                  margin: "4px 0 0",
                }}
              >
                {fieldErrors.roleLabel}
              </p>
            ) : null}
            <p
              style={{
                fontSize: "var(--dg-fs-footnote)",
                color: "var(--dg-color-text-muted)",
                margin: "4px 0 0",
              }}
            >
              {organizationLabelHint("role")}
            </p>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
