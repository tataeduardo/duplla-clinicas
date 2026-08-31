import { DashboardView } from "@/components/dashboard/dashboard-view";

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do <span className="font-marker text-brand-magenta">atendimento</span> da
          sua clínica
        </p>
      </div>

      <DashboardView />
    </div>
  );
}
