import type { AndroidSymbol, SFSymbol } from "expo-symbols";

type AppIconSymbol = {
  ios: SFSymbol;
  /** The same symbol solid, where Apple draws one. */
  iosFilled?: SFSymbol;
  /**
   * The longer side of the SF Symbol as UIKit draws it, against its point size.
   * `SymbolView` fits a symbol to its box, which would draw a chevron as tall
   * as a clock; a box this much larger keeps Apple's own proportions.
   */
  extent: number;
  android: AndroidSymbol;
  /** `android` in the Material Symbols font, which expo-symbols keeps to itself. */
  codepoint: number;
};

/**
 * Every icon in the app, by what it means: an SF Symbol on iOS and a Material
 * Symbol on Android (owner, 2026-12-22, approach A of the "Mobile app icons"
 * canvas). A screen names the meaning and never a glyph, so one meaning looks
 * the same everywhere.
 */
export const APP_ICONS = {
  back: { ios: "chevron.backward", extent: 1.04, android: "chevron_left", codepoint: 0xe5cb },
  forward: { ios: "chevron.forward", extent: 1.04, android: "chevron_right", codepoint: 0xe5cc },
  down: { ios: "chevron.down", extent: 1.11, android: "keyboard_arrow_down", codepoint: 0xe313 },
  up: { ios: "chevron.up", extent: 1.11, android: "keyboard_arrow_up", codepoint: 0xe316 },
  arrow: { ios: "arrow.forward", extent: 1.17, android: "arrow_forward", codepoint: 0xe5c8 },
  close: { ios: "xmark", extent: 1.04, android: "close", codepoint: 0xe5cd },
  check: { ios: "checkmark", extent: 1.11, android: "check", codepoint: 0xe5ca },
  add: { ios: "plus", extent: 1.07, android: "add", codepoint: 0xe145 },
  edit: { ios: "pencil", extent: 1.03, android: "edit", codepoint: 0xe3c9 },
  search: { ios: "magnifyingglass", extent: 1.19, android: "search", codepoint: 0xe8b6 },
  filter: {
    ios: "line.3.horizontal.decrease",
    extent: 1.25,
    android: "filter_list",
    codepoint: 0xe152,
  },
  backToToday: { ios: "arrow.uturn.backward", extent: 1.18, android: "undo", codepoint: 0xe166 },
  aheadToToday: { ios: "arrow.uturn.forward", extent: 1.18, android: "redo", codepoint: 0xe15a },
  reset: { ios: "arrow.clockwise", extent: 1.24, android: "refresh", codepoint: 0xe5d5 },
  share: {
    ios: "square.and.arrow.up",
    iosFilled: "square.and.arrow.up.fill",
    extent: 1.37,
    android: "ios_share",
    codepoint: 0xe6b8,
  },
  alerts: {
    ios: "bell",
    iosFilled: "bell.fill",
    extent: 1.2,
    android: "notifications",
    codepoint: 0xe7f4,
  },
  showPassword: {
    ios: "eye",
    iosFilled: "eye.fill",
    extent: 1.54,
    android: "visibility",
    codepoint: 0xe8f4,
  },
  hidePassword: {
    ios: "eye.slash",
    iosFilled: "eye.slash.fill",
    extent: 1.54,
    android: "visibility_off",
    codepoint: 0xe8f5,
  },
  focusArea: { ios: "mappin.and.ellipse", extent: 1.35, android: "location_on", codepoint: 0xe0c8 },
  time: {
    ios: "clock",
    iosFilled: "clock.fill",
    extent: 1.18,
    android: "schedule",
    codepoint: 0xe8b5,
  },
  note: { ios: "note.text", extent: 1.24, android: "sticky_note_2", codepoint: 0xf1fc },
  calendar: { ios: "calendar", extent: 1.24, android: "calendar_today", codepoint: 0xe935 },
  unpublished: {
    ios: "square.and.pencil",
    extent: 1.23,
    android: "edit_square",
    codepoint: 0xf88d,
  },
  dropShift: {
    ios: "calendar.badge.minus",
    extent: 1.39,
    android: "event_busy",
    codepoint: 0xe615,
  },
  swap: { ios: "arrow.left.arrow.right", extent: 1.34, android: "swap_horiz", codepoint: 0xe8d4 },
  trade: { ios: "arrow.up.arrow.down", extent: 1.42, android: "swap_vert", codepoint: 0xe8d5 },
  needsYou: {
    ios: "tray.and.arrow.down",
    iosFilled: "tray.and.arrow.down.fill",
    extent: 1.41,
    android: "move_to_inbox",
    codepoint: 0xe168,
  },
  home: {
    ios: "house",
    iosFilled: "house.fill",
    extent: 1.44,
    android: "home",
    codepoint: 0xe88a,
  },
  account: {
    ios: "person.crop.circle",
    iosFilled: "person.crop.circle.fill",
    extent: 1.18,
    android: "account_circle",
    codepoint: 0xe853,
  },
  openShift: {
    ios: "person.crop.circle.dashed",
    extent: 1.18,
    android: "event_seat",
    codepoint: 0xe903,
  },
  sent: {
    ios: "paperplane",
    iosFilled: "paperplane.fill",
    extent: 1.23,
    android: "send",
    codepoint: 0xe163,
  },
  history: { ios: "clock.arrow.circlepath", extent: 1.2, android: "history", codepoint: 0xe889 },
  person: {
    ios: "person",
    iosFilled: "person.fill",
    extent: 1.11,
    android: "person",
    codepoint: 0xe7fd,
  },
  people: {
    ios: "person.2",
    iosFilled: "person.2.fill",
    extent: 1.62,
    android: "group",
    codepoint: 0xe7ef,
  },
  role: {
    ios: "person.2.circle",
    iosFilled: "person.2.circle.fill",
    extent: 1.18,
    android: "groups",
    codepoint: 0xf233,
  },
  offboarded: {
    ios: "person.badge.minus",
    iosFilled: "person.badge.minus.fill",
    extent: 1.32,
    android: "person_remove",
    codepoint: 0xef66,
  },
  call: { ios: "phone", iosFilled: "phone.fill", extent: 1.2, android: "call", codepoint: 0xe0b0 },
  message: {
    ios: "message",
    iosFilled: "message.fill",
    extent: 1.31,
    android: "chat_bubble",
    codepoint: 0xe0ca,
  },
  mail: {
    ios: "envelope",
    iosFilled: "envelope.fill",
    extent: 1.44,
    android: "mail",
    codepoint: 0xe158,
  },
  focusAreas: {
    ios: "square.stack",
    iosFilled: "square.stack.fill",
    extent: 1.41,
    android: "layers",
    codepoint: 0xe53b,
  },
  job: {
    ios: "briefcase",
    iosFilled: "briefcase.fill",
    extent: 1.4,
    android: "work",
    codepoint: 0xe8f9,
  },
  certification: { ios: "rosette", extent: 1.28, android: "workspace_premium", codepoint: 0xe7af },
  idCard: {
    ios: "person.text.rectangle",
    iosFilled: "person.text.rectangle.fill",
    extent: 1.4,
    android: "badge",
    codepoint: 0xea67,
  },
  staffStatus: { ios: "waveform.path.ecg", extent: 1.21, android: "ecg_heart", codepoint: 0xf6e9 },
  organization: {
    ios: "building.2",
    iosFilled: "building.2.fill",
    extent: 1.33,
    android: "apartment",
    codepoint: 0xea40,
  },
  domain: { ios: "globe", extent: 1.18, android: "language", codepoint: 0xe894 },
  lock: { ios: "lock", iosFilled: "lock.fill", extent: 1.15, android: "lock", codepoint: 0xe897 },
  key: { ios: "key", iosFilled: "key.fill", extent: 1.41, android: "key", codepoint: 0xe73c },
  permissions: {
    ios: "checkmark.shield",
    iosFilled: "checkmark.shield.fill",
    extent: 1.17,
    android: "verified_user",
    codepoint: 0xe8e8,
  },
  privacy: {
    ios: "hand.raised",
    iosFilled: "hand.raised.fill",
    extent: 1.27,
    android: "front_hand",
    codepoint: 0xe769,
  },
  copy: {
    ios: "doc.on.doc",
    iosFilled: "doc.on.doc.fill",
    extent: 1.23,
    android: "content_copy",
    codepoint: 0xe14d,
  },
  document: {
    ios: "doc.text",
    iosFilled: "doc.text.fill",
    extent: 1.23,
    android: "description",
    codepoint: 0xe873,
  },
  appearance: {
    ios: "circle.lefthalf.filled",
    extent: 1.18,
    android: "contrast",
    codepoint: 0xeb37,
  },
  light: {
    ios: "sun.max",
    iosFilled: "sun.max.fill",
    extent: 1.26,
    android: "light_mode",
    codepoint: 0xe518,
  },
  moon: {
    ios: "moon",
    iosFilled: "moon.fill",
    extent: 1.18,
    android: "bedtime",
    codepoint: 0xef44,
  },
  phone: { ios: "iphone", extent: 1.24, android: "smartphone", codepoint: 0xe32c },
  phoneOff: { ios: "iphone.slash", extent: 1.24, android: "mobile_off", codepoint: 0xe201 },
  computer: { ios: "desktopcomputer", extent: 1.43, android: "desktop_windows", codepoint: 0xe30c },
  unknownDevice: {
    ios: "questionmark.circle",
    iosFilled: "questionmark.circle.fill",
    extent: 1.18,
    android: "help",
    codepoint: 0xe887,
  },
  appVersion: {
    ios: "shippingbox",
    iosFilled: "shippingbox.fill",
    extent: 1.26,
    android: "deployed_code",
    codepoint: 0xf720,
  },
  signIn: { ios: "arrow.forward.to.line", extent: 1.28, android: "login", codepoint: 0xea77 },
  signOut: {
    ios: "rectangle.portrait.and.arrow.right",
    iosFilled: "rectangle.portrait.and.arrow.right.fill",
    extent: 1.41,
    android: "logout",
    codepoint: 0xe9ba,
  },
  success: {
    ios: "checkmark.circle",
    iosFilled: "checkmark.circle.fill",
    extent: 1.18,
    android: "check_circle",
    codepoint: 0xe86c,
  },
  warning: {
    ios: "exclamationmark.triangle",
    iosFilled: "exclamationmark.triangle.fill",
    extent: 1.23,
    android: "warning",
    codepoint: 0xe002,
  },
  danger: {
    ios: "exclamationmark.octagon",
    iosFilled: "exclamationmark.octagon.fill",
    extent: 1.27,
    android: "report",
    codepoint: 0xe160,
  },
  info: {
    ios: "info.circle",
    iosFilled: "info.circle.fill",
    extent: 1.18,
    android: "info",
    codepoint: 0xe88e,
  },
  offline: { ios: "wifi.slash", extent: 1.32, android: "wifi_off", codepoint: 0xe648 },
  wifi: { ios: "wifi", extent: 1.32, android: "wifi", codepoint: 0xe63e },
  cannotConnect: {
    ios: "icloud.slash",
    iosFilled: "icloud.slash.fill",
    extent: 1.42,
    android: "cloud_off",
    codepoint: 0xe2c1,
  },
  update: {
    ios: "arrow.up.circle",
    iosFilled: "arrow.up.circle.fill",
    extent: 1.18,
    android: "arrow_circle_up",
    codepoint: 0xf182,
  },
  notFound: {
    ios: "signpost.right",
    iosFilled: "signpost.right.fill",
    extent: 1.23,
    android: "signpost",
    codepoint: 0xeb91,
  },
  turnOff: {
    ios: "xmark.circle",
    iosFilled: "xmark.circle.fill",
    extent: 1.18,
    android: "cancel",
    codepoint: 0xe5c9,
  },
  unmet: {
    ios: "circle",
    iosFilled: "circle.fill",
    extent: 1.18,
    android: "radio_button_unchecked",
    codepoint: 0xe836,
  },
} as const satisfies Record<string, AppIconSymbol>;

export type AppIconName = keyof typeof APP_ICONS;

export function appIconSymbol(name: AppIconName): AppIconSymbol {
  return APP_ICONS[name];
}
