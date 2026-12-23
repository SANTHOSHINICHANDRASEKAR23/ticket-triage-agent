
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const {
  classifyTicketMock,
  prismaCreateMock,
  getOrCreateVisitorIdMock,
  visitorLimitMock,
  ipLimitMock,
  globalLimitMock,
} = vi.hoisted(() => ({
  classifyTicketMock: vi.fn(),
  prismaCreateMock: vi.fn(),
  getOrCreateVisitorIdMock: vi.fn(),
  visitorLimitMock: vi.fn(),
  ipLimitMock: vi.fn(),
  globalLimitMock: vi.fn(),
}));

const TEST_VISITOR_ID =
  "11111111-1111-4111-8111-111111111111";

vi.mock("@/lib/gemini", () => ({
  classifyTicket: classifyTicketMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    ticket: {
      create: prismaCreateMock,
    },
  },
}));

vi.mock("@/lib/visitor", () => ({
  getOrCreateVisitorId: getOrCreateVisitorIdMock,
}));

vi.mock("@/lib/rate-limit", () => ({
  visitorRateLimit: {
    limit: visitorLimitMock,
  },
  ipRateLimit: {
    limit: ipLimitMock,
  },
  globalRateLimit: {
    limit: globalLimitMock,
  },
  getClientIp: () => "203.0.113.10",
}));

import { GET, POST } from "@/app/api/triage/route";

const validAnalysis = {
  category: "Payment",
  priority: "High",
  sentiment: "Negative",
  summary: "Customer reported a duplicate payment.",
  suggestedResponse:
    "Thank you for contacting us. We will review your transaction.",
  confidenceScore: 94,
  classificationReason:
    "The customer explicitly reports being charged twice.",
};

const savedTicket = {
  id: "test-ticket-001",
  ticketText: "I was charged twice for my order.",
  category: "Payment",
  priority: "High",
  sentiment: "Negative",
  summary: validAnalysis.summary,
  suggestedResponse: validAnalysis.suggestedResponse,
  confidenceScore: 94,
  classificationReason: validAnalysis.classificationReason,
  createdAt: new Date("2026-12-21T10:00:00.000Z"),
};

function createRequest(
  body: string,
  contentType = "application/json"
) {
  return new Request("http://localhost/api/triage", {
    method: "POST",
    headers: {
      "Content-Type": contentType,
    },
    body,
  });
}

async function getResponseBody(response: Response) {
  return response.json();
}

describe("GET /api/triage", () => {
  it("returns a successful API health check", async () => {
    const response = await GET();
    const body = await getResponseBody(response);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.project).toBe("Ticket Triage Agent");
  });
});

