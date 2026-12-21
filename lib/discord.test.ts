import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  buildDiscordTicketCreatedPayload,
  buildDiscordTicketStatusChangedPayload,
  notifyDiscordTicketStatusChanged,
  sendDiscordWebhook,
} from "./discord";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("discord webhook helpers", () => {
  it("builds ticket created embed payload with integer priority color and fields", () => {
    process.env.APP_BASE_URL = "https://helpdesk.example.com/";

    const payload = buildDiscordTicketCreatedPayload({
      code: "TIC-1024",
      title: "Printer lantai 2 error",
      description: "Kertas macet terus sejak pagi",
      priority: "HIGH",
      category: "HARDWARE",
      reporterName: "Budi",
      reporterLocation: "Lantai 2",
      createdAt: "2026-12-18T06:00:00.000Z",
    });

    assert.match(payload.content || "", /Tiket Baru/);
    assert.deepEqual(payload.allowed_mentions, { parse: [] });
    assert.equal(payload.embeds?.length, 1);

    const embed = payload.embeds?.[0];
    assert.equal(embed?.color, 0xef4444);
    assert.equal(embed?.title, "[TIC-1024] Printer lantai 2 error");
    assert.equal(embed?.url, undefined);
    assert.equal(embed?.description, undefined);
    assert.equal(embed?.timestamp, "2026-12-18T06:00:00.000Z");
    assert.deepEqual(embed?.fields, [
      { name: "Pelapor", value: "Budi", inline: true },
      { name: "\u200b", value: "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0", inline: true },
      { name: "Lokasi", value: "Lantai 2", inline: true },
      { name: "Prioritas", value: "Tinggi (HIGH)", inline: true },
      { name: "\u200b", value: "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0", inline: true },
      { name: "Kategori", value: "Hardware", inline: true },
      {
        name: "Deskripsi Masalah",
        value: "Kertas macet terus sejak pagi",
        inline: false,
      },
    ]);
  });

  it("builds ticket status changed embed payload with status labels and color", () => {
    process.env.APP_BASE_URL = "https://helpdesk.example.com";

    const payload = buildDiscordTicketStatusChangedPayload({
      ticketCode: "TIC-3001",
      ticketTitle: "WiFi ruang rapat putus",
      ticketDescription: "Tidak bisa connect sejak jam 9 pagi",
      fromStatus: "IN_PROGRESS",
      toStatus: "CLOSED",
      changedBy: "Hanafi",
      reporterName: "Rina",
      note: "Sudah diganti access point.",
      changedAt: "2026-12-18T08:45:00.000Z",
    });

    assert.match(
      payload.content || "",
      /Status Tiket TIC-3001 Berubah/
    );
    const embed = payload.embeds?.[0];
    assert.equal(embed?.color, 0x10b981);
    assert.equal(embed?.title, "[TIC-3001] WiFi ruang rapat putus");
    assert.equal(embed?.url, undefined);
    assert.equal(
      embed?.description,
      "Status berubah dari **Dikerjakan** ke **Selesai**\n_Sudah diganti access point._"
    );
    assert.deepEqual(embed?.fields, [
      { name: "Status Sebelumnya", value: "Dikerjakan", inline: true },
      { name: "\u200b", value: "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0", inline: true },
      { name: "Status Baru", value: "Selesai", inline: true },
      { name: "Pelapor", value: "Rina", inline: true },
      { name: "\u200b", value: "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0", inline: true },
      { name: "Diubah Oleh", value: "Hanafi", inline: true },
      {
        name: "Deskripsi Masalah",
        value: "Tidak bisa connect sejak jam 9 pagi",
        inline: false,
      },
    ]);
  });

  it("skips sending when DISCORD_WEBHOOK_URL is missing or invalid", async () => {
    let called = false;
    const fakeFetch: typeof fetch = async () => {
      called = true;
      return new Response(null, { status: 204 });
    };

    delete process.env.DISCORD_WEBHOOK_URL;
    assert.equal(
      await sendDiscordWebhook({ content: "test" }, { fetchImpl: fakeFetch }),
      false
    );
    assert.equal(called, false);

    process.env.DISCORD_WEBHOOK_URL = "invalid-url";
    assert.equal(
      await sendDiscordWebhook({ content: "test" }, { fetchImpl: fakeFetch }),
      false
    );
    assert.equal(called, false);
  });

  it("posts JSON payload with configured metadata and handles 204/400 responses", async () => {
    process.env.DISCORD_WEBHOOK_URL =
      "https://discord.com/api/webhooks/123456/abcdef";
    process.env.DISCORD_WEBHOOK_USERNAME = "Helpdesk Discord Bot";
    process.env.DISCORD_WEBHOOK_AVATAR_URL = "https://example.com/avatar.png";

    let capturedUrl = "";
    let capturedBody = "";
    const okFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body || "");
      return new Response(null, { status: 204 });
    };

    const sent = await sendDiscordWebhook(
      { content: "Halo Discord" },
      { fetchImpl: okFetch }
    );
    assert.equal(sent, true);
    assert.equal(
      capturedUrl,
      "https://discord.com/api/webhooks/123456/abcdef"
    );
    assert.deepEqual(JSON.parse(capturedBody), {
      content: "Halo Discord",
      username: "Helpdesk Discord Bot",
      avatar_url: "https://example.com/avatar.png",
    });

    const failingFetch: typeof fetch = async () =>
      new Response("bad webhook", { status: 400 });
    const failed = await sendDiscordWebhook(
      { content: "Halo" },
      { fetchImpl: failingFetch }
    );
    assert.equal(failed, false);
  });

  it("skips status change notification when status did not change", async () => {
    process.env.DISCORD_WEBHOOK_URL =
      "https://discord.com/api/webhooks/123456/abcdef";
    const sent = await notifyDiscordTicketStatusChanged({
      ticketCode: "TIC-3001",
      ticketTitle: "WiFi ruang rapat putus",
      fromStatus: "OPEN",
      toStatus: "OPEN",
    });
    assert.equal(sent, false);
  });

  it("prepends configured DISCORD_WEBHOOK_MENTION and allows only configured mentions", () => {
    process.env.DISCORD_WEBHOOK_MENTION =
      "<@&111222333444> <@555666777888>";

    const payload = buildDiscordTicketCreatedPayload({
      code: "TIC-4001",
      title: "Tolong cek @everyone",
      description: "Test mention",
      priority: "HIGH",
      category: "NETWORK",
    });

    assert.match(payload.content || "", /<@&111222333444> <@555666777888>/);
    assert.deepEqual(payload.allowed_mentions, {
      parse: [],
      users: ["555666777888"],
      roles: ["111222333444"],
    });
  });

  it("allows @here/@everyone only when explicitly set in DISCORD_WEBHOOK_MENTION", () => {
    process.env.DISCORD_WEBHOOK_MENTION = "@here";

    const payload = buildDiscordTicketStatusChangedPayload({
      ticketCode: "TIC-4001",
      ticketTitle: "Server down",
      fromStatus: "OPEN",
      toStatus: "CLOSED",
    });

    assert.match(payload.content || "", /@here/);
    assert.deepEqual(payload.allowed_mentions, {
      parse: ["everyone"],
    });
  });
});
