import type { Department, FocusArea, ShiftCategory } from "@/types";
import { capitalizeFirst, pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";
import { SelectableTag } from "@/components/ui/selectable-tag";
import { describePlaces } from "../job-placement-summary";
import { EditorSection, SelectAllButton } from "./EditorSection";
import { toggleId, withPlacement, type JobFormState } from "./job-form";

function PlaceTags({
  label,
  places,
  selectedIds,
  disabled,
  onChange,
}: {
  label: string;
  places: readonly { id: number; name: string }[];
  selectedIds: readonly number[];
  disabled: boolean;
  onChange: (ids: number[]) => void;
}) {
  const allSelected = places.every((place) => selectedIds.includes(place.id));
  return (
    <div>
      <div className="dg-job-list-head">
        <span className="dg-editor-field-label">{label}</span>
        {disabled ? null : (
          <SelectAllButton
            allSelected={allSelected}
            noun={pluralLabelNoun(label)}
            onClick={() => onChange(allSelected ? [] : places.map((place) => place.id))}
          />
        )}
      </div>
      <div role="group" aria-label={label} className="dg-job-tags">
        {places.map((place) => (
          <SelectableTag
            key={place.id}
            selected={selectedIds.includes(place.id)}
            disabled={disabled}
            onClick={() => onChange(toggleId(selectedIds, place.id))}
          >
            {place.name}
          </SelectableTag>
        ))}
      </div>
    </div>
  );
}

/** Where a job is worked: its departments, then the schedule areas in them. */
export function WhereSection({
  form,
  onChange,
  departments,
  focusAreas,
  shifts,
  departmentLabel,
  focusAreaLabel,
  disabled,
}: {
  form: JobFormState;
  onChange: (update: (form: JobFormState) => JobFormState) => void;
  departments: readonly Department[];
  /** Every active area, whichever department it is in. */
  focusAreas: readonly FocusArea[];
  shifts: readonly ShiftCategory[];
  departmentLabel: string;
  focusAreaLabel: string;
  disabled: boolean;
}) {
  const departmentNouns = pluralLabelNoun(departmentLabel);
  const areaNouns = pluralLabelNoun(focusAreaLabel);
  const areasInReach = focusAreas.filter(
    (area) => area.departmentId != null && form.departmentIds.includes(area.departmentId),
  );
  const chosenAreas = areasInReach.filter((area) => form.focusAreaIds.includes(area.id));
  const onlyAreaOf = (departmentId: number) => {
    const areas = focusAreas.filter((area) => area.departmentId === departmentId);
    return areas.length === 1 ? areas[0].id : null;
  };
  // A department with one area is that area, so choosing it says enough.
  const impliedAreaIds = form.departmentIds
    .map(onlyAreaOf)
    .filter((id): id is number => id !== null && form.focusAreaIds.includes(id));
  const areasToChoose = areasInReach.filter((area) => !impliedAreaIds.includes(area.id));
  const place = (next: Partial<Pick<JobFormState, "departmentIds" | "focusAreaIds">>) =>
    onChange((prev) =>
      withPlacement(
        prev,
        { departmentIds: prev.departmentIds, focusAreaIds: prev.focusAreaIds, ...next },
        focusAreas,
        shifts,
      ),
    );

  return (
    <EditorSection
      title="Where it is worked"
      help={`Choose the ${departmentNouns}, then the ${areaNouns} in them.`}
      summary={describePlaces(chosenAreas) || `No ${areaNouns} chosen`}
    >
      <div className="dg-job-places">
        {departments.length === 0 ? (
          <p className="dg-job-note">{`No ${departmentNouns} exist yet.`}</p>
        ) : (
          <PlaceTags
            label={capitalizeFirst(departmentLabel)}
            places={departments}
            selectedIds={form.departmentIds}
            disabled={disabled}
            onChange={(departmentIds) =>
              place({
                departmentIds,
                focusAreaIds: [
                  ...form.focusAreaIds,
                  ...departmentIds
                    .filter((id) => !form.departmentIds.includes(id))
                    .map(onlyAreaOf)
                    .filter((id): id is number => id !== null && !form.focusAreaIds.includes(id)),
                ],
              })
            }
          />
        )}
        {departments.length === 0 ? null : form.departmentIds.length === 0 ? (
          <p className="dg-job-note">
            {`Choose ${withArticle(singularLabelNoun(departmentLabel))} to see its ${areaNouns}.`}
          </p>
        ) : areasInReach.length === 0 ? (
          <p className="dg-job-note">
            {`No ${areaNouns} exist in the chosen ${departmentNouns} yet.`}
          </p>
        ) : areasToChoose.length === 0 ? null : (
          <PlaceTags
            label={focusAreaLabel}
            places={areasToChoose}
            selectedIds={form.focusAreaIds.filter((id) => !impliedAreaIds.includes(id))}
            disabled={disabled}
            onChange={(focusAreaIds) =>
              place({ focusAreaIds: [...impliedAreaIds, ...focusAreaIds] })
            }
          />
        )}
      </div>
    </EditorSection>
  );
}
