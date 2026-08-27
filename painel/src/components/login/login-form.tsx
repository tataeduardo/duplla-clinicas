"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const router = useRouter();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push("/dashboard");
  }

  return (
    <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-background/70 p-8 shadow-2xl backdrop-blur-md dark:border-white/20">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <div className="rounded bg-brand-magenta px-3 py-1.5">
          <span className="font-marker text-3xl leading-none text-brand-magenta-foreground">
            duplla
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Painel da sua clínica</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" placeholder="voce@clinica.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input id="password" type="password" placeholder="••••••••" required />
        </div>
        <Button
          type="submit"
          className="w-full bg-brand-magenta text-brand-magenta-foreground shadow-[0_0_24px_-4px] shadow-brand-magenta/60 transition-shadow hover:shadow-brand-magenta/80"
        >
          Entrar
        </Button>
      </form>
    </div>
  );
}
