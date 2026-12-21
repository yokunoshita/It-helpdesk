export type WebhookTicketPriority = "LOW" | "MEDIUM" | "HIGH";
export type WebhookTicketCategory =
  | "HARDWARE"
  | "SOFTWARE"
  | "NETWORK"
  | "ACCOUNT"
  | "OTHER";
export type WebhookTicketStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING"
  | "CLOSED";

export type TicketCreatedNotificationInput = {
  code: string;
  title: string;
  description: string;
  priority: WebhookTicketPriority;
  category: WebhookTicketCategory;
  reporterName?: string | null;
  reporterLocation?: string | null;
  createdAt?: Date | string;
};

export type TicketStatusChangedNotificationInput = {
  ticketCode: string;
  ticketTitle: string;
  ticketDescription?: string | null;
  fromStatus: WebhookTicketStatus;
  toStatus: WebhookTicketStatus;
  changedBy?: string | null;
  reporterName?: string | null;
  note?: string | null;
  changedAt?: Date | string;
};

export const DEFAULT_WEBHOOK_TIMEOUT_MS = 5000;
export const MAX_WEBHOOK_BODY_LENGTH = 800;

export const PRIORITY_LABELS: Record<WebhookTicketPriority, string> = {
  LOW: "Rendah (LOW)",
  MEDIUM: "Sedang (MEDIUM)",
  HIGH: "Tinggi (HIGH)",
};

export const PRIORITY_COLORS: Record<WebhookTicketPriority, string> = {
  LOW: "#3B82F6",
  MEDIUM: "#F59E0B",
  HIGH: "#EF4444",
};

export const CATEGORY_LABELS: Record<WebhookTicketCategory, string> = {
  HARDWARE: "Hardware",
  SOFTWARE: "Software",
  NETWORK: "Jaringan",
  ACCOUNT: "Akun",
  OTHER: "Lainnya",
};

export const STATUS_LABELS: Record<WebhookTicketStatus, string> = {
  OPEN: "Baru",
  IN_PROGRESS: "Dikerjakan",
  WAITING: "Menunggu",
  CLOSED: "Selesai",
};

export const STATUS_COLORS: Record<WebhookTicketStatus, string> = {
  OPEN: "#6366F1",
  IN_PROGRESS: "#3B82F6",
  WAITING: "#F59E0B",
  CLOSED: "#10B981",
};

export const truncateText = (
  value: string,
  maxLength = MAX_WEBHOOK_BODY_LENGTH
): string => {
  const normalized = value.trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3)}...`;
};

export const escapeMarkdownInline = (value: string): string =>
  value.replace(/([\\`*_{}[\]()#+\-!|>])/g, "\\$1");

export const parseValidHttpUrl = (rawUrl: string | undefined): string | null => {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
};

export const getAdminDashboardUrl = (): string | undefined => {
  const baseUrl = parseValidHttpUrl(
    process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL
  );
  if (!baseUrl) return undefined;
  return `${baseUrl.replace(/\/+$/, "")}/admin`;
};

export const toUnixTimestamp = (value?: Date | string): number | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return Math.floor(date.getTime() / 1000);
};

export const toIsoTimestamp = (value?: Date | string): string | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
};

export const hexColorToInt = (hexColor: string): number => {
  const normalized = hexColor.replace(/^#/, "");
  const parsed = Number.parseInt(normalized, 16);
  return Number.isFinite(parsed) ? parsed : 0x3b82f6;
};

export const prependMention = (
  rawMention: string | undefined,
  text: string
): string => {
  const mention = rawMention?.trim();
  return mention ? `${mention} ${text}` : text;
};

export type DiscordAllowedMentions = {
  parse: string[];
  users?: string[];
  roles?: string[];
};

export const buildDiscordAllowedMentions = (
  rawMention: string | undefined
): DiscordAllowedMentions => {
  const mention = rawMention?.trim();
  if (!mention) {
    return { parse: [] };
  }

  const users = Array.from(
    new Set(Array.from(mention.matchAll(/<@!?(\d+)>/g), (m) => m[1]))
  );
  const roles = Array.from(
    new Set(Array.from(mention.matchAll(/<@&(\d+)>/g), (m) => m[1]))
  );
  const hasEveryoneOrHere = /(?:^|\s)@(?:everyone|here)(?=\s|$)/i.test(mention);

  return {
    parse: hasEveryoneOrHere ? ["everyone"] : [],
    ...(users.length > 0 ? { users } : {}),
    ...(roles.length > 0 ? { roles } : {}),
  };
};

export const postJsonWebhook = async (
  rawUrl: string | undefined,
  envVarName: string,
  logPrefix: string,
  payload: unknown,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<boolean> => {
  if (!rawUrl?.trim()) {
    return false;
  }

  const webhookUrl = parseValidHttpUrl(rawUrl);
  if (!webhookUrl) {
    console.error(
      `[${logPrefix}] Invalid ${envVarName}, skipping webhook.`
    );
    return false;
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WEBHOOK_TIMEOUT_MS;

  try {
    const response = await fetchFn(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const responseText = await response.text().catch(() => "");
      console.error(
        `[${logPrefix}] Webhook request failed with status ${response.status}: ${responseText.slice(0, 300)}`
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error(
      `[${logPrefix}] Failed to send webhook notification:`,
      error
    );
    return false;
  }
};
