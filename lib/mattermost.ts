import {
  CATEGORY_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  TicketCreatedNotificationInput,
  TicketStatusChangedNotificationInput,
  WebhookTicketCategory,
  WebhookTicketPriority,
  WebhookTicketStatus,
  escapeMarkdownInline,
  getAdminDashboardUrl,
  parseValidHttpUrl,
  postJsonWebhook,
  prependMention,
  toUnixTimestamp,
  truncateText,
} from "./ticket-webhook-common";

export type MattermostTicketPriority = WebhookTicketPriority;
export type MattermostTicketCategory = WebhookTicketCategory;
export type MattermostTicketStatus = WebhookTicketStatus;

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

export type MattermostTicketCreatedInput = TicketCreatedNotificationInput;
export type MattermostTicketStatusChangedInput =
  TicketStatusChangedNotificationInput;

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
    text: prependMention(
      process.env.MATTERMOST_WEBHOOK_MENTION,
      `:ticket: **Tiket Baru: ${ticket.code}** — ${escapeMarkdownInline(ticket.title)}`
    ),
    attachments: [
      {
        fallback: `Tiket baru ${ticket.code}: ${ticket.title} (Pelapor: ${reporterName}, Prioritas: ${priorityLabel}, Kategori: ${categoryLabel})`,
        color,
        title: `[${ticket.code}] ${ticket.title}`,
        ...(adminUrl ? { title_link: adminUrl } : {}),
        fields: [
          { short: true, title: "Pelapor", value: reporterName },
          { short: true, title: "Lokasi", value: reporterLocation },
          { short: true, title: "Prioritas", value: priorityLabel },
          { short: true, title: "Kategori", value: categoryLabel },
          { short: false, title: "Deskripsi Masalah", value: description },
        ],
        footer: "IT Helpdesk",
        ts: toUnixTimestamp(ticket.createdAt),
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
  const ticketDescription = input.ticketDescription?.trim()
    ? truncateText(input.ticketDescription)
    : "-";
  const noteText = input.note?.trim()
    ? `\n_${truncateText(input.note, 300)}_`
    : "";

  return {
    text: prependMention(
      process.env.MATTERMOST_WEBHOOK_MENTION,
      `:arrows_counterclockwise: **Status Tiket ${input.ticketCode} Berubah: ${fromLabel} → ${toLabel}** — ${escapeMarkdownInline(input.ticketTitle)}`
    ),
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
          {
            short: false,
            title: "Deskripsi Masalah",
            value: ticketDescription,
          },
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

  return postJsonWebhook(
    process.env.MATTERMOST_WEBHOOK_URL,
    "MATTERMOST_WEBHOOK_URL",
    "mattermost",
    enrichedPayload,
    options
  );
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
