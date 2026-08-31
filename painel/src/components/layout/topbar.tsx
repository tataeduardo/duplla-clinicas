"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

interface ClinicaAtual {
  nome: string;
}

export function Topbar() {
  const router = useRouter();
  const [clinica, setClinica] = useState<ClinicaAtual | null>(null);

  useEffect(() => {
    fetch("/api/painel/me")
      .then((resposta) => {
        if (resposta.status === 401) {
          router.push("/login");
          return null;
        }
        return resposta.ok ? resposta.json() : null;
      })
      .then(setClinica)
      .catch(() => setClinica(null));
  }, [router]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
    }
  }

  return (
    <header className="flex h-16 items-center justify-between border-b bg-background px-4 md:px-6">
      <MobileNav />
      <div className="hidden md:block" />
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <div className="flex items-center gap-2 rounded-full border px-3 py-1.5">
          <div className="h-6 w-6 rounded-full bg-brand-magenta/20" />
          <span className="text-sm font-medium">{clinica?.nome ?? "Carregando..."}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Sair">
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
