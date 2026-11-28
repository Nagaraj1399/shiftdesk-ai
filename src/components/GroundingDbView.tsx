import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, RefreshCw, Search, XCircle } from "lucide-react";
import type { GroundingData } from "../types";

interface GroundingDbViewProps {
  data: GroundingData | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type TableTab = "bookings" | "inventory" | "tickets";

export const GroundingDbView: React.FC<GroundingDbViewProps> = ({
  data,
  loading,
  error,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<TableTab>("bookings");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredBookings = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.bookings.filter((b) => {
      const matchesQuery =
        !q ||
        b.id.toLowerCase().includes(q) ||
        b.customer_name.toLowerCase().includes(q) ||
        b.service.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || b.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [data, query, statusFilter]);

  const filteredInventory = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.inventory.filter((item) => {
      const matchesQuery =
        !q || item.sku.toLowerCase().includes(q) || item.name.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "out" && item.qty_available === 0) ||
        (statusFilter === "low" && item.qty_available > 0 && item.qty_available <= 5) ||
        (statusFilter === "in_stock" && item.qty_available > 5);
      return matchesQuery && matchesStatus;
    });
  }, [data, query, statusFilter]);

  const filteredTickets = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.tickets.filter((t) => {
      const matchesQuery =
        !q ||
        t.id.toLowerCase().includes(q) ||
        t.customer_name.toLowerCase().includes(q) ||
        t.issue.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || t.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [data, query, statusFilter]);

  const handleTabChange = (tab: TableTab) => {
    setActiveTab(tab);
    setStatusFilter("all");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            SQLite Grounding Store
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Synthetic enterprise records queried by FrontAgent and EscalationAgent tools. New tickets created during calls persist here immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh SQLite
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Segmented Tabs + Search + Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 self-start">
          {(["bookings", "inventory", "tickets"] as TableTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabChange(tab)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab === "bookings"
                ? `Bookings (${data?.bookings.length ?? 0})`
                : tab === "inventory"
                  ? `Inventory (${data?.inventory.length ?? 0})`
                  : `Tickets (${data?.tickets.length ?? 0})`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, customer, or part..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-700"
          >
            <option value="all">All statuses</option>
            {activeTab === "bookings" && (
              <>
                <option value="confirmed">Confirmed</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
              </>
            )}
            {activeTab === "inventory" && (
              <>
                <option value="in_stock">In stock (&gt; 5)</option>
                <option value="low">Low stock (1–5)</option>
                <option value="out">Out of stock (0)</option>
              </>
            )}
            {activeTab === "tickets" && (
              <>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* Data Grid */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {loading && !data ? (
          <div className="p-6 space-y-3">
            <div className="h-8 bg-slate-100 rounded animate-pulse" />
            <div className="h-8 bg-slate-100 rounded animate-pulse" />
            <div className="h-8 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : activeTab === "bookings" ? (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="py-2.5 px-4 font-medium">Booking ID</th>
                <th className="py-2.5 px-4 font-medium">Customer</th>
                <th className="py-2.5 px-4 font-medium">Service</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Slot Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBookings.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                    {row.id}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{row.customer_name}</td>
                  <td className="py-2.5 px-4 text-slate-600">{row.service}</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                        row.status === "confirmed"
                          ? "text-green-700"
                          : row.status === "pending"
                            ? "text-amber-700"
                            : "text-red-700"
                      }`}
                    >
                      {row.status === "confirmed" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : row.status === "pending" ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600 text-right tabular-nums">
                    {row.slot_time}
                  </td>
                </tr>
              ))}
              {filteredBookings.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    No matching bookings found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : activeTab === "inventory" ? (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="py-2.5 px-4 font-medium">SKU</th>
                <th className="py-2.5 px-4 font-medium">Part Description</th>
                <th className="py-2.5 px-4 font-medium">Availability</th>
                <th className="py-2.5 px-4 font-medium text-right">Qty Available</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInventory.map((row) => (
                <tr key={row.sku} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                    {row.sku}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{row.name}</td>
                  <td className="py-2.5 px-4 text-xs font-medium">
                    {row.qty_available === 0 ? (
                      <span className="text-red-700">Out of stock</span>
                    ) : row.qty_available <= 5 ? (
                      <span className="text-amber-700">Low stock</span>
                    ) : (
                      <span className="text-green-700">In stock</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-900 text-right tabular-nums">
                    {row.qty_available}
                  </td>
                </tr>
              ))}
              {filteredInventory.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                    No matching inventory items found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="py-2.5 px-4 font-medium">Ticket ID</th>
                <th className="py-2.5 px-4 font-medium">Customer</th>
                <th className="py-2.5 px-4 font-medium">Issue Summary</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTickets.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                    {row.id}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                    {row.customer_name}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{row.issue}</td>
                  <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                    <span
                      className={
                        row.status === "resolved"
                          ? "text-green-700"
                          : row.status === "in_progress"
                            ? "text-amber-700"
                            : "text-red-700"
                      }
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                    {row.created_at.slice(0, 16).replace("T", " ")}
                  </td>
                </tr>
              ))}
              {filteredTickets.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    No matching support tickets found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
