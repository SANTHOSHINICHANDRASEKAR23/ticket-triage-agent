
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const {
  countMock,
  findManyMock,
  transactionMock,
} = vi.hoisted(() => ({
  countMock: vi.fn(),
  findManyMock: vi.fn(),
  transactionMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    ticket: {
      count: countMock,
      findMany: findManyMock,
    },
    $transaction: transactionMock,
  },
}));

import { GET } from "@/app/api/tickets/route";

function makeRequest(query = "") {
  const url = query
    ? `http://localhost:3000/api/tickets?${query}`
    : "http://localhost:3000/api/tickets";

  return new Request(url);
}

describe("GET /api/tickets - Ticket History", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    countMock.mockResolvedValue(0);
    findManyMock.mockResolvedValue([]);

    transactionMock.mockImplementation(
      (operations: Promise<unknown>[]) =>
        Promise.all(operations)
    );
  });

  describe("Successful requests", () => {
    it("returns an empty ticket history with default pagination", async () => {
      const response = await GET(makeRequest());
      const body = await response.json();

      expect(response.status).toBe(200);

      expect(body).toEqual({
        success: true,
        count: 0,
        pagination: {
          currentPage: 1,
          pageSize: 10,
          totalTickets: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        filters: {
          category: null,
          priority: null,
          search: null,
          sort: "newest",
        },
        tickets: [],
      });
    });

    it("uses custom pagination parameters", async () => {
      countMock.mockResolvedValue(25);

      const response = await GET(
        makeRequest("page=2&pageSize=5")
      );

      const body = await response.json();

      expect(response.status).toBe(200);

      expect(body.pagination).toEqual({
        currentPage: 2,
        pageSize: 5,
        totalTickets: 25,
        totalPages: 5,
        hasNextPage: true,
        hasPreviousPage: true,
      });

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 5,
          take: 5,
        })
      );
    });

    it("applies the category filter", async () => {
      await GET(makeRequest("category=Payment"));

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            category: "Payment",
          },
        })
      );

      expect(countMock).toHaveBeenCalledWith({
        where: {
          category: "Payment",
        },
      });
    });

    it("applies the priority filter", async () => {
      await GET(makeRequest("priority=Critical"));

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            priority: "Critical",
          },
        })
      );
    });

    it("applies category and priority filters together", async () => {
      await GET(
        makeRequest("category=Payment&priority=High")
      );

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            category: "Payment",
            priority: "High",
          },
        })
      );
    });

    it("searches ticket text and summary", async () => {
      await GET(makeRequest("search=payment"));

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              {
                ticketText: {
                  contains: "payment",
                  mode: "insensitive",
                },
              },
              {
                summary: {
                  contains: "payment",
                  mode: "insensitive",
                },
              },
            ],
          },
        })
      );
    });

    it("trims whitespace from search text", async () => {
      const response = await GET(
        makeRequest("search=%20%20payment%20%20")
      );

      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.filters.search).toBe("payment");
    });

    it("returns null search filter when search is empty", async () => {
      const response = await GET(
        makeRequest("search=%20%20")
      );

      const body = await response.json();

      expect(body.filters.search).toBeNull();
    });

    it("sorts tickets newest first by default", async () => {
      await GET(makeRequest());

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: {
            createdAt: "desc",
          },
        })
      );
    });

    it("sorts tickets oldest first when requested", async () => {
      const response = await GET(
        makeRequest("sort=oldest")
      );

      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.filters.sort).toBe("oldest");

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: {
            createdAt: "asc",
          },
        })
      );
    });

    it("runs count and findMany inside one transaction", async () => {
      await GET(makeRequest());

      expect(countMock).toHaveBeenCalledTimes(1);
      expect(findManyMock).toHaveBeenCalledTimes(1);
      expect(transactionMock).toHaveBeenCalledTimes(1);
    });

    it("calculates pagination when records exist", async () => {
      countMock.mockResolvedValue(21);

      findManyMock.mockResolvedValue([
        { id: "ticket-1" },
        { id: "ticket-2" },
      ]);

      const response = await GET(
        makeRequest("page=1&pageSize=10")
      );

      const body = await response.json();

      expect(body.count).toBe(2);
      expect(body.pagination.totalTickets).toBe(21);
      expect(body.pagination.totalPages).toBe(3);
      expect(body.pagination.hasNextPage).toBe(true);
      expect(body.pagination.hasPreviousPage).toBe(false);
    });
  });

  describe("Pagination validation", () => {
    it.each([
      ["zero page", "page=0"],
      ["negative page", "page=-1"],
      ["decimal page", "page=1.5"],
      ["non-numeric page", "page=abc"],
      ["unsafe integer page", "page=9007199254740992"],
      ["zero page size", "pageSize=0"],
      ["negative page size", "pageSize=-1"],
      ["decimal page size", "pageSize=2.5"],
      ["non-numeric page size", "pageSize=abc"],
      ["page size above maximum", "pageSize=101"],
    ])("rejects %s", async (_description, query) => {
      const response = await GET(makeRequest(query));
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.message).toBe(
        "Invalid pagination parameters."
      );

      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("accepts the maximum page size of 100", async () => {
      const response = await GET(
        makeRequest("pageSize=100")
      );

      expect(response.status).toBe(200);

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
        })
      );
    });
  });

  describe("Filter validation", () => {
    it("rejects an invalid category", async () => {
      const response = await GET(
        makeRequest("category=Unknown")
      );

      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.message).toBe(
        "Invalid category filter."
      );

      expect(body.allowedValues).toEqual([
        "Payment",
        "Technical",
        "Delivery",
        "Account",
        "Other",
      ]);
    });

    it("rejects an invalid priority", async () => {
      const response = await GET(
        makeRequest("priority=Urgent")
      );

      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.message).toBe(
        "Invalid priority filter."
      );

      expect(body.allowedValues).toEqual([
        "Low",
        "Medium",
        "High",
        "Critical",
      ]);
    });

    it("rejects search text longer than 200 characters", async () => {
      const search = "a".repeat(201);

      const response = await GET(
        makeRequest(`search=${search}`)
      );

      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.message).toBe(
        "Search text cannot exceed 200 characters."
      );

      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("accepts search text of exactly 200 characters", async () => {
      const search = "a".repeat(200);

      const response = await GET(
        makeRequest(`search=${search}`)
      );

      expect(response.status).toBe(200);
    });

    it("rejects an unsupported sort value", async () => {
      const response = await GET(
        makeRequest("sort=random")
      );

      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.message).toBe(
        "Invalid sort parameter."
      );

      expect(body.allowedValues).toEqual([
        "newest",
        "oldest",
      ]);
    });
  });

  describe("Database error handling", () => {
    it("returns HTTP 500 when the database transaction fails", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      transactionMock.mockRejectedValue(
        new Error("Database connection failed")
      );

      try {
        const response = await GET(makeRequest());
        const body = await response.json();

        expect(response.status).toBe(500);

        expect(body).toEqual({
          success: false,
          message: "Unable to retrieve ticket history.",
        });
      } finally {
        consoleError.mockRestore();
      }
    });
  });
});
