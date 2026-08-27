import { Sparkles } from "lucide-react";

export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-magenta/10">
        <Sparkles className="h-6 w-6 text-brand-magenta" />
      </div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Essa funcionalidade está em construção e chega em breve.
      </p>
    </div>
  );
}
