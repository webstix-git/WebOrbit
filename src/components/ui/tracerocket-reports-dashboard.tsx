import * as React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  Calendar,
  Search,
  Bell,
  HelpCircle,
  Share2,
  RefreshCw,
  Upload,
  ChevronDown,
  SlidersHorizontal,
  MoreHorizontal,
  Star,
  CheckCircle2,
  Clock,
  Sparkles,
  LayoutGrid,
  Users2,
  BarChart3,
  Layers,
  Settings,
  ArrowUpRight,
  ShieldCheck,
  AlertCircle,
  Factory,
  Cpu,
  Boxes,
} from "lucide-react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const DEFAULT_REFERRAL_URL = "#";

export interface ProductionProgressMetric {
  label: string;
  value: number | string;
  color?: string;
}

export interface ChartPoint {
  date: string;
  value: number;
}

export interface ComponentStatusItem {
  id: string;
  title: string;
  delta?: string;
  count: number;
  variant: "indigo" | "emerald" | "amber" | "rose";
}

export interface SupplierItem {
  id: string;
  name: string;
  location: string;
  orders: number;
  deliveryRate: number;
  passRate: number;
  rating: number;
  status: "Passed" | "Review";
  icon?: "factory" | "cpu" | "boxes" | "shield";
}

export interface TraceRocketDashboardProps {
  title?: string;
  dateRange?: string;
  productionMetrics?: ProductionProgressMetric[];
  chartData?: ChartPoint[];
  statusItems?: ComponentStatusItem[];
  suppliers?: SupplierItem[];
  frameMode?: "tablet" | "none";
  activeNav?: string;
  referralUrl?: string;
  onRefresh?: () => void;
  onExport?: () => void;
  onShare?: () => void;
  className?: string;
}

const defaultProductionMetrics: ProductionProgressMetric[] = [
  { label: "Design", value: 18, color: "bg-neutral-400" },
  { label: "MFG", value: 2, color: "bg-emerald-400" },
  { label: "Inspect", value: 4, color: "bg-amber-400" },
  { label: "Review", value: 12, color: "bg-sky-400" },
  { label: "Ready", value: 26, color: "bg-emerald-500" },
];

const defaultChartData: ChartPoint[] = [
  { date: "Feb 01", value: 22 },
  { date: "Mar 01", value: 25 },
  { date: "Apr 01", value: 18 },
  { date: "May 01", value: 38 },
  { date: "Jul 01", value: 58 },
  { date: "Aug 01", value: 42 },
  { date: "Sep 01", value: 49 },
  { date: "Oct 01", value: 36 },
];

const defaultStatusItems: ComponentStatusItem[] = [
  {
    id: "in-production",
    title: "In production",
    delta: "+6 comp.",
    count: 86,
    variant: "indigo",
  },
  {
    id: "completed",
    title: "Completed",
    delta: "+11 comp.",
    count: 142,
    variant: "emerald",
  },
  {
    id: "awaiting-inspection",
    title: "Awaiting inspection",
    count: 23,
    variant: "amber",
  },
  {
    id: "quality-gaps",
    title: "Quality gaps",
    count: 4,
    variant: "rose",
  },
];

const defaultSuppliers: SupplierItem[] = [
  {
    id: "orbital-forge",
    name: "Orbital Forge Co.",
    location: "Huntsville, AL",
    orders: 6,
    deliveryRate: 96,
    passRate: 96,
    rating: 4.9,
    status: "Passed",
    icon: "factory",
  },
  {
    id: "ferrotype-machining",
    name: "Ferrotype Machining",
    location: "Bremen, DE",
    orders: 12,
    deliveryRate: 89,
    passRate: 97,
    rating: 4.8,
    status: "Review",
    icon: "cpu",
  },
  {
    id: "apex-composites",
    name: "Apex Composites",
    location: "Turin, IT",
    orders: 4,
    deliveryRate: 88,
    passRate: 85,
    rating: 4.8,
    status: "Passed",
    icon: "boxes",
  },
];

function BrandRotorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-5 w-5", className)}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" className="fill-current opacity-90" />
      <path
        d="M12 2C13.5 5 15.5 7.5 18 8C19.5 8.3 21 8 22 7C21 10 18.5 12 16 12C13.5 12 12 10 12 7V2Z"
        className="fill-current opacity-70"
      />
      <path
        d="M22 12C19 13.5 16.5 15.5 16 18C15.7 19.5 16 21 17 22C14 21 12 18.5 12 16C12 13.5 14 12 17 12H22Z"
        className="fill-current opacity-80"
      />
      <path
        d="M12 22C10.5 19 8.5 16.5 6 16C4.5 15.7 3 16 2 17C3 14 5.5 12 8 12C10.5 12 12 14 12 17V22Z"
        className="fill-current opacity-70"
      />
      <path
        d="M2 12C5 10.5 7.5 8.5 8 6C8.3 4.5 8 3 7 2C10 3 12 5.5 12 8C12 10.5 10 12 7 12H2Z"
        className="fill-current opacity-80"
      />
    </svg>
  );
}

function SupplierLogo({
  type,
  className,
}: {
  type?: SupplierItem["icon"];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "h-8 w-8 rounded-lg bg-neutral-800/80 border border-neutral-700/60 flex items-center justify-center text-neutral-300 shrink-0",
        className
      )}
    >
      {type === "cpu" ? (
        <Cpu className="h-4 w-4 text-neutral-300" />
      ) : type === "boxes" ? (
        <Boxes className="h-4 w-4 text-neutral-300" />
      ) : type === "shield" ? (
        <ShieldCheck className="h-4 w-4 text-neutral-300" />
      ) : (
        <Factory className="h-4 w-4 text-neutral-300" />
      )}
    </div>
  );
}

