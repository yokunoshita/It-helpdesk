export type MattermostTicketPriority = "LOW" | "MEDIUM" | "HIGH";
export type MattermostTicketCategory =
  | "HARDWARE"
  | "SOFTWARE"
  | "NETWORK"
  | "ACCOUNT"
  | "OTHER";
export type MattermostTicketStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING"
  | "CLOSED";

export type MattermostAttachmentField = {
  short?: boolean;
  title: string;
  value: string;
};

export type MattermostAttachment = {
  fallback: string;
  color?: string;
  pretext?: string;
  title?: string;
  title_link?: string;
  text?: string;
  fields?: MattermostAttachmentField[];
  footer?: string;
  ts?: number;
};

export type MattermostPayload = {
  text?: string;
  username?: string;
  icon_url?: string;
  channel?: string;
  attachments?: MattermostAttachment[];
};

export type MattermostTicketCreatedInput = {
  code: string;
  title: string;
  description: string;
  priority: MattermostTicketPriority;
  category: MattermostTicketCategory;
  reporterName?: string | null;
  reporterLocation?: string | null;
  createdAt?: Date | string;
};

export type MattermostNewMessageInput = {
  ticketCode: string;
  ticketTitle: string;
  ticketStatus?: MattermostTicketStatus;
  reporterName?: string | null;
  sender: "user" | "admin";
  senderName?: string | null;
  message: string;
  attachmentUrl?: string | null;
  attachmentCaption?: string | null;
  attachmentFileName?: string | null;
  createdAt?: Date | string;
};

export type MattermostTicketStatusChangedInput = {
  ticketCode: string;
  ticketTitle: string;
  fromStatus: MattermostTicketStatus;
  toStatus: MattermostTicketStatus;
  changedBy?: string | null;
  reporterName?: string | null;
  note?: string | null;
  changedAt?: Date | string;
};

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_BODY_LENGTH = 800;

const PRIORITY_LABELS: Record<MattermostTicketPriority, string> = {
  LOW: "Rendah (LOW)",
  MEDIUM: "Sedang (MEDIUM)",
  HIGH: "Tinggi (HIGH)",
};

const PRIORITY_COLORS: Record<MattermostTicketPriority, string> = {
  LOW: "#3B82F6",
  MEDIUM: "#F59E0B",
  HIGH: "#EF4444",
};

const CATEGORY_LABELS: Record<MattermostTicketCategory, string> = {
  HARDWARE: "Hardware",
  SOFTWARE: "Software",
  NETWORK: "Jaringan",
  ACCOUNT: "Akun",
  OTHER: "Lainnya",
};

const STATUS_LABELS: Record<MattermostTicketStatus, string> = {
  OPEN: "Baru",
  IN_PROGRESS: "Dikerjakan",
  WAITING: "Menunggu",
  CLOSED: "Selesai",
};

const STATUS_COLORS: Record<MattermostTicketStatus, string> = {
  OPEN: "#6366F1",
  IN_PROGRESS: "#3B82F6",
  WAITING: "#F59E0B",
  CLOSED: "#10B981",
};

const truncateText = (value: string, maxLength = MAX_BODY_LENGTH): string => {
  const normalized = value.trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3)}...`;
};

const escapeMarkdownInline = (value: string): string =>
  value.replace(/([\\`*_{}[\]()#+\-!|>])/g, "\\$1");

const parseValidHttpUrl = (rawUrl: string | undefined): string | null => {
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

const getAdminDashboardUrl = (): string | undefined => {
  const baseUrl = parseValidHttpUrl(
    process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL
  );
  if (!baseUrl) return undefined;
  return `${baseUrl.replace(/\/+$/, "")}/admin`;
};

const toUnixTimestamp = (value?: Date | string): number | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return Math.floor(date.getTime() / 1000);
};

