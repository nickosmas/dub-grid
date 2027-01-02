import type { NamedItem } from "@/types";
import { pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import { SpanTabs } from "@/components/ui/span-tabs";
import { withArticle } from "../job-placement-summary";
import { EditorSection, SelectAllButton } from "./EditorSection";
import { toggleId, type JobFormState } from "./job-form";

function CheckList({
  label,
  items,
  selectedIds,
  disabled,
  emptyText,
  onChange,
}: {
  label: string;
  items: readonly NamedItem[];
  selectedIds: readonly number[];
  disabled: boolean;
  emptyText: string;
  onChange: (ids: number[]) => void;
}) {
  const chosen = items.filter((item) => selectedIds.includes(item.id)).length;
  const allSelected = items.length > 0 && chosen === items.length;
  return (
    <div className="dg-job-checks">
      <div className="dg-job-list-head dg-job-list-head--apart">
        <span className="dg-editor-field-label">
          {label}
          {items.length > 0 ? (
            <span className="dg-job-count">{` ${chosen} of ${items.length}`}</span>
          ) : null}
        </span>
        {items.length > 0 && !disabled ? (
          <SelectAllButton
            allSelected={allSelected}
            noun={pluralLabelNoun(label)}
            onClick={() => onChange(allSelected ? [] : items.map((item) => item.id))}
          />
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="dg-job-note">{emptyText}</p>
      ) : (
        <div role="group" aria-label={label} className="dg-job-check-box">
          {items.map((item) => (
            <label key={item.id} className="dg-job-check">
              <input
                type="checkbox"
                className="dg-checkbox"
                checked={selectedIds.includes(item.id)}
                disabled={disabled}
                onChange={() => onChange(toggleId(selectedIds, item.id))}
              />
              <span className="min-w-0">{item.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Who can work a job: the roles and certifications that qualify someone, and whether one is enough. */
export function WhoSection({
  form,
  onChange,
  roles,
  certifications,
  roleLabel,
  certificationLabel,
  summary,
  disabled,
}: {
  form: JobFormState;
  onChange: (update: (form: JobFormState) => JobFormState) => void;
  roles: readonly NamedItem[];
  certifications: readonly NamedItem[];
  roleLabel: string;
  certificationLabel: string;
  summary: string;
  disabled: boolean;
}) {
  const roleNouns = pluralLabelNoun(roleLabel);
  const certificationNouns = pluralLabelNoun(certificationLabel);
  const aRole = withArticle(singularLabelNoun(roleLabel));
  const aCertification = withArticle(singularLabelNoun(certificationLabel));
  // The rule does nothing until both lists ask for something.
  const ruleApplies = form.eligibleRoleIds.length > 0 && form.requiredCertificationIds.length > 0;

  return (
    <EditorSection
      title="Who can work it"
      help="Check nothing to let anyone work it."
      summary={summary}
    >
      <div className="dg-job-who">
        <CheckList
          label={roleLabel}
          items={roles}
          selectedIds={form.eligibleRoleIds}
          disabled={disabled}
          emptyText={`No ${roleNouns} can limit jobs yet.`}
          onChange={(eligibleRoleIds) => onChange((prev) => ({ ...prev, eligibleRoleIds }))}
        />
        <CheckList
          label={certificationLabel}
          items={certifications}
          selectedIds={form.requiredCertificationIds}
          disabled={disabled}
          emptyText={`No ${certificationNouns} exist yet.`}
          onChange={(requiredCertificationIds) =>
            onChange((prev) => ({ ...prev, requiredCertificationIds }))
          }
        />
        <div className="dg-job-need">
          <span className="dg-job-need-label">Staff need</span>
          <SpanTabs
            aria-label="Staff need"
            className="dg-job-need-choices"
            value={form.eligibilityMode}
            onChange={(eligibilityMode) => onChange((prev) => ({ ...prev, eligibilityMode }))}
            items={[
              {
                value: "or",
                label: `${aRole.charAt(0).toUpperCase()}${aRole.slice(1)} or ${aCertification}`,
                disabled: disabled || !ruleApplies,
              },
              {
                value: "and",
                label: `${aRole.charAt(0).toUpperCase()}${aRole.slice(1)} and ${aCertification}`,
                disabled: disabled || !ruleApplies,
              },
            ]}
          />
          <span aria-live="polite" className="dg-job-note">
            {!ruleApplies
              ? `Available once you choose ${roleNouns} and ${certificationNouns}.`
              : form.eligibilityMode === "and"
                ? "At least one checked in each list."
                : "At least one checked in either list."}
          </span>
        </div>
      </div>
    </EditorSection>
  );
}
