import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { TextInput as NativeTextInput } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { AvatarTone } from "@dubgrid/design-tokens";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { Text } from "../../../shared/components/Text";
import { TextInput } from "../../../shared/components/TextInput";
import { Button, type ButtonTone } from "../../../shared/components/Button";
import { AppSwitch } from "../../../shared/components/AppSwitch";
import { AccessInsignia } from "../../../shared/components/AccessInsignia";
import { SelectionCheck } from "../../../shared/components/SelectionCheck";
import { SelectionCheckbox } from "../../../shared/components/SelectionCheckbox";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { getNameInitials } from "../../../shared/lib/name-initials";
import { Pressable } from "../../../shared/components/Pressable";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useIsMeasuringSheet } from "../../../shared/components/BottomSheetModal";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileListRow,
  mobileAvatarText,
  MAX_FONT_SCALE,
  mobileElevation,
  mobileInputText,
  mobileRadii,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
  mobileSpacing,
} from "../../../shared/theme/tokens";
import { useCardSurface } from "../../../shared/theme/useCardSurface";
import { AppIcon } from "../../../shared/components/AppIcon";
import type { AppIconName } from "../../../shared/components/app-icons";
import { isProviderLogo, ProviderLogo, type ProviderLogoName } from "./ProviderLogo";

/** A row's icon: the phone's own symbol, or a calendar provider's logo. */
type RowIconName = AppIconName | ProviderLogoName;

const PROFILE_ROW_PADDING = 16;

/** A quick action's circle, which the skeleton draws too. */
export const QUICK_ACTION_SIZE = 58;
const QUICK_ACTION_HIT_SLOP = { bottom: 32, left: 8, right: 8, top: 4 };

export function getProfileInitials(name: string, fallback = "DG") {
  return name.trim() ? getNameInitials(name) : fallback;
}

export function formatProfileValue(value: string | null | undefined) {
  return value && value.trim() ? value : "Not set";
}

/**
 * How the hero arranges its identity block.
 *
 * `row` is the compact heading a settings-style page wants: avatar left, name
 * and subtitle beside it. `center` stacks them under a larger avatar, which is
 * the shape a page whose whole subject *is* a person wants — the profile and
 * both person detail screens. Held in context rather than passed down so
 * `ProfileHeroMeta` can follow the alignment without every caller repeating it.
 */
export type ProfileHeroAlign = "row" | "center";

const ProfileHeroAlignContext = createContext<ProfileHeroAlign>("row");

