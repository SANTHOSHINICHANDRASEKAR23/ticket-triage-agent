
import { prisma } from "@/lib/prisma";
import { getVisitorId } from "@/lib/visitor";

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

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;
const MAX_SEARCH_LENGTH = 200;

export async function GET(request: Request) {
  try {
    const visitorId = await getVisitorId();

    // A visitor without a valid cookie has no ticket history.
    if (!visitorId) {
      return Response.json({
        success: true,
        count: 0,

        pagination: {
          currentPage: 1,
          pageSize: DEFAULT_PAGE_SIZE,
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
    }

    const { searchParams } = new URL(request.url);

    // Pagination
    const pageParam = searchParams.get("page");
    const pageSizeParam = searchParams.get("pageSize");

    const page = pageParam === null ? 1 : Number(pageParam);
    const pageSize =
      pageSizeParam === null
        ? DEFAULT_PAGE_SIZE
        : Number(pageSizeParam);

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > MAX_PAGE_SIZE
    ) {
      return Response.json(
        {
          success: false,
          message: "Invalid pagination parameters.",
          details:
            "Page must be positive. Page size must be between 1 and 100.",
        },
        { status: 400 }
      );
    }

    // Category filter
    const categoryParam = searchParams.get("category");

    if (
      categoryParam !== null &&
      !categories.includes(
        categoryParam as (typeof categories)[number]
      )
    ) {
      return Response.json(
        {
          success: false,
          message: "Invalid category filter.",
          allowedValues: categories,
        },
        { status: 400 }
      );
    }

    // Priority filter
    const priorityParam = searchParams.get("priority");

    if (
      priorityParam !== null &&
      !priorities.includes(
        priorityParam as (typeof priorities)[number]
      )
    ) {
      return Response.json(
        {
          success: false,
          message: "Invalid priority filter.",
          allowedValues: priorities,
        },
        { status: 400 }
      );
    }

    // Search
    const search = searchParams.get("search")?.trim() ?? "";

    if (search.length > MAX_SEARCH_LENGTH) {
      return Response.json(
        {
          success: false,
          message: "Search text cannot exceed 200 characters.",
        },
        { status: 400 }
      );
    }

    // Sorting
    const sortParam = searchParams.get("sort") ?? "newest";

    if (sortParam !== "newest" && sortParam !== "oldest") {
      return Response.json(
        {
          success: false,
          message: "Invalid sort parameter.",
          allowedValues: ["newest", "oldest"],
        },
        { status: 400 }
      );
    }

    const category = categoryParam as
      | (typeof categories)[number]
      | undefined;

    const priority = priorityParam as
      | (typeof priorities)[number]
      | undefined;

    // Always restrict database queries to the current visitor.
    const where = {
      visitorId,
      ...(category ? { category } : {}),
      ...(priority ? { priority } : {}),
      ...(search
        ? {
            OR: [
              {
                ticketText: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                summary: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * pageSize;

    // Retrieve count and records in one transaction.
    const [totalTickets, tickets] = await prisma.$transaction([
      prisma.ticket.count({ where }),

      prisma.ticket.findMany({
        where,
        orderBy: {
          createdAt: sortParam === "newest" ? "desc" : "asc",
        },
        skip,
        take: pageSize,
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
      }),
    ]);

    const totalPages = Math.ceil(totalTickets / pageSize);

    return Response.json({
      success: true,
      count: tickets.length,

      pagination: {
        currentPage: page,
        pageSize,
        totalTickets,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },

      filters: {
        category: category ?? null,
        priority: priority ?? null,
        search: search || null,
        sort: sortParam,
      },

      tickets,
    });
  } catch (error) {
    console.error("Ticket History API Error:", error);

    return Response.json(
      {
        success: false,
        message: "Unable to retrieve ticket history.",
      },
      { status: 500 }
    );
  }
}
