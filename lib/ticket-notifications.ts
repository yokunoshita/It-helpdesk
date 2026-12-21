import {
  notifyDiscordTicketCreated,
  notifyDiscordTicketStatusChanged,
} from "./discord";
import {
  notifyMattermostTicketCreated,
  notifyMattermostTicketStatusChanged,
} from "./mattermost";
import {
  TicketCreatedNotificationInput,
  TicketStatusChangedNotificationInput,
} from "./ticket-webhook-common";

export const notifyTicketCreated = async (
  ticket: TicketCreatedNotificationInput
): Promise<void> => {
  await Promise.allSettled([
    notifyMattermostTicketCreated(ticket),
    notifyDiscordTicketCreated(ticket),
  ]);
};

export const notifyTicketStatusChanged = async (
  input: TicketStatusChangedNotificationInput
): Promise<void> => {
  await Promise.allSettled([
    notifyMattermostTicketStatusChanged(input),
    notifyDiscordTicketStatusChanged(input),
  ]);
};
