import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between border-b bg-background px-4 md:px-6">
      <MobileNav />
      <div className="hidden md:block" />
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <div className="flex items-center gap-2 rounded-full border px-3 py-1.5">
          <div className="h-6 w-6 rounded-full bg-brand-magenta/20" />
          <span className="text-sm font-medium">Clínica Sorriso</span>
        </div>
      </div>
    </header>
  );
}
