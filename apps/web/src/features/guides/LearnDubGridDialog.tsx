"use client";

import { ChevronRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { fetchOnboardingStatus } from "@/features/onboarding/client/api";
import { GuideStage } from "./GuidePictures";
import { closeGuides, startGuide } from "./guide-store";
import { isLesson, type GuideGroup, type GuideId, type LessonId } from "./guides";
import { StartLesson } from "./lessons/StartLesson";

/** The tours and lessons this person can take. */
export function LearnDubGridDialog({
  groups,
  orgId,
  isInSandbox,
  canEdit,
}: {
  groups: GuideGroup[];
  orgId: string | null;
  isInSandbox: boolean;
  /** They edit the schedule, so previews show what only they see. */
  canEdit: boolean;
}) {
  const router = useRouter();
  const [shown, setShown] = useState<GuideId | undefined>(groups[0]?.guides[0]?.id);
  const [lesson, setLesson] = useState<LessonId | null>(null);
  const { data: seen } = useQuery({
    queryKey: ["guides-seen", orgId],
    queryFn: () => fetchOnboardingStatus(orgId!),
    enabled: orgId !== null && !isInSandbox,
    select: (status) => status.tooltipToursCompleted,
  });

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
    <Modal title="Learn DubGrid" onClose={closeGuides} style={{ maxWidth: 640 }}>
      {shown ? <GuideStage guide={shown} canEdit={canEdit} /> : null}
      <div className="dg-guide-list">
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="dg-guide-list__heading">{group.title}</h3>
            {group.guides.map((guide) => (
              <Button
                key={guide.id}
                type="button"
                className="dg-guide-list__row"
                onPointerEnter={() => setShown(guide.id)}
                onFocus={() => setShown(guide.id)}
                onClick={() => {
                  if (isLesson(guide.id)) {
                    setLesson(guide.id);
                    return;
                  }
                  startGuide(guide.id);
                  router.push(guide.path);
                }}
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
