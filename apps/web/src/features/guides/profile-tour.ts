import type { CoachStep } from "./coach-steps";

/** Someone's own profile from top to bottom, one tab after another. */
export function profileTourSteps({
  hasRecord,
  isOnSchedule,
  canChangeOwnName,
}: {
  /** They are on the staff list, not only a member. */
  hasRecord: boolean;
  isOnSchedule: boolean;
  canChangeOwnName: boolean;
}): CoachStep[] {
  const steps: Array<CoachStep | false> = [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Your profile",
      body: "Your profile holds your own details, your schedule and your account settings.",
    },
    {
      id: "tabs",
      target: "",
      finds: { mark: '[role="tablist"][aria-label="Profile sections"]' },
      side: "bottom",
      title: "Tabs",
      body: "Your profile is organized into tabs. We’ll open each one.",
    },
    {
      id: "name",
      view: "profile-account",
      target: "profile-name",
      side: "bottom",
      title: "Your name",
      body: canChangeOwnName
        ? "This is the name your team sees throughout the app. You can change it here."
        : "This is the name your team sees throughout the app. If it needs to change, click Request a name change. Your current name stays until an Admin approves the new one.",
    },
    {
      id: "email",
      view: "profile-account",
      target: "profile-email",
      side: "bottom",
      title: "Your email",
      body: "This is the email for your account, where we send your messages. To protect your account, changing it takes a confirmation from both your current address and the new one.",
    },
    hasRecord && {
      id: "record",
      view: "profile-account",
      target: canChangeOwnName ? "profile-work-editor" : "profile-work",
      side: "top",
      title: "Your work record",
      body: canChangeOwnName
        ? "These are the work details your organization keeps about you. They decide which jobs you qualify for, and you can change them here."
        : "These are the work details your organization keeps about you. If something isn’t right, ask your manager to update it.",
    },
    isOnSchedule && {
      id: "period",
      view: "profile-schedule",
      target: "",
      finds: { mark: '[role="group"][aria-label="Period"]' },
      side: "bottom",
      title: "Schedule period",
      body: "The Schedule tab shows one period at a time. Use the arrows to move back or forward, or choose your own dates.",
    },
    isOnSchedule && {
      id: "schedule",
      view: "profile-schedule",
      target: "",
      finds: { mark: "#profile-panel-schedule" },
      side: "top",
      title: "Your schedule",
      body: "This shows your published shifts, hours and absences for the period, along with any shifts that repeat for you each week.",
    },
    isOnSchedule && {
      id: "calendar",
      view: "profile-schedule",
      target: "profile-calendar",
      side: "top",
      title: "Calendar subscription",
      body: "You can see your shifts next to everything else in your calendar app. Create a link here and add it to your calendar, and it updates when your schedule does. Copy the link right away, because it’s shown only once.",
    },
    {
      id: "alerts",
      view: "profile-alerts",
      target: "profile-alerts",
      side: "bottom",
      title: "Alert settings",
      body: "These settings control which alerts reach you and how. Turning one off only stops the message. Your schedule and requests still work the same way.",
    },
    {
      id: "sign-in",
      view: "profile-security",
      target: "",
      finds: { mark: '[aria-labelledby="security-sign-in-title"]' },
      side: "bottom",
      title: "Password and two-factor",
      body: "Change your password here. For extra protection, turn on two-factor authentication, which also asks for a code from an authenticator app when you sign in.",
    },
    {
      id: "devices",
      view: "profile-security",
      target: "",
      finds: { mark: '[aria-labelledby="security-devices-title"]' },
      side: "top",
      title: "Your devices",
      body: "This lists the devices where you’re signed in. If you don’t recognize one, or you’ve left your account open somewhere, sign it out here.",
    },
    {
      id: "privacy",
      view: "profile-privacy",
      target: "",
      finds: { mark: '[aria-labelledby="profile-data-privacy-title"]' },
      side: "bottom",
      title: "Data and privacy",
      body: "Choose which cookies the app uses, and read our privacy policy. This tab is also where you can delete your account or ask for it to be deleted.",
    },
  ];
  return steps.filter((step) => step !== false);
}
