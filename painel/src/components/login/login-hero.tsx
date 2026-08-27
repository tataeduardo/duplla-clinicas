import { Meteors } from "@/components/ui/meteors";

export function LoginHero() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-brand-magenta/20 via-background to-background" />
      <Meteors number={20} />
    </div>
  );
}
