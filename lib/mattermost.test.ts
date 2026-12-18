import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  buildNewMessagePayload,
  buildTicketCreatedPayload,
  buildTicketStatusChangedPayload,
  notifyMattermostTicketStatusChanged,
  sendMattermostWebhook,
  shouldNotifyMattermostForSender,
} from "./mattermost";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("mattermost webhook helpers", () => {
  it("builds ticket created payload with fields and priority color", () => {
    process.env.APP_BASE_URL = "https://helpdesk.example.com/";

    const payload = buildTicketCreatedPayload({
      code: "TIC-1024",
      title: "Printer lantai 2 error",
      description: "Kertas macet terus sejak pagi",
      priority: "HIGH",
      category: "HARDWARE",
      reporterName: "Budi",
      reporterLocation: "Lantai 2",
      createdAt: "2026-12-18T06:00:00.000Z",
    });

    assert.match(payload.text || "", /Tiket Baru: TIC-1024/);
    assert.equal(payload.attachments?.length, 1);
    const attachment = payload.attachments?.[0];
    assert.equal(attachment?.color, "#EF4444");
    assert.equal(attachment?.title, "[TIC-1024] Printer lantai 2 error");
    assert.equal(attachment?.title_link, "https://helpdesk.example.com/admin");
    assert.equal(attachment?.text, "Kertas macet terus sejak pagi");
    assert.deepEqual(attachment?.fields, [
      { short: true, title: "Pelapor", value: "Budi" },
      { short: true, title: "Lokasi", value: "Lantai 2" },
      { short: true, title: "Prioritas", value: "Tinggi (HIGH)" },
      { short: true, title: "Kategori", value: "Hardware" },
    ]);
  });

  it("builds new message payload with attachment fallback when message is empty", () => {
    const payload = buildNewMessagePayload({
      ticketCode: "TIC-2048",
      ticketTitle: "VPN tidak bisa connect",
      ticketStatus: "IN_PROGRESS",
      reporterName: "Siti",
      sender: "user",
      message: "",
      attachmentUrl: "https://s3.example.com/screenshot.png",
      attachmentFileName: "screenshot.png",
    });

    assert.match(payload.text || "", /Pesan Baru di Tiket TIC-2048/);
    const attachment = payload.attachments?.[0];
    assert.equal(attachment?.text, "_Mengirim lampiran: screenshot.png_");
    assert.deepEqual(attachment?.fields, [
      { short: true, title: "Pengirim", value: "Siti" },
      { short: true, title: "Status Tiket", value: "Dikerjakan" },
      { short: false, title: "Lampiran", value: "screenshot.png" },
    ]);
  });

  it("notifies for user messages by default and gates admin messages behind env flag", () => {
    delete process.env.MATTERMOST_NOTIFY_ADMIN_MESSAGES;
    assert.equal(shouldNotifyMattermostForSender("user"), true);
    assert.equal(shouldNotifyMattermostForSender("admin"), false);

    process.env.MATTERMOST_NOTIFY_ADMIN_MESSAGES = "true";
    assert.equal(shouldNotifyMattermostForSender("admin"), true);
  });

  it("skips sending when MATTERMOST_WEBHOOK_URL is missing or invalid", async () => {
    let called = false;
    const fakeFetch: typeof fetch = async () => {
      called = true;
      return new Response("ok", { status: 200 });
    };

    delete process.env.MATTERMOST_WEBHOOK_URL;
    assert.equal(await sendMattermostWebhook({ text: "test" }, { fetchImpl: fakeFetch }), false);
    assert.equal(called, false);

    process.env.MATTERMOST_WEBHOOK_URL = "not-a-valid-url";
    assert.equal(await sendMattermostWebhook({ text: "test" }, { fetchImpl: fakeFetch }), false);
    assert.equal(called, false);
  });

  it("posts JSON payload with configured metadata and returns false on HTTP error", async () => {
    process.env.MATTERMOST_WEBHOOK_URL = "https://mattermost.example.com/hooks/abc";
    process.env.MATTERMOST_WEBHOOK_CHANNEL = "it-support";
    process.env.MATTERMOST_WEBHOOK_USERNAME = "Helpdesk Bot";

    let capturedUrl = "";
    let capturedBody = "";
    const okFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body || "");
      return new Response("ok", { status: 200 });
    };

    const sent = await sendMattermostWebhook(
      { text: "Halo Mattermost" },
      { fetchImpl: okFetch }
    );
    assert.equal(sent, true);
    assert.equal(capturedUrl, "https://mattermost.example.com/hooks/abc");
    assert.deepEqual(JSON.parse(capturedBody), {
      text: "Halo Mattermost",
      username: "Helpdesk Bot",
      channel: "it-support",
    });

    const failingFetch: typeof fetch = async () =>
      new Response("bad webhook", { status: 400 });
    const failed = await sendMattermostWebhook(
      { text: "Halo" },
      { fetchImpl: failingFetch }
    );
    assert.equal(failed, false);
  });

  it("builds ticket status changed payload with status labels and color", () => {
    process.env.APP_BASE_URL = "https://helpdesk.example.com";

    const payload = buildTicketStatusChangedPayload({
      ticketCode: "TIC-3001",
      ticketTitle: "WiFi ruang rapat putus",
      fromStatus: "IN_PROGRESS",
      toStatus: "CLOSED",
      changedBy: "Hanafi",
      reporterName: "Rina",
      note: "Sudah diganti access point.",
      changedAt: "2026-12-18T08:45:00.000Z",
    });

    assert.match(
      payload.text || "",
      /Status Tiket TIC-3001 Berubah: Dikerjakan → Selesai/
    );
    const attachment = payload.attachments?.[0];
    assert.equal(attachment?.color, "#10B981");
    assert.equal(attachment?.title, "[TIC-3001] WiFi ruang rapat putus");
    assert.equal(attachment?.title_link, "https://helpdesk.example.com/admin");
    assert.equal(
      attachment?.text,
      "Status berubah dari **Dikerjakan** ke **Selesai**\n_Sudah diganti access point._"
    );
    assert.deepEqual(attachment?.fields, [
      { short: true, title: "Status Sebelumnya", value: "Dikerjakan" },
      { short: true, title: "Status Baru", value: "Selesai" },
      { short: true, title: "Diubah Oleh", value: "Hanafi" },
      { short: true, title: "Pelapor", value: "Rina" },
    ]);
  });

  it("skips status change notification when status did not change", async () => {
    process.env.MATTERMOST_WEBHOOK_URL = "https://mattermost.example.com/hooks/abc";
    const sent = await notifyMattermostTicketStatusChanged({
      ticketCode: "TIC-3001",
      ticketTitle: "WiFi ruang rapat putus",
      fromStatus: "OPEN",
      toStatus: "OPEN",
    });
    assert.equal(sent, false);
  });
});
