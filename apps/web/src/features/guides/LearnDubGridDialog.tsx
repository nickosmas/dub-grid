"use client";

import { ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { closeGuides, startGuide } from "./guide-store";
import type { GuideGroup } from "./guides";

/** The tours and lessons this person can take. */
export function LearnDubGridDialog({ groups }: { groups: GuideGroup[] }) {
  const router = useRouter();

  return (
    <Modal title="Learn DubGrid" onClose={closeGuides} style={{ maxWidth: 480 }}>
      <div className="dg-guide-list">
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="dg-guide-list__heading">{group.title}</h3>
            {group.guides.map((guide) => (
              <Button
                key={guide.id}
                type="button"
                className="dg-guide-list__row"
                onClick={() => {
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
