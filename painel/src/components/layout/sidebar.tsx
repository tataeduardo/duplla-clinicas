import { BrandMark } from "./brand-mark";
import { NavLinks } from "./nav-links";

export function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r bg-background md:flex">
      <div className="flex h-16 items-center gap-2 border-b px-4">
        <BrandMark />
      </div>
      <NavLinks />
    </aside>
  );
}