export const shouldNotifyMattermostForSender = (
  sender: "user" | "admin"
): boolean => {
  if (sender === "user") return true;
  return process.env.MATTERMOST_NOTIFY_ADMIN_MESSAGES?.trim().toLowerCase() === "true";
};

export const buildTicketCreatedPayload = (
  ticket: MattermostTicketCreatedInput
): MattermostPayload => {
  const reporterName = ticket.reporterName?.trim() || "Pelapor";
  const reporterLocation = ticket.reporterLocation?.trim() || "-";
  const priorityLabel = PRIORITY_LABELS[ticket.priority] ?? ticket.priority;
  const categoryLabel = CATEGORY_LABELS[ticket.category] ?? ticket.category;
  const color = PRIORITY_COLORS[ticket.priority] ?? "#3B82F6";
  const adminUrl = getAdminDashboardUrl();
  const description = truncateText(ticket.description || "-");

  return {
    text: `:ticket: **Tiket Baru: ${ticket.code}** — ${escapeMarkdownInline(ticket.title)}`,
    attachments: [
      {
        fallback: `Tiket baru ${ticket.code}: ${ticket.title} (Pelapor: ${reporterName}, Prioritas: ${priorityLabel}, Kategori: ${categoryLabel})`,
        color,
        title: `[${ticket.code}] ${ticket.title}`,
        ...(adminUrl ? { title_link: adminUrl } : {}),
        text: description,
        fields: [
          { short: true, title: "Pelapor", value: reporterName },
          { short: true, title: "Lokasi", value: reporterLocation },
          { short: true, title: "Prioritas", value: priorityLabel },
          { short: true, title: "Kategori", value: categoryLabel },
        ],
        footer: "IT Helpdesk",
        ts: toUnixTimestamp(ticket.createdAt),
      },
    ],
  };
};

export const buildNewMessagePayload = (
  input: MattermostNewMessageInput
): MattermostPayload => {
  const senderLabel =
    input.sender === "admin"
      ? `${input.senderName?.trim() || "Admin"} (Admin)`
      : input.reporterName?.trim() || "Pelapor";
  const statusLabel = input.ticketStatus
    ? STATUS_LABELS[input.ticketStatus] ?? input.ticketStatus
    : "-";
  const adminUrl = getAdminDashboardUrl();

  const cleanMessage = input.message.trim();
  const attachmentLabel =
    input.attachmentFileName?.trim() ||
    input.attachmentCaption?.trim() ||
    (input.attachmentUrl ? "Gambar / File" : "");

  const bodyText = cleanMessage
    ? truncateText(cleanMessage)
    : attachmentLabel
      ? `_Mengirim lampiran: ${attachmentLabel}_`
      : "-";

  const fields: MattermostAttachmentField[] = [
    { short: true, title: "Pengirim", value: senderLabel },
    { short: true, title: "Status Tiket", value: statusLabel },
  ];

  if (attachmentLabel) {
    fields.push({
      short: false,
      title: "Lampiran",
      value: attachmentLabel,
    });
  }

  return {
    text: `:speech_balloon: **Pesan Baru di Tiket ${input.ticketCode}** — ${escapeMarkdownInline(input.ticketTitle)}`,
    attachments: [
      {
        fallback: `Pesan baru di tiket ${input.ticketCode} (${input.ticketTitle}) dari ${senderLabel}: ${bodyText}`,
        color: "#6366F1",
        title: `[${input.ticketCode}] ${input.ticketTitle}`,
        ...(adminUrl ? { title_link: adminUrl } : {}),
        text: bodyText,
        fields,
        footer: "IT Helpdesk",
        ts: toUnixTimestamp(input.createdAt),
      },
    ],
  };
};