export function ProfileHero({
  align = "row",
  initials,
  title,
  subtitle,
  orgRole,
  avatarTone,
  titleAdornment,
  style,
  children,
}: {
  align?: ProfileHeroAlign;
  /** Omit along with the rest of the identity block to leave only the meta grid. */
  initials?: string;
  /**
   * Omit where the route's native header already carries it. A `row` hero on a
   * large-title route does, since iOS renders that title as the page's own
   * heading; a `center` hero is the heading, so its route takes a plain, static
   * title instead and the name is printed here once.
   */
  title?: string;
  subtitle?: string;
  /**
   * The access insignia beside the name: the crown or star is the whole of
   * how a hero states the tier. A pill under the name used to spell it out
   * as well, User included, and read as a second heading. Plain users and
   * members with no account get none.
   */
  orgRole?: string | null;
  /** The person's own color; without one the avatar is the brand's. */
  avatarTone?: AvatarTone;
  /** Drawn right after the name, such as the status icon. */
  titleAdornment?: ReactNode;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const isCentered = align === "center";

  // A screen whose native header already names it may want none of the
  // identity block at all, leaving the meta grid as the whole hero. Rendering
  // the row anyway would leave its gap above the grid.
  const hasIdentity = Boolean(initials || title || subtitle);

  return (
    <ProfileHeroAlignContext.Provider value={align}>
      <View style={[styles.hero, style]}>
        {hasIdentity ? (
          <View style={[styles.heroTop, isCentered && styles.heroTopCentered]}>
            {initials ? (
              <View style={[styles.avatar, isCentered && styles.avatarLarge]}>
                {avatarTone ? <AvatarFill size={isCentered ? 96 : 64} tone={avatarTone} /> : null}
                <Text
                  fit="fixed"
                  style={[
                    styles.avatarText,
                    isCentered && styles.avatarTextLarge,
                    avatarTone && { color: avatarTone.textColor },
                  ]}
                >
                  {initials}
                </Text>
              </View>
            ) : null}
            <View style={[styles.heroCopy, isCentered && styles.heroCopyCentered]}>
              {title ? (
                <View style={[styles.heroTitleRow, isCentered && styles.heroTitleRowCentered]}>
                  <Text style={[styles.heroTitle, isCentered && styles.heroTitleCentered]}>
                    {title}
                  </Text>
                  {titleAdornment}
                  <AccessInsignia orgRole={orgRole} size={isCentered ? "lg" : "sm"} />
                </View>
              ) : null}
              {subtitle ? (
                <Text style={[styles.heroSubtitle, isCentered && styles.heroSubtitleCentered]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
        {children ? (
          <View style={[styles.heroDetail, isCentered && styles.heroDetailCentered]}>
            {children}
          </View>
        ) : null}
      </View>
    </ProfileHeroAlignContext.Provider>
  );
}

export function ProfileHeroMeta({ label, value }: { label: string; value: string }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const isCentered = useContext(ProfileHeroAlignContext) === "center";

  return (
    <View style={[styles.heroMetaItem, isCentered && styles.heroMetaItemCentered]}>
      <Text style={[styles.heroMetaLabel, isCentered && styles.heroMetaTextCentered]}>{label}</Text>
      <Text style={[styles.heroMetaValue, isCentered && styles.heroMetaTextCentered]}>{value}</Text>
    </View>
  );
}

export function ProfileSection({
  title,
  description,
  footnote,
  holdsGroups = false,
  children,
  style,
}: {
  title?: string;
  description?: string;
  /** A quiet line under the card, for what its rows leave unsaid. */
  footnote?: string;
  /** Holds several labelled choice groups, each headed and spaced like a section of its own. */
  holdsGroups?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={[styles.section, holdsGroups && IS_NATIVE_LIST && styles.sectionOfGroups, style]}>
      {title ? (
        <Text style={[styles.sectionTitle, IS_NATIVE_LIST && styles.sectionTitleIos]}>{title}</Text>
      ) : null}
      {description ? <Text style={styles.sectionDescription}>{description}</Text> : null}
      {children}
      {footnote ? <Text style={styles.sectionFootnote}>{footnote}</Text> : null}
    </View>
  );
}

export function ProfilePanel({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const cardSurface = useCardSurface();
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, cardSurface),
    [cardSurface, isDark, mobileColors],
  );

  // On iOS a panel holding fields is a grouped form: one field surface of
  // rows, each a label and its value, with separators only between them.
  // Anything else in it, such as password hints, is a padded row of its own.
  // It is a card like the lists around it (owner, 2026-12-23), drawn by a gray
  // outline in a sheet (owner, 2026-12-24).
  const rows = Children.toArray(children);
  const isField = (child: ReactNode) =>
    isValidElement(child) && (child.type === ProfileTextInput || child.type === ProfileLockedField);
  if (IS_NATIVE_LIST && rows.some(isField)) {
    return (
      <View style={[styles.list, style]}>
        <View style={styles.listClip}>
          <FormRowContext.Provider value>
            {rows.map((row, index) => (
              <View key={(row as ReactElement).key ?? index}>
                {isField(row) ? row : <View style={styles.formExtraRow}>{row}</View>}
                {index < rows.length - 1 ? <View style={styles.insetDivider} /> : null}
              </View>
            ))}
          </FormRowContext.Provider>
        </View>
      </View>
    );
  }

  return <View style={[styles.panel, style]}>{children}</View>;
}

/** Set by a panel of fields, whose card and separators the rows sit in. */
const FormRowContext = createContext(false);

export function ProfileList({
  children,
  variant = "framed",
}: {
  children: ReactNode;
  variant?: "framed" | "plain";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const cardSurface = useCardSurface();
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, cardSurface),
    [cardSurface, isDark, mobileColors],
  );

  return (
    <View style={variant === "plain" ? styles.listPlain : styles.list}>
      <View style={variant === "plain" ? null : styles.listClip}>{children}</View>
    </View>
  );
}

export function ProfileInfoRow({
  iconName,
  label,
  value,
  detail,
  trailing,
  emphasis = "value",
  isLast = false,
  onPress,
}: {
  iconName?: RowIconName;
  label: string;
  value: string;
  detail?: string;
  /** An action at the row's end, such as a link button. */
  trailing?: ReactNode;
  /**
   * Which line leads. "label" draws it like `ProfileNavRow`, the name over a
   * quieter value, so a list mixing both kinds of row reads the same way.
   */
  emphasis?: "value" | "label";
  isLast?: boolean;
  /** Makes the row an action, such as adding a detail that isn't on file: its value in the tint and a chevron at its end. */
  onPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const rowStyle = [
    styles.row,
    IS_NATIVE_LIST && styles.rowNative,
    !isLast && !IS_NATIVE_LIST && styles.rowDivider,
  ];
  const content = (
    <>
      {iconName ? <ProfileIcon name={iconName} /> : null}
      <View style={styles.rowCopy}>
        <Text style={emphasis === "label" ? styles.navLabel : styles.rowLabel}>{label}</Text>
        <Text
          style={[
            emphasis === "label" ? styles.rowDetail : styles.rowValue,
            onPress && { color: mobileColors.brandText },
          ]}
        >
          {value}
        </Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {trailing}
      {onPress ? <AppIcon color={mobileColors.textSubtle} name="forward" size={22} /> : null}
      {!isLast && IS_NATIVE_LIST ? (
        <View style={[styles.insetDivider, iconName ? styles.insetDividerIcon : null]} />
      ) : null}
    </>
  );

  return onPress ? (
    <PressableRow onPress={onPress} style={rowStyle}>
      {content}
    </PressableRow>
  ) : (
    <View style={rowStyle}>{content}</View>
  );
}

export function ProfileNavRow({
  iconName,
  label,
  value,
  isLast = false,
  selected,
  opensPage = true,
  disabled = false,
  loading = false,
  onPress,
}: {
  iconName: RowIconName;
  label: string;
  value?: string;
  isLast?: boolean;
  disabled?: boolean;
  /** A spinner in the chevron's place while what the row opens is made. */
  loading?: boolean;
  /**
   * Set only in a split view, true for the setting shown beside the list. A
   * split row picks rather than opens, so it has no chevron.
   */
  selected?: boolean;
  /** Only a row that opens a page has a chevron; one that opens a sheet or an app has none. */
  opensPage?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <PressableRow
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.row,
        styles.navRow,
        IS_NATIVE_LIST && styles.rowNative,
        !isLast && !IS_NATIVE_LIST && styles.rowDivider,
        selected === true &&
          splitSelectedRowStyle(mobileColors, {
            horizontal: PROFILE_ROW_PADDING,
            vertical: IS_NATIVE_LIST ? mobileSpace.md : 12,
            minHeight: IS_NATIVE_LIST ? 52 : 70,
          }),
      ]}
    >
      <ProfileIcon name={iconName} />
      <View style={styles.rowCopy}>
        <Text style={styles.navLabel}>{label}</Text>
        {value ? <Text style={styles.rowDetail}>{value}</Text> : null}
      </View>
      {loading ? (
        <ActivityIndicator color={mobileColors.textSecondary} size="small" />
      ) : opensPage && selected === undefined ? (
        <AppIcon color={mobileColors.textSubtle} name="forward" size={22} />
      ) : null}
      {!isLast && IS_NATIVE_LIST && !selected ? (
        <View style={[styles.insetDivider, styles.insetDividerIcon]} />
      ) : null}
    </PressableRow>
  );
}

/** The word before a value in a row, such as From and To, so their values line up. */
export const PROFILE_ROW_LABEL_WIDTH = 44;

export function ProfileTextInput({
  label,
  rowLabel,
  error,
  focused = false,
  trailingAccessory,
  containerStyle,
  inputStyle,
  ...inputProps
}: TextInputProps & {
  label: string;
  /** iOS: a short word before the value; elsewhere the label above names the field. */
  rowLabel?: string;
  error?: string | null;
  focused?: boolean;
  trailingAccessory?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  ref?: Ref<NativeTextInput>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const measuringSheet = useIsMeasuringSheet();
  const { style: textInputStyle, ...resolvedInputProps } = measuringSheet
    ? { ...inputProps, autoFocus: false }
    : inputProps;
  const inFormRow = useContext(FormRowContext);
  if (IS_NATIVE_LIST) {
    // A grouped-form row as Contacts draws one (owner, 2026-10-31): the
    // field's name is its placeholder, left-aligned, so it is said once and
    // gives way to what is typed. A multi-line field keeps a placeholder of
    // its own when it has one.
    const multiline = Boolean(resolvedInputProps.multiline);
    const shownPlaceholder = multiline ? (resolvedInputProps.placeholder ?? label) : label;
    const input = (
      <TextInput
        accessibilityLabel={resolvedInputProps.accessibilityLabel ?? label}
        {...resolvedInputProps}
        placeholder={shownPlaceholder}
        placeholderTextColor={mobileColors.textSubtle}
        selectionColor={mobileColors.brand}
        style={[
          styles.iosFieldInput,
          multiline ? styles.iosFieldMultiline : styles.iosFieldValue,
          textInputStyle,
          inputStyle,
        ]}
      />
    );
    return (
      <View style={containerStyle}>
        <View style={inFormRow ? null : [styles.fieldSurface, error && styles.fieldSurfaceError]}>
          {multiline ? (
            input
          ) : (
            <View style={styles.iosFieldRow}>
              {rowLabel ? <Text style={styles.iosRowLabel}>{rowLabel}</Text> : null}
              {input}
              {trailingAccessory ? (
                <View style={styles.inputAccessory}>{trailingAccessory}</View>
              ) : null}
            </View>
          )}
          {error ? <Text style={[styles.errorText, styles.iosFieldError]}>{error}</Text> : null}
        </View>
      </View>
    );
  }

  // The label shows above the field here, so a placeholder that only repeats it
  // is dropped; one that adds something (a format, an example) still shows.
  const labeledInputProps =
    resolvedInputProps.placeholder?.trim().toLowerCase() === label.trim().toLowerCase()
      ? { ...resolvedInputProps, placeholder: undefined }
      : resolvedInputProps;

  return (
    <View style={[styles.field, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {trailingAccessory ? (
        <View
          style={[styles.inputShell, focused && styles.inputFocused, error && styles.inputError]}
        >
          <TextInput
            // The visible <Text> label isn't associated with the input on
            // native, so without this the field is announced unlabeled.
            accessibilityLabel={resolvedInputProps.accessibilityLabel ?? label}
            {...labeledInputProps}
            placeholderTextColor={mobileColors.textSubtle}
            selectionColor={mobileColors.brand}
            style={[
              styles.input,
              styles.inputInShell,
              resolvedInputProps.multiline && styles.inputMultiline,
              textInputStyle,
              inputStyle,
            ]}
          />
          <View style={styles.inputAccessory}>{trailingAccessory}</View>
        </View>
      ) : (
        <TextInput
          accessibilityLabel={resolvedInputProps.accessibilityLabel ?? label}
          {...labeledInputProps}
          placeholderTextColor={mobileColors.textSubtle}
          selectionColor={mobileColors.brand}
          style={[
            styles.input,
            resolvedInputProps.multiline && styles.inputMultiline,
            focused && styles.inputFocused,
            error && styles.inputError,
            textInputStyle,
            inputStyle,
          ]}
        />
      )}
      {error ? <Text style={[styles.errorText, styles.choiceGroupLabel]}>{error}</Text> : null}
    </View>
  );
}

/** A field that can't be changed here: gray with a lock, and tapping it says why. */
export function ProfileLockedField({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View style={IS_NATIVE_LIST ? null : styles.field}>
      {IS_NATIVE_LIST ? null : <Text style={styles.fieldLabel}>{label}</Text>}
      <Pressable
        accessibilityLabel={`${label}, ${value}, locked`}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          IS_NATIVE_LIST ? styles.iosFieldRow : [styles.inputShell, styles.lockedShell],
          pressed && styles.lockedPressed,
        ]}
      >
        <Text numberOfLines={1} style={styles.lockedValue}>
          {value}
        </Text>
        <AppIcon color={mobileColors.textSubtle} name="lock" size={18} />
      </Pressable>
    </View>
  );
}

/**
 * A group of choices as a framed list, the Settings idiom: a caption over
 * full-width rows, a trailing mark that fills when a row is chosen. Rows
 * wrap long names where a chip cloud ragged and truncated them, and the
 * idle mark says which kind of group this is: a ring on every row for
 * pick-many, nothing until the chosen row for pick-one.
 */
export function ProfileChoiceGroup<TId extends string | number>({
  label,
  items,
  selectedIds,
  selection = "multiple",
  error,
  onToggle,
}: {
  /**
   * Omit for a lone list under a sheet whose title already names it. Inside a
   * page section, where several groups sit under one title, each keeps its
   * own.
   */
  label?: string;
  items: Array<{
    id: TId;
    name: string;
    /** A muted line under the name, saying what the choice means. */
    detail?: string;
    abbr?: string | null;
    disabled?: boolean;
    disabledReason?: string;
    /** Drawn before the name, such as the icon of the status a choice leads to. */
    leading?: ReactNode;
  }>;
  selectedIds: TId[];
  /** `"single"` for a group where choosing one row replaces the last. */
  selection?: "single" | "multiple";
  error?: string | null;
  onToggle: (id: TId) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const cardSurface = useCardSurface();
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, cardSurface),
    [cardSurface, isDark, mobileColors],
  );

  return (
    <View style={[styles.choiceGroup, Boolean(label) && IS_NATIVE_LIST && styles.section]}>
      {label ? (
        <Text
          style={
            IS_NATIVE_LIST
              ? [styles.sectionTitle, styles.sectionTitleIos]
              : [styles.fieldLabel, styles.choiceGroupLabel]
          }
        >
          {label}
        </Text>
      ) : null}
      <View style={styles.list}>
        <View style={styles.listClip}>
          {items.map((item, index) => {
            const selected = selectedIds.includes(item.id);
            return (
              <PressableRow
                accessibilityLabel={[item.name, item.detail, item.disabledReason]
                  .filter(Boolean)
                  .join(". ")}
                accessibilityRole={selection === "single" ? "radio" : "checkbox"}
                checked={selected}
                disabled={item.disabled}
                key={item.id}
                onPress={() => onToggle(item.id)}
                style={[
                  styles.choiceRow,
                  item.leading && IS_NATIVE_LIST ? styles.rowNative : null,
                  index < items.length - 1 && !IS_NATIVE_LIST && styles.rowDivider,
                ]}
              >
                {item.leading}
                {item.detail ? (
                  <View style={styles.choiceText}>
                    <Text
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}
                    >
                      {item.name}
                    </Text>
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.rowDetail}>
                      {item.detail}
                    </Text>
                  </View>
                ) : (
                  <Text
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}
                  >
                    {item.name}
                  </Text>
                )}
                {IS_NATIVE_LIST ? (
                  selection === "single" ? (
                    <SelectionCheck selected={selected} />
                  ) : (
                    <SelectionCheckbox checked={selected} />
                  )
                ) : (
                  <View style={[styles.choiceMark, selected && styles.choiceMarkSelected]}>
                    {selected ? (
                      <AppIcon color={mobileColors.onBrandText} name="check" size={14} />
                    ) : null}
                  </View>
                )}
                {index < items.length - 1 && IS_NATIVE_LIST ? (
                  <View
                    style={[styles.insetDivider, item.leading ? styles.insetDividerIcon : null]}
                  />
                ) : null}
              </PressableRow>
            );
          })}
        </View>
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function RowGlyph({ name, ...props }: { name: RowIconName; color: string; size: number }) {
  return isProviderLogo(name) ? (
    <ProviderLogo name={name} {...props} />
  ) : (
    <AppIcon name={name} {...props} />
  );
}

export function ProfileIcon({
  name,
  tone,
}: {
  name: RowIconName;
  /**
   * Semantic override, for the rare row whose meaning is the colour. Left off,
   * the icon is monochrome like every other row.
   */
  tone?: "neutral" | "brand" | "danger" | "success";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  const semanticColor =
    tone === "brand"
      ? mobileColors.brand
      : tone === "danger"
        ? mobileColors.dangerText
        : tone === "success"
          ? mobileColors.successText
          : null;

  if (IS_NATIVE_LIST) {
    // A native list's row icon is the glyph alone, in the list's ink.
    return (
      <View style={styles.iconPlain}>
        <RowGlyph color={semanticColor ?? mobileColors.textSecondary} name={name} size={22} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.iconBadge,
        tone === "brand" && styles.iconBadgeBrand,
        tone === "danger" && styles.iconBadgeDanger,
        tone === "success" && styles.iconBadgeSuccess,
      ]}
    >
      <RowGlyph
        // Monochrome: a settings list is a list of labels, and a hue per row
        // competes with them for attention while meaning nothing. `textPrimary`
        // rather than a literal black, so the glyph inverts with the theme.
        color={semanticColor ?? mobileColors.textPrimary}
        name={name}
        size={18}
      />
    </View>
  );
}

/**
 * The layout shapes a person page is built from, shared by the staff profile
 * and the management profile so the two read as the same page.
 *
 * Layout only, with no colour in it, so one module-scope sheet serves every
 * render rather than a themed `createStyles` pass per screen.
 */
const personLayoutStyles = StyleSheet.create({
  heroFacts: {
    gap: 8,
    // Full width, so every line centers on the page's axis rather than on
    // whichever of them happens to be widest. `heroDetail` is a row, where
    // `alignSelf: "stretch"` would stretch this vertically instead.
    width: "100%",
  },
  heroFactsRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  quickActions: {
    flexDirection: "row",
    gap: mobileSpace.md,
    justifyContent: "center",
    paddingBottom: 16,
  },
  quickAction: {
    alignItems: "center",
    gap: mobileSpace.sm,
    // Holds "Message" at the largest size a label grows to.
    width: 80,
  },
  quickActionCircle: {
    alignItems: "center",
    borderRadius: mobileRadii.pill,
    height: QUICK_ACTION_SIZE,
    justifyContent: "center",
    width: QUICK_ACTION_SIZE,
  },
  // Never on the glass: a clip cuts the rim it draws to slivers.
  quickActionPlain: {
    overflow: "hidden",
  },
  quickActionLabel: {
    ...mobileTextWeighted("caption", "medium"),
  },
  quickActionDimmed: {
    opacity: 0.4,
  },
  actionStack: {
    gap: mobileSpace.md,
    // Twice the 12 an action group opens above its buttons, on top of the 20
    // the screen puts between sections: these end the page rather than
    // sitting among sibling rows, so they take the wider break.
    paddingTop: mobileSpace["2xl"],
  },
  actionRow: {
    flexDirection: "row",
    gap: mobileSpace.md,
  },
  actionRowItem: {
    flex: 1,
  },
});

/** The stack of fact lines under a centered hero's name. */
export function ProfileHeroFacts({ children }: { children: ReactNode }) {
  return <View style={personLayoutStyles.heroFacts}>{children}</View>;
}

/**
 * One fact line. Its own row because a `Chip` pins itself with
 * `alignSelf: "flex-start"`: left to a column it would sit against the left
 * edge under a centered name, and only `justifyContent` on a row centers it.
 */
export function ProfileHeroFactsRow({ children }: { children: ReactNode }) {
  return <View style={personLayoutStyles.heroFactsRow}>{children}</View>;
}

/**
 * The contact buttons directly under the hero: Call, Message and Email, always
 * all three. Everything that manages the person lives at the foot of the page
 * instead.
 */
export function ProfileQuickActions({ children }: { children: ReactNode }) {
  return <View style={personLayoutStyles.quickActions}>{children}</View>;
}

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/**
 * One round button in `ProfileQuickActions`, its name under it: Liquid Glass
 * where the OS has it, otherwise a neutral circle with Android's ripple
 * (owner, 2026-12-22, option G of the "Person page: Call, Message, Email
 * buttons" canvas). One with nothing to act on stays in place, dimmed, so the
 * row keeps its shape whether or not a phone or email is on file.
 */
export function ProfileQuickAction({
  icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: AppIconName;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const dimmed = disabled && personLayoutStyles.quickActionDimmed;
  // Dimmed by its glyph and name: opacity over glass stops it drawing.
  const glyph = (
    <View style={dimmed}>
      <AppIcon color={mobileColors.textPrimary} name={icon} size={26} />
    </View>
  );

  return (
    <View style={personLayoutStyles.quickAction}>
      {/* The circle alone is the button, so Android's ripple stays inside it;
          the slop takes in the name below. */}
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        android_ripple={
          HAS_LIQUID_GLASS ? undefined : { color: mobileColors.rippleNeutral, borderless: false }
        }
        disabled={disabled}
        hitSlop={QUICK_ACTION_HIT_SLOP}
        onPress={onPress}
        style={[
          personLayoutStyles.quickActionCircle,
          // On the plain page the card's shadow is what parts light glass from white.
          HAS_LIQUID_GLASS
            ? mobileElevation("card", isDark)
            : [
                personLayoutStyles.quickActionPlain,
                { backgroundColor: mobileColors.controlNeutralBg },
              ],
        ]}
      >
        {HAS_LIQUID_GLASS ? (
          <GlassView
            // A new scheme is a new glass: the view doesn't redraw for a changed one.
            key={isDark ? "dark" : "light"}
            colorScheme={isDark ? "dark" : "light"}
            glassEffectStyle="regular"
            isInteractive={!disabled}
            style={personLayoutStyles.quickActionCircle}
          >
            {glyph}
          </GlassView>
        ) : (
          glyph
        )}
      </Pressable>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
      >
        <Text
          fit="compact"
          numberOfLines={1}
          style={[
            personLayoutStyles.quickActionLabel,
            { color: mobileColors.textSecondary },
            dimmed,
          ]}
        >
          {label}
        </Text>
      </View>
    </View>
  );
}

/** The management actions at the foot of a person page, one full-width button each. */
export function ProfileActionStack({ children }: { children: ReactNode }) {
  return <View style={personLayoutStyles.actionStack}>{children}</View>;
}

/**
 * An action in a list card: its words in the tint, or in red when it takes
 * something away, the way Settings draws Sign Out or Contacts Delete Contact.
 */
export function ProfileListAction({
  label,
  tone = "brand",
  disabled = false,
  loading = false,
  accessibilityLabel,
  isLast = false,
  align = "leading",
  trailing,
  onPress,
}: {
  label: string;
  tone?: "brand" | "danger";
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  isLast?: boolean;
  /** Centered for a lone row in its own group, as Sign Out is. */
  align?: "leading" | "center";
  /** Drawn at the row's end, such as the chevron of a row that opens more. */
  trailing?: ReactNode;
  onPress: () => void | Promise<unknown>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const color = tone === "danger" ? mobileColors.dangerText : mobileColors.brandText;

  return (
    <PressableRow
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled || loading}
      onPress={onPress}
      style={[styles.actionRow, align === "center" && styles.actionRowCentered]}
    >
      <Text
        fit="compact"
        numberOfLines={1}
        style={[styles.actionRowLabel, align === "leading" && styles.actionRowLabelFill, { color }]}
      >
        {label}
      </Text>
      {loading ? <ActivityIndicator color={color} size="small" /> : trailing}
      {!isLast ? <View style={styles.insetDivider} /> : null}
    </PressableRow>
  );
}

export interface ProfileActionItem {
  key: string;
  label: string;
  onPress: () => void;
  tone?: "brand" | "danger";
  /** The drawn button's tone, off the platforms' own lists. */
  buttonTone?: ButtonTone;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * Actions that end a page, one full-width button each, drawn the way
 * Profile's Switch organization and Sign out are (owner, 2026-11-02).
 */
export function ProfileActionGroup({ actions }: { actions: ProfileActionItem[] }) {
  if (actions.length === 0) return null;
  return (
    <ProfileActionStack>
      {actions.map((action) => (
        <Button
          disabled={action.disabled}
          key={action.key}
          label={action.label}
          loading={action.loading}
          onPress={action.onPress}
          tone={action.buttonTone ?? (action.tone === "danger" ? "danger" : "secondary")}
        />
      ))}
    </ProfileActionStack>
  );
}

/** A setting with a switch at the row's end, in a list card. */
export function ProfileSwitchRow({
  label,
  detail,
  accessibilityLabel,
  value,
  disabled = false,
  isLast = false,
  onValueChange,
}: {
  label: string;
  detail?: string;
  accessibilityLabel: string;
  value: boolean;
  disabled?: boolean;
  isLast?: boolean;
  onValueChange: (next: boolean) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={[styles.switchRow, !isLast && !IS_NATIVE_LIST && styles.rowDivider]}>
      <View style={styles.rowCopy}>
        <Text style={styles.switchLabel}>{label}</Text>
        {detail ? <Text style={styles.switchDetail}>{detail}</Text> : null}
      </View>
      <AppSwitch
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        value={value}
        onValueChange={onValueChange}
      />
      {!isLast && IS_NATIVE_LIST ? <View style={styles.insetDivider} /> : null}
    </View>
  );
}

/** Compatibility wrapper for existing two-action profile rows. */
export function ProfileActionRow({ children }: { children: ReactNode }) {
  return (
    <View style={personLayoutStyles.actionRow}>
      {Children.map(children, (child) =>
        child == null ? null : <View style={personLayoutStyles.actionRowItem}>{child}</View>,
      )}
    </View>
  );
}

const createProfilePrimitiveStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    actionsStack: {
      gap: mobileSpace.md,
    },
  });

export function useProfilePrimitiveStyles() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  return useMemo(() => createProfilePrimitiveStyles(mobileColors), [mobileColors, isDark]);
}

/**
 * A grouped list card's edge: none in light mode, where its shadow draws it
 * on the white page, a hairline in dark, where the card and the page are close.
 */
export function groupedCardEdge(mobileColors: MobileColors, isDark: boolean): ViewStyle {
  if (!IS_NATIVE_LIST) return { borderColor: mobileColors.cardBorder, borderWidth: 1 };
  return {
    borderColor: isDark ? mobileColors.borderSubtle : "transparent",
    borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
  };
}

const createStyles = (
  mobileColors: MobileColors,
  isDark: boolean,
  cardSurface: ViewStyle = mobileElevation("card", isDark),
) =>
  StyleSheet.create({
    hero: {
      gap: mobileSpace.md,
      paddingTop: 4,
    },
    heroTop: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    heroTopCentered: {
      flexDirection: "column",
      gap: mobileSpace.md,
      paddingTop: 8,
    },
    avatar: {
      alignItems: "center",
      backgroundColor: mobileColors.brand,
      borderRadius: 32,
      height: 64,
      justifyContent: "center",
      width: 64,
    },
    avatarLarge: {
      borderRadius: 48,
      height: 96,
      width: 96,
    },
    avatarText: {
      ...mobileAvatarText(64),
      color: mobileColors.textInverse,
    },
    avatarTextLarge: {
      ...mobileAvatarText(96),
    },
    heroCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    // Stretched rather than flexed: in a column `flex: 1` would stretch the
    // copy down the cross axis instead of sizing it to its text.
    heroCopyCentered: {
      alignItems: "center",
      alignSelf: "stretch",
      flexBasis: "auto",
      flexGrow: 0,
      gap: mobileSpace.sm,
    },
    heroTitleRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: 8,
      minWidth: 0,
    },
    heroTitleRowCentered: {
      justifyContent: "center",
    },
    heroTitle: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
      flexShrink: 1,
      minWidth: 0,
    },
    heroTitleCentered: {
      fontSize: mobileText.display.fontSize,
      lineHeight: mobileText.display.lineHeight,
      textAlign: "center",
    },
    heroSubtitle: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    heroSubtitleCentered: {
      textAlign: "center",
    },
    heroDetail: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: mobileSpace.md,
    },
    heroDetailCentered: {
      alignItems: "center",
      justifyContent: "center",
    },
    heroMetaItem: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 120,
    },
    heroMetaItemCentered: {
      alignItems: "center",
      // The 120pt floor above wraps three cells to 2 + 1 at phone widths, and a
      // stranded last cell is the one arrangement a centered hero cannot
      // balance. Flexed evenly they stay one symmetric strip.
      minWidth: 0,
    },
    heroMetaTextCentered: {
      textAlign: "center",
    },
    heroMetaLabel: {
      ...(IS_NATIVE_LIST ? mobileText.meta : mobileText.caption),
      color: mobileColors.textSubtle,
    },
    heroMetaValue: {
      ...mobileTextWeighted("rowTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    section: {
      gap: mobileSpace.md,
    },
    sectionOfGroups: {
      gap: mobileSpacing.sectionGap,
    },
    // Sentence case, like every other heading in the app; the small caps
    // read as a different voice above a card of sentence-case rows. Inset
    // from the card's edge the way a grouped list's header is, so the title
    // sits over the rows' content rather than flush with the card corner.
    sectionTitle: {
      ...mobileTextWeighted("sectionTitle", "medium"),
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
      // Air above a title that follows another section's card; the card's
      // own gap below the title stays at the section's `gap`.
      paddingTop: mobileSpace.sm,
    },
    // iOS: a grouped list's header, gray so it never competes with the rows
    // under it (owner, 2026-12-27), and never smaller than reads comfortably
    // (owner, 2026-10-31).
    sectionTitleIos: mobileTextWeighted("sectionTitle", "semibold"),
    // Material 3: a list subheader in the brand colour.
    sectionFootnote: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
    },
    sectionDescription: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
      marginTop: -4,
    },
    panel: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      gap: mobileSpace.md,
      padding: 16,
      ...groupedCardEdge(mobileColors, isDark),
      ...cardSurface,
    },
    // The clip sits on an inner view: iOS drops a view's own shadow when the
    // same view clips its children, so the shadow-casting list stays unclipped
    // and the rows are clipped to the corners one level down.
    list: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      ...groupedCardEdge(mobileColors, isDark),
      ...cardSurface,
    },
    // A lone text field's own surface: the field fill with no shadow, on a
    // page, a card or a sheet alike (owner, 2026-12-21).
    fieldSurface: {
      backgroundColor: mobileColors.inputBackground,
      borderRadius: mobileRadii.card,
    },
    // An outline, not a border, so the text inside doesn't move as it comes.
    fieldSurfaceError: {
      outlineColor: mobileColors.dangerText,
      outlineWidth: 1,
    },
    listClip: {
      overflow: "hidden",
      borderRadius: IS_NATIVE_LIST ? mobileRadii.card : mobileRadii.card - 1,
    },
    listPlain: {
      gap: 0,
    },
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: 12,
      minHeight: 66,
      paddingHorizontal: PROFILE_ROW_PADDING,
      paddingVertical: 12,
    },
    navRow: {
      minHeight: 70,
    },
    // A native list row: the platform's height, its separator drawn inset.
    rowNative: {
      minHeight: 52,
      paddingVertical: mobileSpace.md,
    },
    insetDivider: {
      position: "absolute",
      bottom: 0,
      right: 0,
      left: 16,
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    // Starts at the text, past the icon column (16 + 28 + 12).
    insetDividerIcon: {
      left: 56,
    },
    rowDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    rowCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    rowLabel: {
      ...(IS_NATIVE_LIST ? mobileText.meta : mobileText.caption),
      color: mobileColors.textSubtle,
    },
    rowValue: {
      ...mobileTextWeighted("rowTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    rowDetail: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    navLabel: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    field: {
      gap: mobileSpace.sm,
    },
    fieldLabel: {
      ...mobileTextWeighted("caption", "medium"),
      color: mobileColors.textSubtle,
    },
    input: {
      ...mobileInputText("regular"),
      fontSize: mobileText.input.fontSize,
      lineHeight: mobileText.input.lineHeight,
      backgroundColor: mobileColors.surfaceSecondary,
      borderColor: mobileColors.borderSubtle,
      borderRadius: mobileRadii.control,
      borderWidth: 1,
      color: mobileColors.textPrimary,
      minHeight: 48,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: 12,
    },
    inputShell: {
      alignItems: "center",
      backgroundColor: mobileColors.surfaceSecondary,
      borderColor: mobileColors.borderSubtle,
      borderRadius: mobileRadii.control,
      borderWidth: 1,
      flexDirection: "row",
      minHeight: 48,
    },
    inputInShell: {
      backgroundColor: "transparent",
      borderWidth: 0,
      flex: 1,
      minHeight: 46,
      paddingRight: 8,
    },
    inputAccessory: {
      alignItems: "center",
      justifyContent: "center",
      paddingRight: mobileSpace.sm,
    },
    inputMultiline: {
      minHeight: 96,
      textAlignVertical: "top",
    },
    // iOS: a form field is text on the group's own surface, with a hairline
    // under it, not a box.
    formExtraRow: {
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.md,
    },
    iosFieldRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
      minHeight: 52,
      paddingHorizontal: 16,
    },
    iosRowLabel: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
      width: PROFILE_ROW_LABEL_WIDTH,
    },
    lockedValue: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      flex: 1,
      minWidth: 0,
    },
    lockedShell: {
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.md,
    },
    lockedPressed: {
      opacity: 0.6,
    },
    iosFieldInput: {
      ...mobileInputText("regular"),
      fontSize: mobileText.body.fontSize,
      color: mobileColors.textPrimary,
    },
    iosFieldValue: {
      // Fills the row, as in `AuthField`, so typed accents aren't clipped.
      alignSelf: "stretch",
      flex: 1,
      minWidth: 0,
      paddingVertical: mobileSpace.md,
    },
    iosFieldMultiline: {
      lineHeight: mobileText.body.lineHeight,
      minHeight: 96,
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.md,
      textAlignVertical: "top",
    },
    iosFieldError: {
      paddingHorizontal: 16,
      paddingBottom: mobileSpace.md,
    },
    inputFocused: {
      backgroundColor: mobileColors.surface,
      borderColor: mobileColors.brand,
    },
    inputError: {
      borderColor: mobileColors.dangerText,
    },
    errorText: {
      ...(IS_NATIVE_LIST ? mobileText.meta : mobileText.caption),
      color: mobileColors.dangerText,
    },
    choiceGroup: {
      gap: mobileSpace.sm,
    },
    // The one `fieldLabel` that sits outside a panel. Inside one the panel's
    // padding lines the label up with its input; out here the same inset the
    // section title and the rows take keeps "Employment" on the line
    // "Staffing" and "Full-time" share, rather than flush with the card's edge.
    choiceGroupLabel: {
      paddingHorizontal: mobileSpace.lg,
    },
    choiceRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
      paddingHorizontal: 16,
      paddingVertical: mobileListRow.paddingVertical,
    },
    choiceLabel: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
      flex: 1,
      minWidth: 0,
    },
    choiceText: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    choiceLabelSelected: {
      ...mobileTextWeighted("body", "medium"),
    },
    // The 22pt mark at the row's end, filled on a chosen row.
    choiceMark: {
      alignItems: "center",
      borderRadius: 11,
      height: 22,
      justifyContent: "center",
      width: 22,
    },
    choiceMarkSelected: {
      backgroundColor: mobileColors.brand,
    },
    actionRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.sm,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.md,
    },
    actionRowCentered: {
      justifyContent: "center",
    },
    actionRowLabel: {
      ...mobileText.rowTitle,
      flexShrink: 1,
    },
    actionRowLabelFill: {
      flex: 1,
    },
    switchRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.md,
    },
    switchLabel: {
      ...(IS_NATIVE_LIST ? mobileText.rowTitle : mobileTextWeighted("cardTitle", "medium")),
      color: mobileColors.textPrimary,
    },
    switchDetail: {
      ...(IS_NATIVE_LIST ? mobileText.meta : mobileText.body),
      color: mobileColors.textMuted,
    },
    iconPlain: {
      alignItems: "center",
      justifyContent: "center",
      width: 28,
    },
    iconBadge: {
      alignItems: "center",
      // White rather than a gray tint: the tile is a frame for the glyph, not a
      // second surface, and a gray fill under a black glyph flattens both.
      backgroundColor: mobileColors.surface,
      borderColor: mobileColors.borderSubtle,
      // A rounded square, not a circle: 16 on a 32px box is a full circle, and
      // the squircle reads as a tile the icon sits in rather than a bubble.
      borderRadius: 10,
      borderWidth: 1,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    iconBadgeBrand: {
      backgroundColor: mobileColors.brandSoft,
      borderColor: mobileColors.brandBorder,
    },
    iconBadgeDanger: {
      backgroundColor: mobileColors.dangerSoft,
      borderColor: mobileColors.dangerBorder,
    },
    iconBadgeSuccess: {
      backgroundColor: mobileColors.successSoft,
      borderColor: mobileColors.successBorder,
    },
  });
