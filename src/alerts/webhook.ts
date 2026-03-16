export interface WebhookPayload {
  event: "budgetWarning" | "budgetExceeded" | "anomaly";
  timestamp: string;
  keyName: string;
  team: string | null;
  details: {
    budgetName: string;
    period: "daily" | "monthly";
    limitDollars: number;
    consumedDollars: number;
    percentUsed: number;
  };
}

const debounceMap = new Map<string, number>();
const DEBOUNCE_MS = 3_600_000;

export async function sendBudgetAlert(
  webhookUrl: string,
  payload: WebhookPayload,
): Promise<boolean> {
  const debounceKey = `${payload.event}:${payload.keyName}`;
  const lastFired = debounceMap.get(debounceKey);
  const now = Date.now();

  if (lastFired && now - lastFired < DEBOUNCE_MS) {
    return false;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (response.ok) {
      debounceMap.set(debounceKey, now);
      return true;
    }

    console.error(`Webhook failed: ${response.status} ${response.statusText}`);
    return false;
  } catch (err) {
    console.error(`Webhook error: ${(err as Error).message}`);
    return false;
  }
}

export function clearDebounce(): void {
  debounceMap.clear();
}
