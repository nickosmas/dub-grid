/** What people open Help for most, each at the section that answers it. */
export const COMMON_QUESTIONS = [
  {
    question: "How do I offer, swap or call off a shift?",
    page: "shift-requests",
    section: "making-a-request",
  },
  {
    question: "How do I add my shifts to my phone's calendar?",
    page: "integrations-and-exports",
    section: "your-shifts-in-your-calendar",
  },
  { question: "How do I publish the schedule?", page: "draft-publish", section: "publishing" },
  { question: "How do I invite someone?", page: "invitations", section: "sending-an-invitation" },
  {
    question: "How do I approve a request?",
    page: "shift-requests",
    section: "how-a-request-moves",
  },
  {
    question: "I forgot my password",
    page: "security-and-sessions",
    section: "forgot-your-password",
  },
] as const;
