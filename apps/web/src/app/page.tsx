import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { DubGridLockup } from "@/components/Logo";
import ThemeToggleButton from "@/components/ThemeToggleButton";
import { AccessDemo } from "@/components/landing/AccessDemo";
import { BuilderDemo } from "@/components/landing/BuilderDemo";
import { CompareSlider } from "@/components/landing/CompareSlider";
import { LandingDemo } from "@/components/landing/LandingDemo";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { PagePicture } from "@/components/landing/PagePicture";
import { LandingSessionGate } from "@/components/landing/LandingSessionGate";
import { SpreadsheetBefore } from "@/components/landing/SpreadsheetBefore";
import "./landing.css";
import "@/components/landing/captures/captures.css";

const NAV_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "for-staff", label: "For staff" },
  { id: "security", label: "Security" },
  { id: "questions", label: "Questions" },
];

const REPLACEMENTS = [
  ["Texting fourteen people to find cover", "Staff see the open shift and claim it"],
  ["Rebuilding next month cell by cell", "A full draft, ready for you to check"],
  ["Swaps on sticky notes", "Staff arrange it, you say yes or no"],
  ["Finding the overtime on payday", "You see it while you can still change it"],
  ["“Is this the latest version?”", "There’s only one"],
];

const QUESTIONS = [
  [
    "Do I have to type everyone in again?",
    "No. Import your staff list from a CSV file, up to 500 people at a time, with their areas, certifications and roles.",
  ],
  [
    "Can we keep our own names for things?",
    "Yes. Your areas, shifts, jobs, certifications and absences use the words your facility already uses.",
  ],
  [
    "What do staff need?",
    "An invitation from you and an email address. They can see their schedule in a web browser or on their phone.",
  ],
  [
    "Will staff see the schedule while I’m still working on it?",
    "No. Your changes stay a draft until you publish them.",
  ],
  [
    "Can I still get a spreadsheet out?",
    "Yes. Reports export to CSV and PDF, and you can print the schedule.",
  ],
];

type ScreenName = "hero" | "day" | "hours" | "log" | "build";

/** A web screen at both of its layouts; CSS shows the one that fits. */
function Screen({ name }: { name: ScreenName }) {
  return (
    <>
      <div className="landing-wide">
        <PagePicture name={name} size={name} />
      </div>
      <div className="landing-narrow">
        <PagePicture name={`${name}-m`} size={`${name}-m`} />
      </div>
    </>
  );
}

/** A picture of the app, told by its label. Nothing in it can be read or used on its own. */
function Illustration({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className} role="img" aria-label={label}>
      <div inert className="landing-illustration">
        {children}
      </div>
    </div>
  );
}

function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="landing-phone">
      <div className="landing-phone-screen">{children}</div>
    </div>
  );
}

/** What each phone is told when the other one answers, in the app's own words. */
const STAFF_NOTES = {
  "swap-approved": ["Swap approved", "The swap with Chloe Park was approved."],
  "swap-rejected": ["Swap declined", "The swap with Chloe Park was declined."],
  "claim-approved": ["Pickup request approved", "The schedule now shows the change."],
  "claim-rejected": ["Pickup request declined", "Your schedule stays as it was."],
};
const MANAGER_NOTES = {
  "swap-asked": ["Swap request to approve", "Ava Nguyen accepted Chloe Park's swap request."],
  "claim-asked": ["Pickup request to approve", "Ava Nguyen sent a pickup request."],
};

/** Notifications wait hidden, and LandingDemo shows the one a press sends. */
function PhoneNotes({ notes }: { notes: Record<string, string[]> }) {
  return Object.entries(notes).map(([note, [title, body]]) => (
    <div key={note} aria-hidden="true" className="landing-note" data-if={`note=${note}`} hidden>
      <Image
        src="/app-icon.png"
        alt=""
        width={38}
        height={38}
        loading="eager"
        fetchPriority="low"
        unoptimized
      />
      <span>
        <span className="landing-note-title">
          <strong>{title}</strong>
          <span>now</span>
        </span>
        {body}
      </span>
    </div>
  ));
}

function SectionIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="landing-intro">
      <h2 className="dg-font-brand-heading landing-title">{title}</h2>
      <p className="landing-lead">{children}</p>
    </div>
  );
}