export function TraceRocketReportsDashboard({
  title = "Reports",
  dateRange = "Feb 01, 2026 - Oct 01, 2026",
  productionMetrics = defaultProductionMetrics,
  chartData = defaultChartData,
  statusItems = defaultStatusItems,
  suppliers = defaultSuppliers,
  frameMode = "tablet",
  activeNav = "reports",
  referralUrl = DEFAULT_REFERRAL_URL,
  onRefresh,
  onExport,
  onShare,
  className,
}: TraceRocketDashboardProps) {
  const [activePointIndex, setActivePointIndex] = React.useState<number>(4);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [shareFeedback, setShareFeedback] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  const handleRefreshClick = () => {
    setIsRefreshing(true);
    onRefresh?.();
    setTimeout(() => setIsRefreshing(false), 800);
  };

  const handleShareClick = () => {
    if (onShare) {
      onShare();
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(referralUrl);
      setShareFeedback(true);
      setTimeout(() => setShareFeedback(false), 2000);
    }
  };

  // Filter suppliers by query
  const filteredSuppliers = React.useMemo(() => {
    if (!searchQuery.trim()) return suppliers;
    const q = searchQuery.toLowerCase();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.location.toLowerCase().includes(q)
    );
  }, [suppliers, searchQuery]);

  // Area Chart Calculations
  const chartHeight = 160;
  const chartWidth = 560;
  const paddingX = 24;
  const paddingY = 20;

  const points = React.useMemo(() => {
    const usableWidth = chartWidth - paddingX * 2;
    const usableHeight = chartHeight - paddingY * 2;
    const step = usableWidth / Math.max(1, chartData.length - 1);

    return chartData.map((d, index) => {
      const x = paddingX + index * step;
      const normalizedY = d.value / 100;
      const y = chartHeight - paddingY - normalizedY * usableHeight;
      return { ...d, x, y };
    });
  }, [chartData]);

  // Construct smooth monotonic cubic bezier path
  const { linePath, areaPath } = React.useMemo(() => {
    if (points.length < 2) return { linePath: "", areaPath: "" };

    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const cp1x = curr.x + (next.x - curr.x) / 2;
      const cp1y = curr.y;
      const cp2x = curr.x + (next.x - curr.x) / 2;
      const cp2y = next.y;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${next.x} ${next.y}`;
    }

    const last = points[points.length - 1];
    const first = points[0];
    const area = `${d} L ${last.x} ${chartHeight - paddingY} L ${first.x} ${
      chartHeight - paddingY
    } Z`;

    return { linePath: d, areaPath: area };
  }, [points]);

  const activePoint = points[activePointIndex] || points[0];

  const dashboardContent = (
    <div className="flex w-full min-h-[780px] bg-[#0c0e12] text-neutral-100 font-sans selection:bg-neutral-800 selection:text-white antialiased">
      {/* Left Sidebar Navigation */}
      <aside
        aria-label="Navigation sidebar"
        className="w-14 sm:w-16 border-r border-neutral-800/80 bg-[#0a0c0f] flex flex-col items-center justify-between py-4 sm:py-5 shrink-0"
      >
        <div className="flex flex-col items-center gap-6 w-full">
          {/* Brand mark */}
          <a
            href={referralUrl}
            target={referralUrl.startsWith("http") ? "_blank" : undefined}
            rel={referralUrl.startsWith("http") ? "noopener noreferrer" : undefined}
            title="Explore on 21st.dev"
            className="group h-9 w-9 rounded-xl bg-neutral-800/90 border border-neutral-700/60 flex items-center justify-center text-neutral-200 hover:text-emerald-400 hover:border-emerald-500/40 transition-colors"
          >
            <BrandRotorIcon className="h-5 w-5 transition-transform duration-300 group-hover:rotate-45" />
          </a>

          {/* Primary nav buttons */}
          <nav className="flex flex-col items-center gap-2 w-full px-2" aria-label="Main menu">
            <button
              type="button"
              className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors",
                activeNav === "dashboard" && "text-white bg-neutral-800/80"
              )}
              title="Dashboard"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors",
                activeNav === "optimizer" && "text-white bg-neutral-800/80"
              )}
              title="AI Optimizer"
            >
              <Sparkles className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors",
                activeNav === "schedule" && "text-white bg-neutral-800/80"
              )}
              title="Schedule"
            >
              <Clock className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors",
                activeNav === "suppliers" && "text-white bg-neutral-800/80"
              )}
              title="Suppliers"
            >
              <Users2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={cn(
                "relative h-9 w-9 rounded-lg flex items-center justify-center text-emerald-400 bg-neutral-800/90 border border-emerald-500/30 transition-colors shadow-xs",
                activeNav === "reports" && "ring-1 ring-emerald-500/20"
              )}
              title="Reports (Active)"
            >
              <BarChart3 className="h-4 w-4" />
              <span className="absolute -right-1 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
            </button>
            <button
              type="button"
              className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors",
                activeNav === "integrations" && "text-white bg-neutral-800/80"
              )}
              title="Integrations"
            >
              <Layers className="h-4 w-4" />
            </button>
          </nav>
        </div>

        {/* Bottom controls & profile */}
        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/60 transition-colors"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <div
            className="h-7 w-7 rounded-full bg-gradient-to-tr from-neutral-700 to-neutral-500 border border-neutral-600 flex items-center justify-center text-[10px] font-semibold text-white shadow-xs cursor-pointer"
            title="Active user session"
          >
            TR
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header Bar */}
        <header className="border-b border-neutral-800/80 bg-[#0c0e12]/95 backdrop-blur-sm px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {/* Header Title */}
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
              {title}
            </h1>
          </div>

          {/* Search, Notifications & User Session */}
          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            {/* Search Input */}
            <div className="relative hidden md:block w-52 lg:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-8 rounded-lg bg-neutral-900/90 border border-neutral-800 text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-neutral-600 focus:ring-1 focus:ring-neutral-600 transition-colors"
              />
              <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-neutral-500 font-mono">
                ⌘K
              </kbd>
            </div>

            {/* Notification Bell */}
            <button
              type="button"
              className="relative h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors"
              title="Notifications"
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
            </button>

            {/* Help Button */}
            <button
              type="button"
              className="h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors"
              title="Help & documentation"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>

            {/* User Profile Pill */}
            <div className="flex items-center gap-1.5 pl-1">
              <div className="h-7 w-7 rounded-md bg-sky-600 text-white font-semibold text-xs flex items-center justify-center shadow-xs">
                T
              </div>
              <ChevronDown className="h-3 w-3 text-neutral-400" />
            </div>
          </div>
        </header>

        {/* Action Controls & Date Range Filter */}
        <section
          aria-label="Filter and export actions"
          className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/40"
        >
          {/* Date range pill */}
          <div className="inline-flex items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900/80 px-3 py-1.5 text-xs text-neutral-300 shadow-2xs">
            <Calendar className="h-3.5 w-3.5 text-neutral-400" />
            <span className="font-medium">{dateRange}</span>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshClick}
              className={cn(
                "h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors",
                isRefreshing && "animate-spin text-emerald-400"
              )}
              title="Refresh dataset"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onExport}
              className="h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors"
              title="Export report"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>

            {/* Share / Referral CTA Button */}
            <button
              type="button"
              onClick={handleShareClick}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 px-3 text-xs font-medium text-white hover:bg-neutral-700 hover:border-neutral-600 active:scale-98 transition-all shadow-xs"
            >
              <Share2 className="h-3.5 w-3.5 text-neutral-300" />
              <span>{shareFeedback ? "Link copied" : "Share"}</span>
            </button>
          </div>
        </section>

        {/* Dashboard Grid Content */}
        <div className="flex-1 p-4 sm:p-5 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Top Row: Production progress & Components by status */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* Card 1: Production Progress */}
            <article
              aria-label="Production progress card"
              className="lg:col-span-7 xl:col-span-8 rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5 flex flex-col justify-between"
            >
              <div>
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-neutral-800/60">
                  <h2 className="text-sm font-semibold text-white tracking-tight">
                    Production progress
                  </h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                      title="Adjust filters"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                      title="More options"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Subheader metrics counter row */}
                <div className="grid grid-cols-5 gap-2 sm:gap-3 py-3 border-b border-neutral-800/40">
                  {productionMetrics.map((m, idx) => (
                    <div key={idx} className="flex flex-col">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            m.color || "bg-neutral-400"
                          )}
                        />
                        <span className="text-[11px] text-neutral-400 font-medium truncate">
                          {m.label}
                        </span>
                      </div>
                      <span className="text-lg sm:text-xl font-bold font-mono tracking-tight text-white">
                        {m.value}
                      </span>
                    </div>
                  ))}
                </div>

                {/* SVG Area Chart */}
                <div className="relative pt-4 w-full">
                  <div className="flex justify-between items-stretch">
                    {/* Y-axis markers */}
                    <div className="flex flex-col justify-between text-[10px] font-mono text-neutral-500 pr-2 select-none h-36">
                      <span>100</span>
                      <span>80</span>
                      <span>60</span>
                      <span>40</span>
                      <span>20</span>
                      <span>0</span>
                    </div>

                    {/* Chart Canvas */}
                    <div className="relative flex-1 h-36">
                      <svg
                        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                        preserveAspectRatio="none"
                        className="w-full h-full overflow-visible"
                      >
                        <defs>
                          <linearGradient
                            id="emeraldAreaGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#10b981"
                              stopOpacity="0.28"
                            />
                            <stop
                              offset="60%"
                              stopColor="#10b981"
                              stopOpacity="0.08"
                            />
                            <stop
                              offset="100%"
                              stopColor="#10b981"
                              stopOpacity="0.0"
                            />
                          </linearGradient>
                          <filter
                            id="glowFilter"
                            x="-20%"
                            y="-20%"
                            width="140%"
                            height="140%"
                          >
                            <feDropShadow
                              dx="0"
                              dy="2"
                              stdDeviation="3"
                              floodColor="#10b981"
                              floodOpacity="0.4"
                            />
                          </filter>
                        </defs>

                        {/* Horizontal guide lines */}
                        {[20, 50, 80, 110, 140].map((y, i) => (
                          <line
                            key={i}
                            x1={paddingX}
                            y1={y}
                            x2={chartWidth - paddingX}
                            y2={y}
                            stroke="rgba(255,255,255,0.04)"
                            strokeDasharray="3 3"
                          />
                        ))}

                        {/* Area Fill */}
                        <path
                          d={areaPath}
                          fill="url(#emeraldAreaGradient)"
                          className="transition-all duration-300"
                        />

                        {/* Neon Spline Line */}
                        <path
                          d={linePath}
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="2.25"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          filter="url(#glowFilter)"
                        />

                        {/* Active vertical guide line */}
                        <line
                          x1={activePoint.x}
                          y1={paddingY}
                          x2={activePoint.x}
                          y2={chartHeight - paddingY}
                          stroke="#10b981"
                          strokeOpacity="0.4"
                          strokeWidth="1.2"
                          strokeDasharray="2 2"
                        />

                        {/* Active point marker dot */}
                        <circle
                          cx={activePoint.x}
                          cy={activePoint.y}
                          r="4.5"
                          className="fill-emerald-400 stroke-[#0c0e12] stroke-2 shadow-sm"
                        />
                        <circle
                          cx={activePoint.x}
                          cy={activePoint.y}
                          r="8"
                          fill="none"
                          stroke="#10b981"
                          strokeOpacity="0.3"
                          strokeWidth="1.5"
                        />
                      </svg>

                      {/* Interactive hover overlays across points */}
                      <div className="absolute inset-0 flex justify-between">
                        {points.map((p, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onMouseEnter={() => setActivePointIndex(idx)}
                            onClick={() => setActivePointIndex(idx)}
                            className="flex-1 h-full opacity-0 cursor-pointer"
                            aria-label={`Inspect ${p.date}`}
                          />
                        ))}
                      </div>

                      {/* Floating Tooltip Indicator */}
                      <div
                        className="absolute -top-1 pointer-events-none transition-all duration-150 transform -translate-x-1/2 rounded bg-neutral-800 border border-neutral-700/80 px-2 py-0.5 text-[10px] font-mono text-emerald-300 shadow-md flex items-center gap-1"
                        style={{
                          left: `${
                            (activePoint.x / chartWidth) * 100
                          }%`,
                        }}
                      >
                        <span className="font-semibold">{activePoint.value}</span>
                        <span className="text-neutral-400">units</span>
                      </div>
                    </div>
                  </div>

                  {/* X-axis date labels */}
                  <div className="flex justify-between pl-7 pr-4 pt-2 text-[10px] font-mono text-neutral-400 select-none">
                    {points.map((p, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          "transition-colors",
                          idx === activePointIndex &&
                            "text-emerald-400 font-semibold"
                        )}
                      >
                        {p.date}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </article>

            {/* Card 2: Components by status */}
            <article
              aria-label="Components by status card"
              className="lg:col-span-5 xl:col-span-4 rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5 flex flex-col justify-between"
            >
              <div>
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-neutral-800/60">
                  <h2 className="text-sm font-semibold text-white tracking-tight">
                    Components by status
                  </h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                      title="Filter categories"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                      title="More options"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4 Status Progress Bars / Cards */}
                <div className="mt-3.5 space-y-2.5">
                  {statusItems.map((item) => {
                    const isIndigo = item.variant === "indigo";
                    const isEmerald = item.variant === "emerald";
                    const isAmber = item.variant === "amber";
                    const isRose = item.variant === "rose";

                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "rounded-lg p-3 border transition-colors flex items-center justify-between",
                          isIndigo &&
                            "bg-gradient-to-r from-slate-900/90 via-indigo-950/40 to-slate-900/80 border-indigo-500/30 text-indigo-100",
                          isEmerald &&
                            "bg-gradient-to-r from-emerald-950/60 via-emerald-900/40 to-emerald-950/30 border-emerald-500/40 text-emerald-100",
                          isAmber &&
                            "bg-gradient-to-r from-amber-950/50 via-amber-900/30 to-neutral-900/60 border-amber-500/30 text-amber-100",
                          isRose &&
                            "bg-gradient-to-r from-rose-950/40 via-neutral-900/60 to-neutral-900/40 border-rose-500/20 text-rose-100"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full shrink-0",
                              isIndigo && "bg-indigo-400",
                              isEmerald && "bg-emerald-400",
                              isAmber && "bg-amber-400",
                              isRose && "bg-rose-400"
                            )}
                          />
                          <div className="truncate">
                            <span className="text-xs font-medium text-white">
                              {item.title}
                            </span>
                            {item.delta && (
                              <span
                                className={cn(
                                  "ml-2 text-[10px] font-mono",
                                  isIndigo && "text-indigo-300/80",
                                  isEmerald && "text-emerald-300/80"
                                )}
                              >
                                {item.delta}
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={cn(
                            "text-base sm:text-lg font-bold font-mono tracking-tight shrink-0",
                            isIndigo && "text-indigo-200",
                            isEmerald && "text-emerald-300",
                            isAmber && "text-amber-200",
                            isRose && "text-rose-200"
                          )}
                        >
                          {item.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Card Footer note */}
              <div className="pt-3 mt-2 border-t border-neutral-800/40 flex items-center justify-between text-[11px] text-neutral-400">
                <span>Total tracked: 255 items</span>
                <a
                  href={referralUrl}
                  target={referralUrl.startsWith("http") ? "_blank" : undefined}
                  rel={referralUrl.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="hover:text-emerald-400 inline-flex items-center gap-0.5 transition-colors"
                >
                  <span>Audit report</span>
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            </article>
          </div>

          {/* Bottom Row: Supplier performance */}
          <article
            aria-label="Supplier performance table"
            className="rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-neutral-800/60">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white tracking-tight">
                  Supplier performance
                </h2>
                <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] font-mono text-neutral-400">
                  {filteredSuppliers.length} active
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                  title="Search records"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                  title="Filter vendors"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
                  title="Table actions"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-neutral-300">
                <thead>
                  <tr className="border-b border-neutral-800/60 text-[11px] font-medium text-neutral-400 select-none">
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      Supplier
                    </th>
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      Active orders
                    </th>
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      On time delivery
                    </th>
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      Pass rate
                    </th>
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      Quality rating
                    </th>
                    <th scope="col" className="py-3 px-3.5 font-normal">
                      Status
                    </th>
                    <th scope="col" className="py-3 px-3.5 text-right font-normal">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/40">
                  {filteredSuppliers.map((supplier) => (
                    <tr
                      key={supplier.id}
                      className="hover:bg-neutral-800/30 transition-colors group"
                    >
                      {/* Supplier Column */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-3">
                          <SupplierLogo type={supplier.icon} />
                          <div>
                            <div className="font-medium text-white group-hover:text-emerald-400 transition-colors">
                              {supplier.name}
                            </div>
                            <div className="text-[11px] text-neutral-400">
                              {supplier.location}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Active Orders */}
                      <td className="py-3 px-3.5 font-mono text-neutral-200">
                        <span className="font-semibold text-white">
                          {supplier.orders}
                        </span>{" "}
                        <span className="text-neutral-400 text-[11px]">orders</span>
                      </td>

                      {/* On Time Delivery */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-24 sm:w-28 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                              style={{ width: `${supplier.deliveryRate}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-neutral-300">
                            {supplier.deliveryRate}%
                          </span>
                        </div>
                      </td>

                      {/* Pass Rate */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-24 sm:w-28 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-400"
                              style={{ width: `${supplier.passRate}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-neutral-300">
                            {supplier.passRate}%
                          </span>
                        </div>
                      </td>

                      {/* Quality Rating */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center text-amber-400">
                            {[...Array(5)].map((_, i) => (
                              <Star
                                key={i}
                                className="h-3 w-3 fill-amber-400"
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                          <span className="font-mono font-medium text-xs text-neutral-200">
                            {supplier.rating}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3.5">
                        {supplier.status === "Passed" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-400">
                            <AlertCircle className="h-3 w-3" />
                            Review
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-3.5 text-right">
                        <button
                          type="button"
                          className="h-7 w-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 inline-flex items-center justify-center transition-colors"
                          title="Open supplier options"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </main>
    </div>
  );

  // If frameMode is "none", render just the clean dashboard layout
  if (frameMode === "none") {
    return (
      <div className={cn("w-full rounded-2xl overflow-hidden border border-neutral-800 shadow-2xl", className)}>
        {dashboardContent}
      </div>
    );
  }

  // Tablet Hardware Mockup Frame
  return (
    <div
      className={cn(
        "w-full max-w-6xl mx-auto rounded-[32px] sm:rounded-[38px] p-3 sm:p-4 bg-gradient-to-b from-neutral-800 via-neutral-900 to-neutral-950 border border-neutral-700/80 shadow-2xl ring-1 ring-white/10",
        className
      )}
    >
      {/* Tablet Hardware Top Edge / Camera Sensor */}
      <div className="relative pb-2.5 flex items-center justify-center">
        {/* Front Camera Dot */}
        <div className="h-2 w-2 rounded-full bg-neutral-950 border border-neutral-800 shadow-inner flex items-center justify-center">
          <span className="h-0.5 w-0.5 rounded-full bg-sky-900/60" />
        </div>
      </div>

      {/* Tablet Screen Surface */}
      <div className="rounded-[22px] sm:rounded-[26px] overflow-hidden border border-neutral-800/90 bg-[#0c0e12] shadow-inner flex flex-col">
        {/* Browser Top Chrome Bar */}
        <div className="h-9 px-3.5 sm:px-4 bg-[#12151a] border-b border-neutral-800/80 flex items-center justify-between text-xs text-neutral-400 select-none">
          {/* Back, Forward, Tabs */}
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700/60" />
          </div>

          {/* Centered Address Pill with Referral Destination */}
          <a
            href={referralUrl}
            target={referralUrl.startsWith("http") ? "_blank" : undefined}
            rel={referralUrl.startsWith("http") ? "noopener noreferrer" : undefined}
            title="Open on 21st.dev"
            className="group h-6 px-3 rounded-full bg-neutral-900/90 border border-neutral-800 flex items-center gap-1.5 text-[11px] text-neutral-300 hover:text-white hover:border-neutral-700 transition-colors"
          >
            <span className="text-[10px] text-emerald-400">🔒</span>
            <span className="font-mono text-neutral-200">tracerocket.com</span>
            <ArrowUpRight className="h-3 w-3 text-neutral-400 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
          </a>

          {/* Right browser icons */}
          <div className="flex items-center gap-2 text-neutral-400">
            <span className="text-xs hover:text-white cursor-pointer">⟳</span>
            <span className="text-xs hover:text-white cursor-pointer">+</span>
            <span className="text-xs hover:text-white cursor-pointer">⊞</span>
          </div>
        </div>

        {/* Dashboard Core Content */}
        {dashboardContent}
      </div>
    </div>
  );
}

export default TraceRocketReportsDashboard;
