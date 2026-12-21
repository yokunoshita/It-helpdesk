import {
  CATEGORY_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  TicketCreatedNotificationInput,
  TicketStatusChangedNotificationInput,
  buildDiscordAllowedMentions,
  hexColorToInt,
  parseValidHttpUrl,
  postJsonWebhook,
  toIsoTimestamp,
  truncateText,
} from "./ticket-webhook-common";

export type DiscordEmbedField = {
  name: string;
  value: string;
  inline?: boolean;
};

export type DiscordEmbed = {
  title?: string;
  url?: string;
  description?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
};

export type DiscordPayload = {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: DiscordEmbed[];
  allowed_mentions?: {
    parse?: string[];
    users?: string[];
    roles?: string[];
  };
};

export type DiscordTicketCreatedInput = TicketCreatedNotificationInput;
export type DiscordTicketStatusChangedInput =
  TicketStatusChangedNotificationInput;

const DISCORD_MAX_TITLE_LENGTH = 256;

const DISCORD_SPACER_FIELD: DiscordEmbedField = {
  name: "\u200b",
  value: "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0",
  inline: true,
};

const nonEmptyField = (value: string | null | undefined, fallback = "-") => {
  const trimmed = value?.trim();
  return trimmed ? truncateText(trimmed, 1024) : fallback;
};

export const buildDiscordTicketCreatedPayload = (
  ticket: DiscordTicketCreatedInput
): DiscordPayload => {
  const reporterName = nonEmptyField(ticket.reporterName, "Pelapor");
  const reporterLocation = nonEmptyField(ticket.reporterLocation, "-");
  const priorityLabel = PRIORITY_LABELS[ticket.priority] ?? ticket.priority;
  const categoryLabel = CATEGORY_LABELS[ticket.category] ?? ticket.category;
  const color = hexColorToInt(PRIORITY_COLORS[ticket.priority] ?? "#3B82F6");
  const description = truncateText(ticket.description || "-");
  const timestamp = toIsoTimestamp(ticket.createdAt);

  const mention = process.env.DISCORD_WEBHOOK_MENTION;
  const safeMention = mention?.trim() ? ` ${mention.trim()}` : "";

  return {
    content: `🎫 **Tiket Baru**${safeMention} !!`,
    allowed_mentions: buildDiscordAllowedMentions(mention),
    embeds: [
      {
        title: truncateText(
          `[${ticket.code}] ${ticket.title}`,
          DISCORD_MAX_TITLE_LENGTH
        ),
        color,
        fields: [
          { name: "Pelapor", value: reporterName, inline: true },
          DISCORD_SPACER_FIELD,
          { name: "Lokasi", value: reporterLocation, inline: true },
          { name: "Prioritas", value: priorityLabel, inline: true },
          DISCORD_SPACER_FIELD,
          { name: "Kategori", value: categoryLabel, inline: true },
          { name: "Masalah", value: description, inline: false },
        ],
        footer: { text: "IT Helpdesk" },
        ...(timestamp ? { timestamp } : {}),
      },
    ],
  };
};

export const buildDiscordTicketStatusChangedPayload = (
  input: DiscordTicketStatusChangedInput
): DiscordPayload => {
  const fromLabel = STATUS_LABELS[input.fromStatus] ?? input.fromStatus;
  const toLabel = STATUS_LABELS[input.toStatus] ?? input.toStatus;
  const changedByLabel = nonEmptyField(input.changedBy, "Sistem");
  const reporterLabel = nonEmptyField(input.reporterName, "Pelapor");
  const color = hexColorToInt(STATUS_COLORS[input.toStatus] ?? "#3B82F6");
  const ticketDescription = nonEmptyField(input.ticketDescription, "-");
  const noteText = input.note?.trim()
    ? `\n_${truncateText(input.note, 300)}_`
    : "";
  const timestamp = toIsoTimestamp(input.changedAt);

  const mention = process.env.DISCORD_WEBHOOK_MENTION;
  const safeMention = mention?.trim() ? ` ${mention.trim()}` : "";

  return {
    content: `🔄 **Status Tiket ${input.ticketCode} Berubah**${safeMention} !!`,
    allowed_mentions: buildDiscordAllowedMentions(mention),
    embeds: [
      {
        title: truncateText(
          `[${input.ticketCode}] ${input.ticketTitle}`,
          DISCORD_MAX_TITLE_LENGTH
        ),
        color,
        fields: [
          { name: "Status Sebelumnya", value: fromLabel, inline: true },
          DISCORD_SPACER_FIELD,
          { name: "Status Baru", value: toLabel, inline: true },
          { name: "Pelapor", value: reporterLabel, inline: true },
          DISCORD_SPACER_FIELD,
          { name: "Diubah Oleh", value: changedByLabel, inline: true },
          {
            name: "Masalah",
            value: ticketDescription,
            inline: false,
          },
        ],
        description: `Status berubah dari **${fromLabel}** ke **${toLabel}**${noteText}`,
        footer: { text: "IT Helpdesk" },
        ...(timestamp ? { timestamp } : {}),
      },
    ],
  };
};

export const sendDiscordWebhook = async (
  payload: DiscordPayload,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<boolean> => {
  const username =
    process.env.DISCORD_WEBHOOK_USERNAME?.trim() || "IT Helpdesk";
  const avatarUrl = parseValidHttpUrl(process.env.DISCORD_WEBHOOK_AVATAR_URL);

  const enrichedPayload: DiscordPayload = {
    ...payload,
    username: payload.username || username,
    ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
  };

  return postJsonWebhook(
    process.env.DISCORD_WEBHOOK_URL,
    "DISCORD_WEBHOOK_URL",
    "discord",
    enrichedPayload,
    options
  );
};

export const notifyDiscordTicketCreated = async (
  ticket: DiscordTicketCreatedInput
): Promise<boolean> => {
  try {
    return await sendDiscordWebhook(buildDiscordTicketCreatedPayload(ticket));
  } catch (error) {
    console.error("[discord] Unexpected error on ticket_created:", error);
    return false;
  }
};

export const notifyDiscordTicketStatusChanged = async (
  input: DiscordTicketStatusChangedInput
): Promise<boolean> => {
  if (input.fromStatus === input.toStatus) {
    return false;
  }
  try {
    return await sendDiscordWebhook(
      buildDiscordTicketStatusChangedPayload(input)
    );
  } catch (error) {
    console.error(
      "[discord] Unexpected error on ticket_status_changed:",
      error
    );
    return false;
  }
};
