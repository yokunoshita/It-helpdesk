import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { publishAdminEvent } from "@/lib/realtime";
import { notifyTicketStatusChanged } from "@/lib/ticket-notifications";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  const { ticketId } = await params;

  const ticket = await prisma.ticket.findFirst({
    where: {
      OR: [{ id: ticketId }, { code: ticketId }],
    },
    select: {
      id: true,
      status: true,
      feedbackRating: true,
      feedbackSubmittedAt: true,
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  if (ticket.status === "CLOSED") {
    return NextResponse.json(
      {
        id: ticket.id,
        status: ticket.status,
        feedbackRating: ticket.feedbackRating,
        feedbackSubmittedAt: ticket.feedbackSubmittedAt,
      },
      { status: 200 }
    );
  }

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: "CLOSED",
      closedAt: new Date(),
    },
    select: {
      id: true,
      status: true,
      feedbackRating: true,
      feedbackSubmittedAt: true,
      closedAt: true,
    },
  });

  try {
    const ticketMeta = await prisma.ticket.findUnique({
      where: { id: updated.id },
      select: { code: true, title: true, description: true, reporterName: true },
    });
    if (ticketMeta) {
      const changedAt = updated.closedAt || new Date();
      publishAdminEvent({
        id: `ticket_status_changed:${updated.id}:${changedAt.toISOString()}`,
        type: "ticket_status_changed",
        ticketId: updated.id,
        ticketCode: ticketMeta.code,
        title: ticketMeta.title,
        message: "Tiket diselesaikan oleh user.",
        createdAt: changedAt.toISOString(),
        status: "CLOSED",
      });
      void notifyTicketStatusChanged({
        ticketCode: ticketMeta.code,
        ticketTitle: ticketMeta.title,
        ticketDescription: ticketMeta.description,
        fromStatus: ticket.status,
        toStatus: "CLOSED",
        changedBy: ticketMeta.reporterName || "Pelapor",
        reporterName: ticketMeta.reporterName,
        note: "Tiket diselesaikan oleh pelapor.",
        changedAt,
      });
    }
  } catch (error) {
    console.error("Failed to publish ticket_status_changed:", error);
  }

  return NextResponse.json(updated, { status: 200 });
}
