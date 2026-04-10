import { useEffect, useState } from "react";
import type { JSX } from "react";
import { OverviewPanel } from "./features/overview/OverviewPanel";
import { WorkspaceSidebar } from "./features/workspace/WorkspaceSidebar";
import { SummaryPanel } from "./features/summary/SummaryPanel";
import { ExternalMenuPanel } from "./features/external-menu/ExternalMenuPanel";
import { OrdersPanel } from "./features/orders/OrdersPanel";
import { IikoCardPanel } from "./features/iikocard/IikoCardPanel";
import { cn } from "./lib/utils";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";

const workspaceTabs = [
  { id: "overview", label: "Обзор" },
  { id: "summary", label: "Сводка" },
  { id: "external-menu", label: "Внешнее меню" },
  { id: "iikocard", label: "iikoCard" },
  { id: "orders", label: "Заказы" },
];

const STORAGE_KEY = "workspace:activeTab";

const resolveInitialTab = () => {
  if (typeof window === "undefined") {
    return workspaceTabs[0].id;
  }
  const stored = window.localStorage?.getItem(STORAGE_KEY);
  if (stored && workspaceTabs.some((tab) => tab.id === stored)) {
    return stored;
  }
  return workspaceTabs[0].id;
};

const App = () => {
  const [activeTab, setActiveTab] = useState(resolveInitialTab);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage?.setItem(STORAGE_KEY, activeTab);
  }, [activeTab]);

  const tabPanels: Record<(typeof workspaceTabs)[number]["id"], JSX.Element> = {
    overview: <OverviewPanel />,
    summary: <SummaryPanel />,
    "external-menu": <ExternalMenuPanel />,
    iikocard: <IikoCardPanel />,
    orders: <OrdersPanel />,
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-background text-text">
        <div className="flex w-full flex-col gap-6 px-2 py-3 sm:px-4 lg:py-6">
          <section className="grid gap-8 lg:grid-cols-[345px_minmax(0,1fr)]">
            <WorkspaceSidebar />

            <div className="space-y-8" id="workspace-tabs">
              <div className="flex flex-wrap items-center justify-start gap-4 text-left">
                <div className="inline-flex flex-wrap gap-2 rounded-full border border-border/60 bg-surface-highlight/40 p-1">
                  {workspaceTabs.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={cn(
                          "rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
                          isActive ? "bg-accent text-white shadow-glow" : "text-text-muted hover:text-text",
                        )}
                        onClick={() => setActiveTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="w-full rounded-2xl border border-border/60 bg-surface/60 p-6">
                {workspaceTabs.map((tab) => (
                  <div key={tab.id} className={cn(activeTab !== tab.id && "hidden")} aria-hidden={activeTab !== tab.id}>
                    {tabPanels[tab.id]}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </ProtectedRoute>
  );
};

export default App;
