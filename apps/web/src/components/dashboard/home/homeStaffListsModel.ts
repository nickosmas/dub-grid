import { isOwnShiftRequest } from "@dubgrid/domain";
import type { AvatarPerson } from "@/components/ui/person-avatar";
import {
  describeRequest,
  formatHomeDay,
  isOpenShiftAsk,
  type HomeCardTone,
} from "./homeShiftCardModel";

/** A shift the viewer can take, as the Home already finds them. */
export interface HomeOpenShiftInput<Payload> {
  key: string;
  dateKey: string;
  title: string;
  time: string | null;
  detail: string | null;
  sortTime: string;
  payload: Payload;
}

/** A teammate's request that waits on the viewer. */
export interface HomeAskInput<Payload> {
  key: string;
  dateKey: string;
  requesterName: string;
  requester: AvatarPerson;
  type: "pickup" | "swap" | "calloff";
  shiftLabel: string;
  time: string | null;
  /** Both shifts of a swap, each with its day; a cover asks about just one. */
  swap?: string | null;
  payload: Payload;
}

/** One of the viewer's own requests. */
export interface HomeOwnRequestInput {
  id: string;
  type: "pickup" | "swap" | "calloff";
  status: string;
  requesterEmpId: string;
  requesterShiftDate: string;
  targetName: string | null;
  parentRequestId?: string | null;
  absenceTypeId?: number | null;
  shiftLabel: string;
  /** The shift a swap would give, with its day. */
  swapFor?: string | null;
}

export type HomeListRow<Payload> =
  | {
      kind: "open";
      key: string;
      dateKey: string;
      title: string;
      meta: string;
      payload: Payload;
    }
  | {
      kind: "ask";
      key: string;
      person: AvatarPerson;
      personName: string;
      dateKey: string;
      title: string;
      meta: string;
      payload: Payload;
    }
  | {
      kind: "mine";
      key: string;
      dateKey: string;
      title: string;
      meta: string;
      pill: { label: string; tone: HomeCardTone };
    };

export interface HomeStaffLists<OpenPayload, AskPayload> {
  open: HomeListRow<OpenPayload>[];
  /** Teammates' asks waiting on the viewer: Needs you, at the top of the Home. */
  asks: HomeListRow<AskPayload>[];
  /** The viewer's own requests. */
  requests: HomeListRow<AskPayload>[];
}

const ACTIVE = new Set(["open", "pending_approval"]);

const OWN_VERB: Record<HomeOwnRequestInput["type"], string> = {
  swap: "Swap",
  pickup: "Give away",
  calloff: "Call off",
};

function ownVerb(request: HomeOwnRequestInput): string {
  if (isOpenShiftAsk(request)) return "Pick up";
  if (request.type === "pickup" && request.absenceTypeId != null) return "Ask to cover";
  return OWN_VERB[request.type];
}

/** The other side of a swap; the pill already names the teammate while it waits on them. */
function swapMeta(request: HomeOwnRequestInput, toManager: boolean): string {
  if (request.type !== "swap") return "";
  const partner = toManager ? request.targetName : null;
  if (request.swapFor) return `For ${partner ? `${partner}'s` : "their"} ${request.swapFor}`;
  return partner ? `With ${partner}` : "";
}

/**
 * The Home's lists: teammates' asks waiting on the viewer (Needs you, at the
 * top of the page), then under the shift card the shifts to take and the
 * viewer's own requests (61c).
 */
export function buildHomeStaffLists<OpenPayload, AskPayload>(input: {
  viewerId: string | null;
  open: readonly HomeOpenShiftInput<OpenPayload>[];
  asks: readonly HomeAskInput<AskPayload>[];
  own: readonly HomeOwnRequestInput[];
}): HomeStaffLists<OpenPayload, AskPayload> {
  const open = [...input.open]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.sortTime.localeCompare(b.sortTime))
    .map((item) => ({
      kind: "open" as const,
      key: item.key,
      dateKey: item.dateKey,
      title: `${formatHomeDay(item.dateKey)} · ${item.title}`,
      meta: [item.time, item.detail].filter(Boolean).join(" · "),
      payload: item.payload,
    }));

  const asks = [...input.asks]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((ask) => ({
      kind: "ask" as const,
      key: ask.key,
      person: ask.requester,
      personName: ask.requesterName,
      dateKey: ask.dateKey,
      title:
        ask.type === "swap"
          ? `${ask.requesterName} asks to swap`
          : `${ask.requesterName} asks you to cover`,
      meta:
        ask.swap ??
        [`${formatHomeDay(ask.dateKey)} · ${ask.shiftLabel}`, ask.time].filter(Boolean).join(" · "),
      payload: ask.payload,
    }));

  const mine = input.own
    .filter((request) => isOwnShiftRequest(request, input.viewerId) && ACTIVE.has(request.status))
    .sort((a, b) => a.requesterShiftDate.localeCompare(b.requesterShiftDate))
    .map((request) => {
      const described = describeRequest(request);
      const toManager = described.waiting === "Waiting for a manager";
      return {
        kind: "mine" as const,
        key: request.id,
        dateKey: request.requesterShiftDate,
        title: `${ownVerb(request)} ${formatHomeDay(request.requesterShiftDate)} · ${request.shiftLabel}`,
        meta: swapMeta(request, toManager),
        pill: { label: described.waiting, tone: (toManager ? "amber" : "quiet") as HomeCardTone },
      };
    });

  return {
    open,
    asks,
    requests: mine,
  };
}