export default function RootPage() {
  return (
    <LandingSessionGate>
      <div className="landing-page">
        <div className="landing-hero-gradient" aria-hidden="true" />

        <nav aria-label="Main" className="landing-nav landing-inner">
          <DubGridLockup fontSize={26} color="var(--dg-color-on-brand-text)" markTone="onBrand" />
          <div className="landing-nav-links">
            {NAV_SECTIONS.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="landing-nav-link">
                {section.label}
              </a>
            ))}
          </div>
          <div className="landing-nav-actions">
            <ThemeToggleButton onDarkSurface />
            <Link href="/login" prefetch={false} className="landing-btn-white dg-btn dg-btn-lg">
              Sign in
            </Link>
          </div>
        </nav>

        <header className="landing-hero landing-inner">
          <h1 className="dg-font-brand-heading landing-headline">
            Ditch the <br className="landing-phone-break" />
            <span className="landing-selected">
              spreadsheet.
              <span className="landing-selected-handle" aria-hidden="true" />
            </span>
          </h1>
          <p className="landing-lead">
            Staff scheduling for care facilities. The same people, the same shifts, and one schedule
            everybody can trust.
          </p>
          <Link href="/request-demo" className="landing-btn-navy dg-btn dg-btn-lg">
            Get a demo
          </Link>
        </header>

        <section
          aria-label="The same two weeks, before and after"
          className="landing-inner landing-inner-wide"
        >
          <CompareSlider before={<SpreadsheetBefore />} after={<Screen name="hero" />} />
        </section>

        <main>
          <section className="landing-section landing-inner">
            <h2 className="dg-font-brand-heading landing-title">What stops happening.</h2>
            <ul className="dg-font-brand-heading landing-replacements">
              {REPLACEMENTS.map(([before, after]) => (
                <li key={before}>
                  <s>{before}</s>
                  <strong>{after}</strong>
                </li>
              ))}
            </ul>
          </section>

          <section id="how-it-works" className="landing-section landing-inner">
            <SectionIntro title="Start with a blank grid. Let Auto-build fill it.">
              Schedule by hand, let Auto-build fill the open shifts, or do a bit of both. Look it
              over, change what you like, and publish when you’re ready.
            </SectionIntro>
            <BuilderDemo>
              <Screen name="build" />
            </BuilderDemo>
          </section>

          <section className="landing-band landing-band-soft">
            <div className="landing-inner">
              <SectionIntro title="Know who’s on, right now.">
                Every area, hour by hour. If a shift is short, you see it before the shift starts,
                not after.
              </SectionIntro>
              <Illustration
                className="landing-window"
                label="Tuesday in DubGrid: who works each area, hour by hour, with one evening shift still open"
              >
                <Screen name="day" />
              </Illustration>
            </div>
          </section>

          <section className="landing-section landing-inner">
            <SectionIntro title="Swaps without the sticky notes.">
              Staff claim open shifts and trade with each other. You say yes or no, and the schedule
              updates itself.
            </SectionIntro>
            <LandingDemo
              label="Requests on a staff member’s phone and a manager’s phone"
              className="landing-panel landing-phones"
            >
              <Phone>
                <PagePicture name="staff" size="phone" />
                <PhoneNotes notes={STAFF_NOTES} />
              </Phone>
              <Phone>
                <PagePicture name="mgr" size="phone" />
                <PhoneNotes notes={MANAGER_NOTES} />
              </Phone>
            </LandingDemo>
          </section>

          <section className="landing-section landing-inner">
            <SectionIntro title="Catch overtime while you can still fix it.">
              See who’s heading past 40 hours while the week is still ahead of you, not on payday.
            </SectionIntro>
            <Illustration
              className="landing-window"
              label="Hours these 2 weeks in DubGrid: Kenneth Crawford has 48 hours in one week"
            >
              <Screen name="hours" />
            </Illustration>
          </section>

          <section id="for-staff" className="landing-band landing-band-brand">
            <div className="landing-inner">
              <SectionIntro title="Nobody has to ask when they work next.">
                Staff open the app and see their shift, who they’re with, and exactly what changed.
              </SectionIntro>
              <div className="landing-phones">
                <Illustration label="Home in the DubGrid app: a day shift in progress, with 5 hours 19 minutes left">
                  <Phone>
                    <PagePicture name="home" size="phone" />
                  </Phone>
                </Illustration>
                <Illustration label="What changed in the DubGrid app: each changed day, before and after">
                  <Phone>
                    <div className="landing-sheet-stage">
                      <PagePicture name="home" size="phone" />
                      <div className="landing-bottom-sheet">
                        <PagePicture name="chg" size="phone" />
                      </div>
                    </div>
                  </Phone>
                </Illustration>
              </div>
            </div>
          </section>

          <section className="landing-section landing-inner">
            <SectionIntro title="You decide who can change what.">
              Staff see the schedule. Make someone an Admin, then switch on only what they need.
            </SectionIntro>
            <AccessDemo />
          </section>

          <section className="landing-section landing-inner">
            <SectionIntro title="No more “who moved my shift?”">
              Every change keeps a name, a date and a time.
            </SectionIntro>
            <Illustration
              className="landing-window"
              label="The activity log in DubGrid: who changed what, and when"
            >
              <Screen name="log" />
            </Illustration>
          </section>

          <section id="security" className="landing-section landing-inner">
            <h2 className="dg-font-brand-heading landing-title">
              And nobody emails the file around.
            </h2>
            <p className="landing-statement">
              DubGrid is <strong>invite only</strong>, with <strong>two-factor sign-in</strong>.
              People get an alert when their password or email changes, can see{" "}
              <strong>every device they’re signed in on</strong>, and lose access the moment you
              offboard them.
            </p>
          </section>

          <section id="questions" className="landing-section landing-section-last landing-inner">
            <h2 className="dg-font-brand-heading landing-title">Moving off the spreadsheet.</h2>
            <div>
              {QUESTIONS.map(([question, answer]) => (
                <details key={question} className="landing-question">
                  <summary className="dg-font-brand-heading">
                    {question}
                    <ChevronDown size={22} aria-hidden="true" />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>
        </main>

        <div className="landing-ending">
          <section aria-label="Get started" className="landing-inner landing-cta">
            <h2 className="dg-font-brand-heading landing-closing">
              Ready when
              <br />
              <span className="landing-selected">
                you are.
                <span className="landing-selected-handle" aria-hidden="true" />
              </span>
            </h2>
            <Link href="/request-demo" className="landing-btn-white dg-btn dg-btn-lg">
              Get a demo
            </Link>
          </section>

          <LandingFooter year={new Date().getFullYear()} />
        </div>
      </div>
    </LandingSessionGate>
  );
}