describe("POST /api/triage - request validation", () => {
  it("rejects unsupported content types", async () => {
    const request = createRequest(
      JSON.stringify({ ticket: "Test ticket" }),
      "text/plain"
    );

    const response = await POST(request);
    const body = await getResponseBody(response);

    expect(response.status).toBe(415);
    expect(body.message).toBe(
      "Content-Type must be application/json"
    );

    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(createRequest("{invalid-json"));
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe("Invalid JSON format");
  });

  it("rejects a non-object JSON body", async () => {
    const response = await POST(createRequest("null"));
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe(
      "Request body must be a JSON object"
    );
  });

  it("rejects an array as the request body", async () => {
    const response = await POST(createRequest("[]"));
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe(
      "Request body must be a JSON object"
    );
  });

  it("rejects a missing ticket field", async () => {
    const response = await POST(createRequest("{}"));
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe("Ticket field is required");
  });

  it("rejects a non-string ticket", async () => {
    const response = await POST(
      createRequest(JSON.stringify({ ticket: 123 }))
    );
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe("Ticket must be a string");
  });

  it("rejects an empty ticket", async () => {
    const response = await POST(
      createRequest(JSON.stringify({ ticket: "   " }))
    );
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe("Ticket cannot be empty");
  });

  it("rejects tickets longer than 5000 characters", async () => {
    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "a".repeat(5001) })
      )
    );
    const body = await getResponseBody(response);

    expect(response.status).toBe(400);
    expect(body.message).toBe(
      "Ticket cannot exceed 5000 characters"
    );

    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(getOrCreateVisitorIdMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/triage - classification", () => {
  it("classifies and saves a valid ticket", async () => {
    classifyTicketMock.mockResolvedValue(validAnalysis);
    prismaCreateMock.mockResolvedValue(savedTicket);

    const response = await POST(
      createRequest(
        JSON.stringify({
          ticket: "  I was charged twice for my order.  ",
        })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.ticketId).toBe("test-ticket-001");
    expect(body.ticket).toBe(
      "I was charged twice for my order."
    );

    expect(body.analysis).toMatchObject({
      category: "Payment",
      priority: "High",
      sentiment: "Negative",
      confidenceScore: 94,
      classificationReason:
        validAnalysis.classificationReason,
    });

    expect(getOrCreateVisitorIdMock).toHaveBeenCalledOnce();
    expect(visitorLimitMock).toHaveBeenCalledWith(
      TEST_VISITOR_ID
    );
    expect(globalLimitMock).toHaveBeenCalledWith("all");

    expect(classifyTicketMock).toHaveBeenCalledWith(
      "I was charged twice for my order."
    );

    expect(prismaCreateMock).toHaveBeenCalledWith({
      data: {
        visitorId: TEST_VISITOR_ID,
        ticketText: "I was charged twice for my order.",
        ...validAnalysis,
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
  });

  it("rejects an invalid AI confidence score", async () => {
    classifyTicketMock.mockResolvedValue({
      ...validAnalysis,
      confidenceScore: 101,
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(502);
    expect(body.success).toBe(false);
    expect(body.message).toBe(
      "AI returned an invalid classification. Please try again."
    );

    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid AI category", async () => {
    classifyTicketMock.mockResolvedValue({
      ...validAnalysis,
      category: "Unknown",
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    expect(response.status).toBe(502);
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("rejects an empty AI summary", async () => {
    classifyTicketMock.mockResolvedValue({
      ...validAnalysis,
      summary: "   ",
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    expect(response.status).toBe(502);
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("handles Gemini failures safely", async () => {
    classifyTicketMock.mockRejectedValue(
      new Error("Gemini service unavailable")
    );

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.message).toBe(
      "Ticket processing failed. Please try again."
    );

    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("handles database failures safely", async () => {
    classifyTicketMock.mockResolvedValue(validAnalysis);

    prismaCreateMock.mockRejectedValue(
      new Error("Database connection failed")
    );

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.message).toBe(
      "Ticket processing failed. Please try again."
    );
  });
});

describe("POST /api/triage - visitor identification", () => {
  it("uses the anonymous visitor ID when creating a ticket", async () => {
    classifyTicketMock.mockResolvedValue(validAnalysis);
    prismaCreateMock.mockResolvedValue(savedTicket);

    await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    expect(getOrCreateVisitorIdMock).toHaveBeenCalledOnce();

    expect(prismaCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          visitorId: TEST_VISITOR_ID,
        }),
      })
    );
  });
});

describe("POST /api/triage - Redis rate limiting", () => {
  it("rejects requests exceeding the visitor rate limit", async () => {
    visitorLimitMock.mockResolvedValue({
      success: false,
      reset: Date.now() + 60_000,
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(429);
    expect(body.success).toBe(false);
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
    expect(response.headers.get("Retry-After")).not.toBeNull();

    expect(globalLimitMock).not.toHaveBeenCalled();
    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("rejects requests exceeding the IP rate limit", async () => {
    ipLimitMock.mockResolvedValue({
      success: false,
      reset: Date.now() + 60_000,
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(429);
    expect(body.success).toBe(false);
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
    expect(response.headers.get("Retry-After")).not.toBeNull();

    expect(ipLimitMock).toHaveBeenCalledWith("203.0.113.10");
    expect(globalLimitMock).not.toHaveBeenCalled();
    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("rejects requests exceeding the global rate limit", async () => {
    globalLimitMock.mockResolvedValue({
      success: false,
      reset: Date.now() + 60_000,
    });

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(429);
    expect(body.success).toBe(false);
    expect(body.retryAfterSeconds).toBeGreaterThan(0);

    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });

  it("returns 503 when Redis rate limiting fails", async () => {
    visitorLimitMock.mockRejectedValue(
      new Error("Redis connection failed")
    );

    const response = await POST(
      createRequest(
        JSON.stringify({ ticket: "My payment failed." })
      )
    );

    const body = await getResponseBody(response);

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.message).toBe(
      "Ticket processing is temporarily unavailable. Please try again shortly."
    );

    expect(classifyTicketMock).not.toHaveBeenCalled();
    expect(prismaCreateMock).not.toHaveBeenCalled();
  });
});

beforeEach(() => {
  vi.resetAllMocks();

  getOrCreateVisitorIdMock.mockResolvedValue(TEST_VISITOR_ID);

  visitorLimitMock.mockResolvedValue({
    success: true,
    reset: Date.now() + 60_000,
  });

  ipLimitMock.mockResolvedValue({
    success: true,
    reset: Date.now() + 60_000,
  });

  globalLimitMock.mockResolvedValue({
    success: true,
    reset: Date.now() + 60_000,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
