import type {
  MobileManagementUser,
  MobilePerson,
  MobileProfileChangeRequest,
} from "@dubgrid/contracts";
import { resolveAvatarSeed } from "../../../shared/lib/avatar-tone";

export type RequesterFace = { id: string; avatarColor: number | null | undefined };

/** The face of whoever asked, in the color their row in People has. */
export function requesterFace(
  request: Pick<MobileProfileChangeRequest, "id" | "requesterEmployeeId" | "requesterUserId">,
  people: readonly MobilePerson[],
  managementUsers: readonly MobileManagementUser[],
): RequesterFace {
  const { requesterEmployeeId: id, requesterUserId: userId } = request;
  const person =
    people.find((row) => row.id === id || (userId != null && row.userId === userId)) ??
    managementUsers.find((row) => userId != null && row.userId === userId);
  return {
    id: person ? resolveAvatarSeed(person) : (userId ?? id ?? request.id),
    avatarColor: person?.avatarColor,
  };
}
