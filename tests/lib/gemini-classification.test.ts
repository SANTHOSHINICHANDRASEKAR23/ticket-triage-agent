
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { generateContentMock, googleGenAIMock } = vi.hoisted(() => {
  const generateContentMock = vi.fn();

  const googleGenAIMock = vi.fn(function GoogleGenAIMock(
    options: { apiKey: string }
  ) {
    return {
      apiKey: options.apiKey,
      models: {
        generateContent: generateContentMock,
      },
    };
  });

  return {
    generateContentMock,
    googleGenAIMock,
  };
});

vi.mock("@google/genai", () => ({
  GoogleGenAI: googleGenAIMock,

  Type: {
    OBJECT: "OBJECT",
    STRING: "STRING",
    INTEGER: "INTEGER",
  },
}));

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

let classifyTicket: typeof import("@/lib/gemini").classifyTicket;

beforeAll(async () => {
  vi.stubEnv("GEMINI_API_KEY", "test-api-key");

  vi.resetModules();

  const geminiModule = await import("@/lib/gemini");

  classifyTicket = geminiModule.classifyTicket;
});

beforeEach(() => {
  generateContentMock.mockReset();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("Gemini ticket classification", () => {
  it("returns a valid ticket analysis", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(validAnalysis),
    });

    const result = await classifyTicket(
      "I was charged twice for my order."
    );

    expect(result).toEqual(validAnalysis);
  });

  it("uses the configured Gemini model", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(validAnalysis),
    });

    await classifyTicket("My payment failed.");

    expect(generateContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-3.5-flash-lite",
      })
    );
  });

  it("sends the customer ticket in the prompt", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(validAnalysis),
    });

    const ticket = "I cannot access my account.";

    await classifyTicket(ticket);

    const request = generateContentMock.mock.calls[0][0];

    expect(request.contents).toContain(ticket);
  });

  it("requests JSON structured output", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(validAnalysis),
    });

    await classifyTicket("My order has not arrived.");

    const request = generateContentMock.mock.calls[0][0];

    expect(request.config.responseMimeType).toBe(
      "application/json"
    );

    expect(request.config.responseSchema.type).toBe("OBJECT");

    expect(request.config.responseSchema.required).toEqual(
      expect.arrayContaining([
        "category",
        "priority",
        "sentiment",
        "summary",
        "suggestedResponse",
        "confidenceScore",
        "classificationReason",
      ])
    );
  });

  it("rejects an empty Gemini response", async () => {
    generateContentMock.mockResolvedValue({
      text: "",
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow("Gemini returned an empty response");
  });

  it("rejects invalid JSON returned by Gemini", async () => {
    generateContentMock.mockResolvedValue({
      text: "{invalid-json",
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow("Gemini returned invalid JSON");
  });

  it("rejects a non-object AI response", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify(["invalid", "response"]),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid analysis object"
    );
  });

  it("rejects an invalid category", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        category: "Unknown",
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid ticket category"
    );
  });

  it("rejects an invalid priority", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        priority: "Urgent",
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid ticket priority"
    );
  });

  it("rejects an invalid sentiment", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        sentiment: "Angry",
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid ticket sentiment"
    );
  });

  it("rejects confidence scores above 100", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        confidenceScore: 101,
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid confidence score"
    );
  });

  it("rejects negative confidence scores", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        confidenceScore: -1,
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid confidence score"
    );
  });

  it("rejects decimal confidence scores", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        confidenceScore: 85.5,
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned an invalid confidence score"
    );
  });

  it("rejects missing analysis fields", async () => {
    const incompleteAnalysis = {
      ...validAnalysis,
    };

    delete (incompleteAnalysis as Partial<
      typeof validAnalysis
    >).classificationReason;

    generateContentMock.mockResolvedValue({
      text: JSON.stringify(incompleteAnalysis),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned incomplete or empty analysis fields"
    );
  });

  it("rejects an empty summary", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        summary: "",
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned incomplete or empty analysis fields"
    );
  });

  it("rejects an empty suggested response", async () => {
    generateContentMock.mockResolvedValue({
      text: JSON.stringify({
        ...validAnalysis,
        suggestedResponse: "",
      }),
    });

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow(
      "Gemini returned incomplete or empty analysis fields"
    );
  });

  it("propagates Gemini SDK errors", async () => {
    generateContentMock.mockRejectedValue(
      new Error("Gemini service unavailable")
    );

    await expect(
      classifyTicket("My payment failed.")
    ).rejects.toThrow("Gemini service unavailable");
  });
});
