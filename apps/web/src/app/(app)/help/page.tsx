import HelpPageContent from "@/features/help/HelpPageContent";

export const metadata = {
  title: "Help | DubGrid",
};

// The per-request CSP nonce can't be carried by a static page.
export const dynamic = "force-dynamic";

export default function HelpPage() {
  return <HelpPageContent />;
}