export const buildTicketStatusChangedPayload = (
  input: MattermostTicketStatusChangedInput
): MattermostPayload => {
  const fromLabel = STATUS_LABELS[input.fromStatus] ?? input.fromStatus;
  const toLabel = STATUS_LABELS[input.toStatus] ?? input.toStatus;
  const changedByLabel = input.changedBy?.trim() || "Sistem";
  const reporterLabel = input.reporterName?.trim() || "Pelapor";
  const color = STATUS_COLORS[input.toStatus] ?? "#3B82F6";
  const adminUrl = getAdminDashboardUrl();
  const noteText = input.note?.trim()
    ? `\n_${truncateText(input.note, 300)}_`
    : "";

  return {
    text: `:arrows_counterclockwise: **Status Tiket ${input.ticketCode} Berubah: ${fromLabel} → ${toLabel}** — ${escapeMarkdownInline(input.ticketTitle)}`,
    attachments: [
      {
        fallback: `Status tiket ${input.ticketCode} (${input.ticketTitle}) berubah dari ${fromLabel} ke ${toLabel} oleh ${changedByLabel}`,
        color,
        title: `[${input.ticketCode}] ${input.ticketTitle}`,
        ...(adminUrl ? { title_link: adminUrl } : {}),
        text: `Status berubah dari **${fromLabel}** ke **${toLabel}**${noteText}`,
        fields: [
          { short: true, title: "Status Sebelumnya", value: fromLabel },
          { short: true, title: "Status Baru", value: toLabel },
          { short: true, title: "Diubah Oleh", value: changedByLabel },
          { short: true, title: "Pelapor", value: reporterLabel },
        ],
        footer: "IT Helpdesk",
        ts: toUnixTimestamp(input.changedAt),
      },
    ],
  };
};

export const sendMattermostWebhook = async (
  payload: MattermostPayload,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<boolean> => {
  const rawWebhookUrl = process.env.MATTERMOST_WEBHOOK_URL;
  if (!rawWebhookUrl?.trim()) {
    return false;
  }

  const webhookUrl = parseValidHttpUrl(rawWebhookUrl);
  if (!webhookUrl) {
    console.error("[mattermost] Invalid MATTERMOST_WEBHOOK_URL, skipping webhook.");
    return false;
  }

  const channel = process.env.MATTERMOST_WEBHOOK_CHANNEL?.trim();
  const username =
    process.env.MATTERMOST_WEBHOOK_USERNAME?.trim() || "IT Helpdesk";
  const iconUrl = parseValidHttpUrl(process.env.MATTERMOST_WEBHOOK_ICON_URL);

  const enrichedPayload: MattermostPayload = {
    ...payload,
    username: payload.username || username,
    ...(channel ? { channel } : {}),
    ...(iconUrl ? { icon_url: iconUrl } : {}),
  };

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchFn(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(enrichedPayload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const responseText = await response.text().catch(() => "");
      console.error(
        `[mattermost] Webhook request failed with status ${response.status}: ${responseText.slice(0, 300)}`
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("[mattermost] Failed to send webhook notification:", error);
    return false;
  }
};

export const notifyMattermostTicketCreated = async (
  ticket: MattermostTicketCreatedInput
): Promise<boolean> => {
  try {
    return await sendMattermostWebhook(buildTicketCreatedPayload(ticket));
  } catch (error) {
    console.error("[mattermost] Unexpected error on ticket_created:", error);
    return false;
  }
};

export const notifyMattermostNewMessage = async (
  input: MattermostNewMessageInput
): Promise<boolean> => {
  if (!shouldNotifyMattermostForSender(input.sender)) {
    return false;
  }
  try {
    return await sendMattermostWebhook(buildNewMessagePayload(input));
  } catch (error) {
    console.error("[mattermost] Unexpected error on new_message:", error);
    return false;
  }
};

export const notifyMattermostTicketStatusChanged = async (
  input: MattermostTicketStatusChangedInput
): Promise<boolean> => {
  if (input.fromStatus === input.toStatus) {
    return false;
  }
  try {
    return await sendMattermostWebhook(buildTicketStatusChangedPayload(input));
  } catch (error) {
    console.error(
      "[mattermost] Unexpected error on ticket_status_changed:",
      error
    );
    return false;
  }
};
