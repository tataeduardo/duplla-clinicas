import type { ComponentType } from "react";
import {
  BookOpen,
  Calendar,
  LayoutDashboard,
  MessageCircle,
  Settings,
  Sparkles,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  comingSoon?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/conversas", label: "Conversas", icon: MessageCircle },
  { href: "/templates", label: "Templates", icon: Sparkles },
  { href: "/agenda", label: "Agenda", icon: Calendar },
  {
    href: "/base-conhecimento",
    label: "Base de Conhecimento",
    icon: BookOpen,
    comingSoon: true,
  },
  { href: "/configuracoes", label: "Configurações", icon: Settings, comingSoon: true },
];
