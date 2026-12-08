import type { RequestFilters, ShiftRequestType } from "@dubgrid/domain";
import {
  FilterSheet,
  SelectionRow,
  SelectionSection,
} from "../../../shared/components/FilterSheet";
import type { SeeAllChoice, SeeAllView } from "../lib/see-all";

function toggle<K>(list: readonly K[] | undefined, key: K): K[] {
  const current = list ?? [];
  return current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
}

/**
 * A See all page's filters: Type, focus areas and Staff, any number ticked in
 * each. A filter with a single choice says nothing, so it shows only once
 * there are two to pick between, or one is already ticked.
 */
export function RequestFilterSheet({
  visible,
  view,
  filters,
  focusAreaTitle,
  onChange,
  onClose,
}: {
  visible: boolean;
  view: SeeAllView;
  filters: RequestFilters;
  focusAreaTitle: string;
  onChange: (filters: RequestFilters) => void;
  onClose: () => void;
}) {
  const section = <K,>(
    label: string,
    options: SeeAllChoice<K>[],
    selected: readonly K[] | undefined,
    apply: (next: K[]) => RequestFilters,
  ) =>
    options.length > 1 || (selected?.length ?? 0) > 0 ? (
      <SelectionSection label={label}>
        {options.map((option) => (
          <SelectionRow
            key={String(option.key)}
            detail={String(option.count)}
            label={option.label}
            multiple
            selected={selected?.includes(option.key) ?? false}
            onPress={() => onChange(apply(toggle(selected, option.key)))}
          />
        ))}
      </SelectionSection>
    ) : null;
  const activeCount = [filters.types, filters.focusAreaIds, filters.people].filter(
    (list) => list?.length,
  ).length;

  return (
    <FilterSheet
      clearDisabled={activeCount === 0}
      title="Filter"
      visible={visible}
      onClearAll={() => onChange({ search: filters.search })}
      onDismiss={onClose}
      onDone={onClose}
    >
      {section<ShiftRequestType>("Type", view.types, filters.types, (types) => ({
        ...filters,
        types,
      }))}
      {section<number>(focusAreaTitle, view.focusAreas, filters.focusAreaIds, (focusAreaIds) => ({
        ...filters,
        focusAreaIds,
      }))}
      {section<string>("Staff", view.people, filters.people, (people) => ({
        ...filters,
        people,
      }))}
    </FilterSheet>
  );
}
