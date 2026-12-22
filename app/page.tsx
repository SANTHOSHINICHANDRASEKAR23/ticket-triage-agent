"use client";

import { useEffect, useState } from "react";

type Analysis = {
  category: string;
  priority: string;
  sentiment: string;
  summary: string;
  suggestedResponse: string;
  confidenceScore: number;
  classificationReason: string;
};

type ApiResponse = {
  success: boolean;
  message: string;
  ticket?: string;
  ticketId?: string;
  analysis?: Analysis;
};

type TicketRecord = {
  id: string;
  ticketText: string;
  category: string;
  priority: string;
  sentiment: string;
  summary: string;
  suggestedResponse: string;
  confidenceScore: number;
  classificationReason: string;
  createdAt: string;
};

type TicketHistoryResponse = {
  success: boolean;
  message?: string;
  count: number;
  pagination: {
    currentPage: number;
    pageSize: number;
    totalTickets: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
  filters: {
    category: string | null;
    priority: string | null;
    search: string | null;
    sort: string;
  };
  tickets: TicketRecord[];
};

export default function Home() {
  const [ticket, setTicket] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Ticket history state
  const [history, setHistory] = useState<TicketRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  const [page, setPage] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");

  const [totalTickets, setTotalTickets] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const pageSize = 10;

  // Load ticket history from the backend
  useEffect(() => {
    const controller = new AbortController();

    const timeout = window.setTimeout(async () => {
      setHistoryLoading(true);
      setHistoryError("");

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          sort,
        });

        if (categoryFilter) {
          params.set("category", categoryFilter);
        }

        if (priorityFilter) {
          params.set("priority", priorityFilter);
        }

        if (search.trim()) {
          params.set("search", search.trim());
        }

        const response = await fetch(
          `/api/tickets?${params.toString()}`,
          {
            method: "GET",
            signal: controller.signal,
          }
        );

        const data: TicketHistoryResponse = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load ticket history."
          );
        }

        setHistory(data.tickets);
        setTotalTickets(data.pagination.totalTickets);
        setTotalPages(data.pagination.totalPages);
      } catch (err) {
        if (controller.signal.aborted) return;

        setHistoryError(
          err instanceof Error
            ? err.message
            : "Unable to load ticket history."
        );
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    page,
    pageSize,
    categoryFilter,
    priorityFilter,
    search,
    sort,
    historyRefreshKey,
  ]);

  // Send ticket to the backend API
  async function analyzeTicket() {
    if (!ticket.trim()) {
      setError("Please enter a customer ticket.");
      return;
    }

    if (ticket.trim().length > 5000) {
      setError("Ticket cannot exceed 5000 characters.");
      return;
    }

    setLoading(true);
    setError("");
    setAnalysis(null);
    setCopied(false);

    try {
      const response = await fetch("/api/triage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ticket: ticket.trim(),
        }),
      });

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Ticket analysis failed.");
      }

      if (
        !data.analysis ||
        !data.analysis.category ||
        !data.analysis.priority ||
        !data.analysis.sentiment ||
        !data.analysis.summary ||
        !data.analysis.suggestedResponse ||
        typeof data.analysis.confidenceScore !== "number" ||
        !Number.isInteger(data.analysis.confidenceScore) ||
        data.analysis.confidenceScore < 0 ||
        data.analysis.confidenceScore > 100 ||
        !data.analysis.classificationReason
      ) {
        throw new Error("The API returned incomplete analysis.");
      }

      setAnalysis(data.analysis);

      // Refresh history after the ticket has been saved
      setHistoryRefreshKey((current) => current + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // Copy suggested response
  async function copyResponse() {
    if (!analysis?.suggestedResponse) return;

    try {
      await navigator.clipboard.writeText(
        analysis.suggestedResponse
      );
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setError("Unable to copy. Please copy the response manually.");
    }
  }

  // Clear ticket and analysis
  function resetTicket() {
    setTicket("");
    setAnalysis(null);
    setError("");
    setCopied(false);
  }

  const priorityStyles: Record<string, string> = {
    Low: "bg-emerald-50 text-emerald-700 border-emerald-100",
    Medium: "bg-amber-50 text-amber-700 border-amber-100",
    High: "bg-orange-50 text-orange-700 border-orange-100",
    Critical: "bg-red-50 text-red-700 border-red-100",
  };

  const sentimentStyles: Record<string, string> = {
    Positive: "bg-emerald-50 text-emerald-700 border-emerald-100",
    Neutral: "bg-slate-100 text-slate-700 border-slate-200",
    Negative: "bg-rose-50 text-rose-700 border-rose-100",
  };

  return (
    <main className="min-h-screen bg-[#f5f7fb] text-slate-900">
      <div className="flex min-h-screen">

        {/* Mobile overlay */}
        {menuOpen && (
          <button
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#111827] text-white transition-transform duration-300 lg:static lg:translate-x-0 ${
            menuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500 text-xl font-bold shadow-lg shadow-blue-500/30">
              T
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                TriageAI
              </h1>
              <p className="text-xs text-slate-400">
                Support Intelligence
              </p>
            </div>
          </div>

          <div className="px-4 py-7">
            <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Workspace
            </p>

            <a
              href="#overview"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-3 rounded-xl bg-blue-500/15 px-4 py-3 text-sm font-medium text-blue-300"
            >
              <span className="text-lg">▦</span>
              Overview
            </a>

            <a
              href="#ticket-workspace"
              onClick={() => setMenuOpen(false)}
              className="mt-2 flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"
            >
              <span className="text-lg">✉</span>
              Ticket Analysis
            </a>

            <a
              href="#ticket-history"
              onClick={() => setMenuOpen(false)}
              className="mt-2 flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"
            >
              <span className="text-lg">▤</span>
              Ticket History
            </a>
          </div>

          <div className="mt-auto border-t border-white/10 p-5">
            <div className="rounded-xl bg-white/5 p-4">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="text-xs font-medium text-emerald-300">
                  AI service configured
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-400">
                Your ticket intelligence workspace is ready.
              </p>
            </div>
            <p className="mt-5 text-center text-[11px] text-slate-500">
              TriageAI · Customer Support Platform
            </p>
          </div>
        </aside>

        {/* Main workspace */}
        <div className="min-w-0 flex-1">

          {/* Top navigation */}
          <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                aria-label="Toggle navigation"
                aria-expanded={menuOpen}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              >
                ☰
              </button>

              <div>
                <p className="text-xs text-slate-400">
                  Workspace / Overview
                </p>
                <h2 className="text-lg font-bold tracking-tight sm:text-xl">
                  Dashboard
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-2 sm:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-xs font-medium text-emerald-700">
                  System ready
                </span>
              </div>

              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-bold text-white shadow-md shadow-blue-500/20">
                AI
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-7xl space-y-8 px-5 py-8 sm:px-8 sm:py-10">

            {/* Welcome section */}
            <section id="overview">
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#172554] via-[#1e40af] to-[#2563eb] p-7 text-white shadow-xl shadow-blue-900/10 sm:p-9">
                <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[35px] border-white/5" />
                <div className="pointer-events-none absolute -bottom-32 right-40 h-64 w-64 rounded-full bg-blue-400/10 blur-3xl" />

                <div className="relative max-w-2xl">
                  <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100">
                    <span>✦</span>
                    AI-powered support intelligence
                  </div>

                  <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                    Smarter support starts with
                    <span className="text-blue-200">
                      {" "}every ticket.
                    </span>
                  </h2>

                  <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100/80 sm:text-base">
                    Analyze customer messages, identify urgency and sentiment,
                    and generate professional response suggestions with AI.
                  </p>

                  <a
                    href="#ticket-workspace"
                    className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-50"
                  >
                    Analyze a ticket <span>→</span>
                  </a>
                </div>
              </div>
            </section>

            {/* Feature cards */}
            <section className="grid gap-4 sm:grid-cols-3">
              <FeatureCard
                icon="✦"
                title="AI Classification"
                description="Automatically identify the type of customer issue."
                accent="blue"
              />

              <FeatureCard
                icon="⚡"
                title="Priority Detection"
                description="Understand which customer issues need attention."
                accent="amber"
              />

              <FeatureCard
                icon="♡"
                title="Sentiment Analysis"
                description="Understand customer tone and emotional context."
                accent="purple"
              />
            </section>

            {/* Ticket workspace */}
            <section
              id="ticket-workspace"
              className="grid items-start gap-6 xl:grid-cols-[1.05fr_.95fr]"
            >

              {/* Input panel */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-7">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-600">
                        ✉
                      </div>
                      <h3 className="text-lg font-bold tracking-tight">
                        Submit a ticket
                      </h3>
                    </div>

                    <p className="mt-3 text-sm leading-6 text-slate-500">
                      Enter a customer support message to begin AI analysis.
                    </p>
                  </div>

                  <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Input
                  </span>
                </div>

                <label
                  htmlFor="ticket"
                  className="mb-2 mt-7 block text-sm font-semibold text-slate-700"
                >
                  Customer message
                </label>

                <textarea
                  id="ticket"
                  value={ticket}
                  onChange={(e) => {
                    setTicket(e.target.value);
                    setError("");
                  }}
                  placeholder="Example: My payment was deducted twice, but I received only one order..."
                  rows={8}
                  maxLength={5000}
                  disabled={loading}
                  className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10 disabled:opacity-60"
                />

                <div className="mt-2 flex items-center justify-between">
                  <p className="text-xs text-slate-400">
                    Maximum 5,000 characters
                  </p>

                  <p
                    className={`text-xs font-medium ${
                      ticket.length > 4500
                        ? "text-amber-600"
                        : "text-slate-400"
                    }`}
                  >
                    {ticket.length.toLocaleString("en-US")} / 5,000
                  </p>
                </div>

                {/* Error message */}
                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                  >
                    <span className="font-semibold">
                      Analysis error:{" "}
                    </span>
                    {error}
                  </div>
                )}

                {/* Action buttons */}
                <div className="mt-6 border-t border-slate-100 pt-5">
                  <button
                    type="button"
                    onClick={analyzeTicket}
                    disabled={!ticket.trim() || loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/15 transition hover:-translate-y-0.5 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                  >
                    {loading ? (
                      <>
                        <span className="animate-spin text-lg">◌</span>
                        Analyzing ticket...
                      </>
                    ) : (
                      <>
                        <span>✦</span>
                        Analyze ticket
                        <span>→</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={resetTicket}
                    disabled={loading || (!ticket && !analysis && !error)}
                    className="mt-3 w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Clear ticket
                  </button>

                  <p className="mt-3 text-center text-xs text-slate-400">
                    Powered by Gemini AI
                  </p>
                </div>
              </div>

              {/* Results panel */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-7">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-lg text-violet-600">
                      ✧
                    </div>

                    <h3 className="text-lg font-bold tracking-tight">
                      AI analysis
                    </h3>
                  </div>

                  <span className="rounded-full border border-slate-200 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Results
                  </span>
                </div>

                {/* Loading state */}
                {loading && (
                  <div
                    className="flex min-h-[390px] flex-col items-center justify-center py-10 text-center"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-blue-50">
                      <span className="animate-spin text-4xl text-blue-600">
                        ◌
                      </span>
                    </div>

                    <h4 className="mt-6 text-base font-bold text-slate-800">
                      Analyzing your ticket
                    </h4>

                    <p className="mt-2 max-w-xs text-sm leading-6 text-slate-400">
                      Gemini AI is examining the customer message and
                      preparing your insights.
                    </p>

                    <div className="mt-6 h-1.5 w-48 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full w-1/2 animate-pulse rounded-full bg-blue-600" />
                    </div>
                  </div>
                )}

                {/* Empty state */}
                {!loading && !analysis && (
                  <div className="flex min-h-[390px] flex-col items-center justify-center py-10 text-center">
                    <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-blue-50 to-indigo-100 text-4xl shadow-inner">
                      ✧
                      <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border-4 border-white bg-blue-600 text-sm text-white">
                        AI
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-slate-800">
                      Your insights will appear here
                    </h4>

                    <p className="mt-2 max-w-xs text-sm leading-6 text-slate-400">
                      Submit a customer ticket to see its category,
                      priority, sentiment, confidence estimate and suggested response.
                    </p>

                    <div className="mt-7 flex flex-wrap justify-center gap-2">
                      {["Category", "Priority", "Sentiment", "Confidence"].map((item) => (
                        <span
                          key={item}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-400"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actual AI results */}
                {!loading && analysis && (
                  <div className="mt-7 space-y-6">

                    {/* Classification cards */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <ResultCard
                        label="Category"
                        value={analysis.category}
                        style="bg-blue-50 text-blue-700 border-blue-100"
                      />

                      <ResultCard
                        label="Priority"
                        value={analysis.priority}
                        style={
                          priorityStyles[analysis.priority] ||
                          "bg-slate-100 text-slate-700 border-slate-200"
                        }
                      />

                      <ResultCard
                        label="Sentiment"
                        value={analysis.sentiment}
                        style={
                          sentimentStyles[analysis.sentiment] ||
                          "bg-slate-100 text-slate-700 border-slate-200"
                        }
                      />
                    </div>

                    {/* AI confidence score */}
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            AI confidence estimate
                          </h4>
                          <p className="mt-1 text-xs text-slate-500">
                            AI-estimated classification confidence, not a calibrated probability.
                          </p>
                        </div>

                        <span className="text-2xl font-bold text-indigo-700">
                          {analysis.confidenceScore}%
                        </span>
                      </div>

                      <div
                        className="mt-4 h-2.5 overflow-hidden rounded-full bg-indigo-100"
                        role="progressbar"
                        aria-label="AI confidence estimate"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={analysis.confidenceScore}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            analysis.confidenceScore >= 80
                              ? "bg-emerald-500"
                              : analysis.confidenceScore >= 60
                                ? "bg-amber-500"
                                : "bg-red-500"
                          }`}
                          style={{
                            width: `${analysis.confidenceScore}%`,
                          }}
                        />
                      </div>

                      <p className="mt-3 text-xs font-medium text-slate-600">
                        {analysis.confidenceScore >= 80
                          ? "Higher estimated confidence"
                          : analysis.confidenceScore >= 60
                            ? "Moderate estimated confidence — review recommended"
                            : "Lower estimated confidence — human review recommended"}
                      </p>
                    </div>

                    {/* Classification explanation */}
                    <div>
                      <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
                        <span className="text-indigo-600">◎</span>
                        Classification explanation
                      </h4>

                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                        <p className="text-sm leading-7 text-slate-700">
                          {analysis.classificationReason}
                        </p>
                      </div>
                    </div>

                    {/* Summary */}
                    <div>
                      <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
                        <span className="text-blue-600">◈</span>
                        Ticket summary
                      </h4>

                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                        <p className="text-sm leading-7 text-slate-600">
                          {analysis.summary}
                        </p>
                      </div>
                    </div>

                    {/* Suggested response */}
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                          <span className="text-violet-600">✧</span>
                          Suggested response
                        </h4>

                        <button
                          type="button"
                          onClick={copyResponse}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                        >
                          {copied ? "✓ Copied!" : "Copy response"}
                        </button>
                      </div>

                      <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                        <p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                          {analysis.suggestedResponse}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3">
                      <p className="text-xs leading-5 text-emerald-800">
                        ✓ Analysis completed successfully. Review the
                        suggested response before sending it to the customer.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Ticket History */}
            <section
              id="ticket-history"
              className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-lg font-bold tracking-tight">
                    Ticket History
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    View previously analyzed customer tickets.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setHistoryRefreshKey((current) => current + 1)
                  }
                  disabled={historyLoading}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {historyLoading ? "Refreshing..." : "↻ Refresh"}
                </button>
              </div>

              {/* Total tickets */}
              <div className="mt-6 rounded-xl bg-blue-50 p-4">
                <p className="text-xs font-medium text-blue-600">
                  Total saved tickets
                </p>
                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {totalTickets.toLocaleString("en-US")}
                </p>
              </div>

              {/* Search and filters */}
              <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search tickets..."
                  maxLength={200}
                  aria-label="Search tickets"
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />

                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by category"
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">All categories</option>
                  <option value="Payment">Payment</option>
                  <option value="Technical">Technical</option>
                  <option value="Delivery">Delivery</option>
                  <option value="Account">Account</option>
                  <option value="Other">Other</option>
                </select>

                <select
                  value={priorityFilter}
                  onChange={(e) => {
                    setPriorityFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by priority"
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">All priorities</option>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>

                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort ticket history"
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
              </div>

              {/* History error */}
              {historyError && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                >
                  {historyError}
                  <button
                    type="button"
                    onClick={() =>
                      setHistoryRefreshKey((current) => current + 1)
                    }
                    className="ml-2 font-semibold underline"
                  >
                    Try again
                  </button>
                </div>
              )}

              {/* Loading state */}
              {historyLoading && (
                <div
                  className="py-12 text-center"
                  role="status"
                  aria-live="polite"
                >
                  <p className="text-sm font-medium text-slate-500">
                    Loading ticket history...
                  </p>
                </div>
              )}

              {/* Ticket records */}
              {!historyLoading && !historyError && (
                <>
                  {history.length === 0 ? (
                    <div className="py-12 text-center">
                      <div className="text-4xl">▤</div>
                      <h4 className="mt-4 font-bold text-slate-800">
                        No tickets found
                      </h4>
                      <p className="mt-2 text-sm text-slate-400">
                        Try changing your search or filters, or analyze a new ticket.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full min-w-[1050px] text-left text-sm">
                        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-4 py-4">Customer ticket</th>
                            <th className="px-4 py-4">Category</th>
                            <th className="px-4 py-4">Priority</th>
                            <th className="px-4 py-4">Sentiment</th>
                            <th className="px-4 py-4">AI confidence</th>
                            <th className="px-4 py-4">Created</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                          {history.map((item) => (
                            <tr
                              key={item.id}
                              className="transition hover:bg-slate-50"
                            >
                              <td className="max-w-xs px-4 py-4">
                                <p className="font-medium text-slate-800">
                                  {item.ticketText.length > 90
                                    ? `${item.ticketText.slice(0, 90)}...`
                                    : item.ticketText}
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                  {item.summary}
                                </p>
                              </td>

                              <td className="px-4 py-4 text-slate-600">
                                {item.category}
                              </td>

                              <td className="px-4 py-4">
                                <span
                                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                                    priorityStyles[item.priority] ||
                                    "border-slate-200 bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {item.priority}
                                </span>
                              </td>

                              <td className="px-4 py-4">
                                <span
                                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                                    sentimentStyles[item.sentiment] ||
                                    "border-slate-200 bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {item.sentiment}
                                </span>
                              </td>

                              <td className="whitespace-nowrap px-4 py-4">
                                {item.confidenceScore > 0 ? (
                                  <span className="font-semibold text-indigo-700">
                                    {item.confidenceScore}%
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-400">
                                    Historical record
                                  </span>
                                )}
                              </td>

                              <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                                {new Date(item.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Pagination */}
                  <div className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row">
                    <p className="text-xs text-slate-500">
                      Page {page} of {Math.max(totalPages, 1)}
                      {" · "}
                      {totalTickets.toLocaleString("en-US")} tickets
                    </p>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPage((current) => Math.max(1, current - 1))
                        }
                        disabled={page <= 1 || historyLoading}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ← Previous
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPage((current) => current + 1)
                        }
                        disabled={page >= totalPages || historyLoading}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>

            <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400">
              TriageAI · Built with Next.js and Gemini AI
            </footer>
          </div>
        </div>
      </div>
    </main>
  );
}

// Reusable feature card
function FeatureCard({
  icon,
  title,
  description,
  accent,
}: {
  icon: string;
  title: string;
  description: string;
  accent: "blue" | "amber" | "purple";
}) {
  const styles = {
    blue: "bg-blue-50 text-blue-600",
    amber: "bg-amber-50 text-amber-600",
    purple: "bg-violet-50 text-violet-600",
  };

  return (
    <div className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-slate-200/60">
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl ${styles[accent]}`}
      >
        {icon}
      </div>

      <h3 className="mt-4 text-sm font-bold text-slate-800">
        {title}
      </h3>

      <p className="mt-2 text-xs leading-5 text-slate-500">
        {description}
      </p>
    </div>
  );
}

// Reusable AI result card
function ResultCard({
  label,
  value,
  style,
}: {
  label: string;
  value: string;
  style: string;
}) {
  return (
    <div className={`min-w-0 rounded-xl border p-4 ${style}`}>
      <p className="text-xs font-medium opacity-70">
        {label}
      </p>

      <p className="mt-2 break-words text-base font-bold">
        {value}
      </p>
    </div>
  );
}