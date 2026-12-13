"use client";

import { useState } from "react";
import StepLayout from "../StepLayout";
import InviteEmployeeModal from "@/components/InviteEmployeeModal";
import { Button } from "@/components/Button";
import { useOrganizationData } from "@/hooks";

interface InviteTeamStepProps {
  onNext: () => void;
  onBack: () => void;
}

export default function InviteTeamStep({ onNext, onBack }: InviteTeamStepProps) {
  const { org, departments } = useOrganizationData();
  const [showInvite, setShowInvite] = useState(false);
  const [inviteCount, setInviteCount] = useState(0);

  if (!org) return null;

  return (
    <>
      <StepLayout
        title="Invite your team"
        description="Invite the people who’ll use DubGrid. You can always invite more later from People."
        onNext={onNext}
        onBack={onBack}
        nextLabel={inviteCount > 0 ? "Continue" : "Skip for now"}
      >
        <div className="dg-onb-invite">
          <Button
            type="button"
            className="dg-btn dg-btn-secondary"
            onClick={() => setShowInvite(true)}
          >
            Invite a teammate
          </Button>

          {inviteCount > 0 && (
            <p className="dg-onb-invite-count">
              {inviteCount} teammate{inviteCount > 1 ? "s" : ""} invited.
            </p>
          )}
        </div>
      </StepLayout>

      {showInvite && (
        <InviteEmployeeModal
          employee={null}
          showOffScheduleNote={false}
          orgId={org.id}
          departments={departments}
          onClose={() => setShowInvite(false)}
          onInvited={() => {
            setInviteCount((count) => count + 1);
            setShowInvite(false);
          }}
        />
      )}
    </>
  );
}
