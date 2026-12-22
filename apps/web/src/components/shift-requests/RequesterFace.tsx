"use client";

import { PersonAvatar, type AvatarPerson } from "@/components/ui/person-avatar";
import type { ShiftRequest } from "@/types";

export const REQUESTER_FACE_SIZE = 32;

/** Whose face leads a request's row: the person who asked. */
export type RequesterOf = (request: ShiftRequest) => AvatarPerson;

/** A list of only the viewer's own requests would repeat their one face, so it shows none. */
export function showsRequesterFaces(
  requests: readonly Pick<ShiftRequest, "requesterEmpId">[],
  viewerEmpId: string | null,
): boolean {
  return requests.some((request) => request.requesterEmpId !== viewerEmpId);
}

export function RequesterFace({
  request,
  requesterOf,
}: {
  request: ShiftRequest;
  requesterOf: RequesterOf;
}) {
  return (
    <PersonAvatar
      person={requesterOf(request)}
      name={request.requesterName}
      size={REQUESTER_FACE_SIZE}
    />
  );
}
