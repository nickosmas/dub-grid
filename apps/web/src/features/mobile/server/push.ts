import {
  deliverMobilePushNotifications,
  type ExpoPushOutcome,
  isAccountWidePushType,
  isPushEligibleNotificationType,
  isRetryablePushStatus,
  type MobilePushPayload,
  type MobilePushPlatform,
  MobilePushDeliveryError,
} from "@dubgrid/mobile-api-core";
import {
  disableMobilePushTokens,
  fetchActiveMobilePushTokenRows,
  recordMobilePushTickets,
  upsertMobilePushTokenRow,
} from "@dubgrid/data-access";
import { fetchWithTimeout, isRequestTimeout } from "@/lib/fetch-with-timeout";
import { withDeliveryRetries } from "@/lib/delivery-retry";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";
import { serverEnv } from "@/lib/env.server";

export async function upsertMobilePushToken(input: {
  userId: string;
  orgId: string;
  platform: MobilePushPlatform;
  expoPushToken: string;
  disabled?: boolean;
  sessionId?: string | null;
}): Promise<void> {
  await upsertMobilePushTokenRow(getServiceClient(), input);
}

export const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";

export function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (serverEnv?.EXPO_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${serverEnv?.EXPO_ACCESS_TOKEN}`;
  }
  return headers;
}

async function postToExpo(messages: unknown[]) {
  const response = await fetchWithTimeout(EXPO_PUSH_SEND_URL, {
    method: "POST",
    headers: expoHeaders(),
    body: JSON.stringify(messages),
  });
  const body = (await response.json().catch(() => null)) as { data?: ExpoPushOutcome[] } | null;
  return { ok: response.ok, status: response.status, tickets: body?.data ?? null };
}

export async function sendMobilePushNotifications(
  userId: string,
  orgId: string | null,
  payload: MobilePushPayload,
  options: { accountWide?: boolean } = {},
): Promise<void> {
  const serviceClient = getServiceClient();

  try {
    const delivery = await deliverMobilePushNotifications(
      {
        userId,
        orgId,
        payload,
        accountWide: options.accountWide,
      },
      {
        fetchPushTokens: ({ userId: targetUserId, orgId: targetOrgId }) =>
          fetchActiveMobilePushTokenRows(serviceClient, {
            userId: targetUserId,
            orgId: targetOrgId,
          }),
        sendMessages: (messages) =>
          withDeliveryRetries(
            () => postToExpo(messages),
            // A push that ran out of time may still have landed, so it isn't sent twice.
            ({ value, error }) =>
              (error !== undefined && !isRequestTimeout(error)) ||
              (!!value && !value.ok && isRetryablePushStatus(value.status)),
          ),
      },
    );
    await Promise.all([
      disableMobilePushTokens(serviceClient, delivery.unregisteredTokens),
      recordMobilePushTickets(serviceClient, delivery.receipts),
    ]);
  } catch (error) {
    if (error instanceof MobilePushDeliveryError) {
      logger.error({ status: error.status, userId, orgId }, error.message);
      return;
    }

    logger.error({ err: error, userId, orgId }, "Expo push request failed");
  }
}

export { isAccountWidePushType, isPushEligibleNotificationType };
