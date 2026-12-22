import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { type Role } from "@/lib/auth/types";
import {
  Bell,
  Binoculars,
  BookOpen,
  Brain,
  Buildings,
  CalendarBlank,
  ChartBar,
  ChartLineUp,
  ClipboardText,
  ClockCountdown,
  ClockCounterClockwise,
  Database,
  FileText,
  Flag,
  FlowArrow,
  Funnel,
  Gauge,
  GraduationCap,
  Inbox,
  Kanban,
  Key,
  Lightbulb,
  ListChecks,
  Lock,
  Megaphone,
  Palette,
  PaperPlaneTilt,
  Phone,
  Plugs,
  PlugsConnected,
  PuzzlePiece,
  Receipt,
  Robot,
  ScalesSimple,
  ShareNetwork,
  ShieldCheck,
  Signpost,
  SlidersHorizontal,
  Smiley,
  Storefront,
  Tag,
  Toolbox,
  UserCircle,
  Users,
  UsersThree,
  WebhooksLogo,
} from "@/lib/ui/icons";

import {
  CENTRAL,
  NAV_CATALOG,
  NAV_GROUPS,
  type AbaDaCentral,
  type NavMetadata,
  type NavGroup,
} from "./catalogo";
import type { ModuloOpcional } from "@/lib/instalacao/modulos";
import type { CapacidadeDaOrganizacao } from "@/lib/organizacao/capacidades";

import { destinosDaInterface, type InterfaceSettings } from "./interface";
export { NAV_GROUPS, CENTRAL, CENTRAL_HREF, abaDaTela } from "./catalogo";
export type { NavGroup, NavGroupId } from "./catalogo";
const ICONS = {
  Bell,
  Binoculars,
  BookOpen,
  Brain,
  Buildings,
  CalendarBlank,
  ChartBar,
  ChartLineUp,
  ClipboardText,
  ClockCountdown,
  ClockCounterClockwise,
  Database,
  FileText,
  Flag,
  FlowArrow,
  Funnel,
  Gauge,
  GraduationCap,
  Inbox,
  Kanban,
  Key,
  Lightbulb,
  ListChecks,
  Lock,
  Megaphone,
  Palette,
  PaperPlaneTilt,
  Phone,
  Plugs,
  PlugsConnected,
  PuzzlePiece,
  Receipt,
  Robot,
  ScalesSimple,
  ShareNetwork,
  ShieldCheck,
  Signpost,
  SlidersHorizontal,
  Smiley,
  Storefront,
  Tag,
  Toolbox,
  UserCircle,
  Users,
  UsersThree,
  WebhooksLogo,
};
export interface NavDestination extends Omit<NavMetadata, "icon"> {
  icon: PhosphorIcon;
}
export const NAV_DESTINATIONS: NavDestination[] = NAV_CATALOG.map((d) => ({
  ...d,
  icon: ICONS[d.icon],
}));
/**
 * Único ponto de decisão de permissão da navegação.
 *
 * É o que dispensa os sete `usePermission()` que o Sidebar chamava em sequência
 * — hooks não rodam em laço condicional, então cada permissão exigia sua linha.
 * Como função pura, um `.filter()` resolve todas.
 */
export { canSee } from "./interface";

/** Projeção do menu lateral: só o que tem `sidebar: true`, agrupado, sem grupo vazio. */
export function sidebarGroups(
  isPlatformAdmin: boolean,
  role: Role | null,
  settings?: InterfaceSettings,
  modulos?: readonly ModuloOpcional[],
  capacidades?: readonly CapacidadeDaOrganizacao[],
): Array<{ group: NavGroup; items: NavDestination[] }> {
  const vistos = searchable(isPlatformAdmin, role, settings, modulos, capacidades);
  return NAV_GROUPS.map((group) => ({
    group,
    items: vistos.filter((d) => d.group === group.id && d.sidebar),
  })).filter((g) => g.items.length > 0);
}

export interface AbaVisivel {
  id: AbaDaCentral["id"];
  label: string;
  icon: PhosphorIcon;
  cartoes: Array<{ titulo: string; icon: PhosphorIcon; itens: NavDestination[] }>;
}

/** Projeção da central de Configurações: o que esta pessoa vê, sem cartão nem aba vazios. */
export function central(
  isPlatformAdmin: boolean,
  role: Role | null,
  settings?: InterfaceSettings,
  modulos?: readonly ModuloOpcional[],
  capacidades?: readonly CapacidadeDaOrganizacao[],
): AbaVisivel[] {
  const vistos = new Map<string, NavDestination>(
    searchable(isPlatformAdmin, role, settings, modulos, capacidades).map((d) => [d.href, d]),
  );
  return CENTRAL.map((aba) => ({
    id: aba.id,
    label: aba.label,
    icon: ICONS[aba.icon as keyof typeof ICONS],
    cartoes: aba.cartoes
      .map((c) => ({
        titulo: c.titulo,
        icon: ICONS[c.icon as keyof typeof ICONS],
        itens: c.hrefs.flatMap((href) => vistos.get(href) ?? []),
      }))
      .filter((c) => c.itens.length > 0),
  })).filter((aba) => aba.cartoes.length > 0);
}

/** Projeção do ⌘K: todo destino visível, do sidebar ou não. */
export function searchable(
  isPlatformAdmin: boolean,
  role: Role | null,
  settings?: InterfaceSettings,
  modulos?: readonly ModuloOpcional[],
  capacidades?: readonly CapacidadeDaOrganizacao[],
): NavDestination[] {
  const visible = new Set<string>(
    destinosDaInterface(settings, isPlatformAdmin, role, modulos, capacidades).map((d) => d.href),
  );
  return NAV_DESTINATIONS.filter((d) => visible.has(d.href));
}
