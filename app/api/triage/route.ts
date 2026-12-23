
import {
  classifyTicket,
  type TicketAnalysis,
} from "@/lib/gemini";

import { prisma } from "@/lib/prisma";
import { getOrCreateVisitorId } from "@/lib/visitor";
import {
  visitorRateLimit,
  ipRateLimit,
  globalRateLimit,
  getClientIp,
} from "@/lib/rate-limit";

const categories = [
  "Payment",
  "Technical",
  "Delivery",
  "Account",
  "Other",
] as const;

const priorities = [
  "Low",
  "Medium",
  "High",
  "Critical",
] as const;

const sentiments = [
  "Positive",
  "Neutral",
  "Negative",
] as const;

function isTicketAnalysis(value: unknown): value is TicketAnalysis {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const result = value as Record<string, unknown>;

  return (
    typeof result.category === "string" &&
    categories.includes(result.category as TicketAnalysis["category"]) &&

    typeof result.priority === "string" &&
    priorities.includes(result.priority as TicketAnalysis["priority"]) &&

    typeof result.sentiment === "string" &&
    sentiments.includes(result.sentiment as TicketAnalysis["sentiment"]) &&

    typeof result.summary === "string" &&
    result.summary.trim().length > 0 &&

    typeof result.suggestedResponse === "string" &&
    result.suggestedResponse.trim().length > 0 &&

    typeof result.confidenceScore === "number" &&
    Number.isInteger(result.confidenceScore) &&
    result.confidenceScore >= 0 &&
    result.confidenceScore <= 100 &&

    typeof result.classificationReason === "string" &&
    result.classificationReason.trim().length > 0
  );
}

function rateLimitResponse(reset: number) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((reset - Date.now()) / 1000)
  );

  return Response.json(
    {
      success: false,
      message:
        "Too many requests right now. Please try again in a few minutes.",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}

export async function GET() {
  return Response.json({
    success: true,
    message: "Ticket Triage API is running!",
    project: "Ticket Triage Agent",
  });
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type");

    if (!contentType?.includes("application/json")) {
      return Response.json(
        {
          success: false,
          message: "Content-Type must be application/json",
        },
        { status: 415 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        {
          success: false,
          message: "Invalid JSON format",
        },
        { status: 400 }
      );
    }

    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return Response.json(
        {
          success: false,
          message: "Request body must be a JSON object",
        },
        { status: 400 }
      );
    }

    if (!Object.prototype.hasOwnProperty.call(body, "ticket")) {
      return Response.json(
        {
          success: false,
          message: "Ticket field is required",
        },
        { status: 400 }
      );
    }

    const ticket = (body as Record<string, unknown>).ticket;

    if (typeof ticket !== "string") {
      return Response.json(
        {
          success: false,
          message: "Ticket must be a string",
        },
        { status: 400 }
      );
    }

    const trimmedTicket = ticket.trim();

    if (trimmedTicket.length === 0) {
      return Response.json(
        {
          success: false,
          message: "Ticket cannot be empty",
        },
        { status: 400 }
      );
    }

    if (trimmedTicket.length > 5000) {
      return Response.json(
        {
          success: false,
          message: "Ticket cannot exceed 5000 characters",
        },
        { status: 400 }
      );
    }

    // Identify the anonymous visitor.
    const visitorId = await getOrCreateVisitorId();

    // Apply the per-visitor, per-IP and global Redis rate limits.
    // Checks run in order, so a blocked visitor or IP never uses up the
    // shared global budget.
    try {
      const visitorLimit = await visitorRateLimit.limit(visitorId);

      if (!visitorLimit.success) {
        return rateLimitResponse(visitorLimit.reset);
      }

      const ipLimit = await ipRateLimit.limit(getClientIp(request));

      if (!ipLimit.success) {
        return rateLimitResponse(ipLimit.reset);
      }

      const globalLimit = await globalRateLimit.limit("all");

      if (!globalLimit.success) {
        return rateLimitResponse(globalLimit.reset);
      }
    } catch (error) {
      console.error("Redis rate limiter error:", error);

      return Response.json(
        {
          success: false,
          message:
            "Ticket processing is temporarily unavailable. Please try again shortly.",
        },
        { status: 503 }
      );
    }

    // Classify the ticket using Gemini.
    const result: unknown = await classifyTicket(trimmedTicket);

    if (!isTicketAnalysis(result)) {
      console.error("Gemini returned an invalid ticket analysis.");

      return Response.json(
        {
          success: false,
          message: "AI returned an invalid classification. Please try again.",
        },
        { status: 502 }
      );
    }

    // Save the ticket with its anonymous visitor ID.
    const savedTicket = await prisma.ticket.create({
      data: {
        visitorId,
        ticketText: trimmedTicket,
        category: result.category,
        priority: result.priority,
        sentiment: result.sentiment,
        summary: result.summary,
        suggestedResponse: result.suggestedResponse,
        confidenceScore: result.confidenceScore,
        classificationReason: result.classificationReason,
      },

      select: {
        id: true,
        ticketText: true,
        category: true,
        priority: true,
        sentiment: true,
        summary: true,
        suggestedResponse: true,
        confidenceScore: true,
        classificationReason: true,
        createdAt: true,
      },
    });

    return Response.json(
      {
        success: true,
        message: "Ticket classified and saved successfully!",

        ticket: savedTicket.ticketText,
        ticketId: savedTicket.id,

        analysis: {
          category: savedTicket.category,
          priority: savedTicket.priority,
          sentiment: savedTicket.sentiment,
          summary: savedTicket.summary,
          suggestedResponse: savedTicket.suggestedResponse,
          confidenceScore: savedTicket.confidenceScore,
          classificationReason: savedTicket.classificationReason,
        },

        createdAt: savedTicket.createdAt,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Ticket API Error:", error);

    return Response.json(
      {
        success: false,
        message: "Ticket processing failed. Please try again.",
      },
      { status: 500 }
    );
  }
}
