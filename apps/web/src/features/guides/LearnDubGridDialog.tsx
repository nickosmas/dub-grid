"use client";

import { ChevronRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { Banner } from "@/components/ui/Banner";
import { useConfirmLeave } from "@/components/NavigationGuardProvider";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { fetchOnboardingStatus } from "@/features/onboarding/client/api";
import { GuideStage } from "./GuidePictures";
import { closeGuides, startGuide, useGuideState } from "./guide-store";
import { isLesson, pathOf, type GuideId, type GuideTopic, type LessonId } from "./guides";
import { StartLesson } from "./lessons/StartLesson";

/** The tours and lessons this person can take. */
export function LearnDubGridDialog({
  topics,
  orgId,
  isInSandbox,
  canEdit,
}: {
  topics: GuideTopic[];
  orgId: string | null;
  isInSandbox: boolean;
  /** They edit the schedule, so previews show what only they see. */
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const confirmLeave = useConfirmLeave();
  const [path, setPath] = useState(
    () => topics.find((topic) => pathname.startsWith(topic.path))?.path ?? topics[0]?.path,
  );
  const topic = topics.find((candidate) => candidate.path === path) ?? topics[0];
  const [pointedAt, setPointedAt] = useState<GuideId | null>(null);
  const { isLessonMissing } = useGuideState();
  const [lesson, setLesson] = useState<LessonId | null>(null);
  const { data: seen } = useQuery({
    queryKey: ["guides-seen", orgId],
    queryFn: () => fetchOnboardingStatus(orgId!),
    enabled: orgId !== null && !isInSandbox,
    select: (status) => status.tooltipToursCompleted,
  });

  if (!topic) return null;
  const shown = pointedAt ?? topic.groups[0]?.guides[0]?.id;

  if (lesson) {
    return (
      <StartLesson
        lesson={lesson}
        orgId={orgId}
        isInSandbox={isInSandbox}
        knowsSandbox={Boolean(seen?.sandbox)}
      />
    );
  }

  return (
    <Modal title="Learn DubGrid" onClose={closeGuides} style={{ maxWidth: 720 }}>
      {isLessonMissing ? (
        <Banner tone="info" role="status" className="mb-4">
          We couldn&rsquo;t set up that lesson for your organization. You can take any lesson listed
          here.
        </Banner>
      ) : null}
      {shown ? <GuideStage guide={shown} canEdit={canEdit} /> : null}
      {topics.length > 1 ? (
        <UnderlineTabs
          aria-label="Pages"
          idPrefix="learn"
          className="mb-4"
          items={topics.map(({ path: value, title: label }) => ({ value, label }))}
          value={topic.path}
          onChange={(next) => {
            setPath(next);
            setPointedAt(null);
          }}
        />
      ) : null}
      <div
        className="dg-guide-list"
        {...(topics.length > 1 ? underlineTabPanelProps("learn", topic.path) : {})}
      >
        {topic.groups.map((group) => (
          <section key={group.title}>
            <h3 className="dg-guide-list__heading">{group.title}</h3>
            {group.guides.map((guide) => (
              <Button
                key={guide.id}
                type="button"
                className="dg-guide-list__row"
                onPointerEnter={() => setPointedAt(guide.id)}
                onFocus={() => setPointedAt(guide.id)}
                onClick={() =>
                  confirmLeave(() => {
                    if (isLesson(guide.id)) {
                      setLesson(guide.id);
                      return;
                    }
                    startGuide(guide.id);
                    router.push(pathOf(guide.id));
                  })
                }
              >
                <span>
                  <span className="dg-guide-list__title">{guide.title}</span>
                  <span className="dg-guide-list__description">{guide.description}</span>
                </span>
                <ChevronRight aria-hidden size={16} />
              </Button>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}
