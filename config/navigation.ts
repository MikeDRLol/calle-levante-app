import type { LucideIcon } from "lucide-react";
import {
  Calendar,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Mail,
  MessageCircle,
  Music2,
  Package,
  Receipt,
  Settings,
  Tag,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  description: string;
};

export const mainNavItems: NavItem[] = [
  {
    title: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    description: "Resumen general del negocio",
  },
  {
    title: "Eventos",
    href: "/eventos",
    icon: Music2,
    description: "Gestión de eventos musicales",
  },
  {
    title: "Conversaciones",
    href: "/conversaciones",
    icon: MessageCircle,
    description: "WhatsApp con clientes",
  },
  {
    title: "Correos",
    href: "/correos",
    icon: Mail,
    description: "Peticiones que llegan por email",
  },
  {
    title: "Clientes",
    href: "/clientes",
    icon: Users,
    description: "Base de datos de clientes",
  },
  {
    title: "Personal",
    href: "/personal",
    icon: UserRound,
    description: "Técnicos, músicos y comerciales",
  },
  {
    title: "Calendario",
    href: "/calendario",
    icon: Calendar,
    description: "Agenda y planificación",
  },
  {
    title: "Liquidaciones",
    href: "/liquidaciones",
    icon: Wallet,
    description: "Liquidaciones y pagos a terceros",
  },
  {
    title: "Bizums",
    href: "/bizums",
    icon: CreditCard,
    description: "Registro de pagos Bizum",
  },
  {
    title: "Material",
    href: "/material",
    icon: Package,
    description: "Inventario y equipamiento",
  },
  {
    title: "Albaranes",
    href: "/albaranes",
    icon: ClipboardList,
    description: "Albaranes de salida y notas de abono",
  },
  {
    title: "Facturas",
    href: "/facturas",
    icon: Receipt,
    description: "Facturación y documentos",
  },
  {
    title: "Tarifas",
    href: "/tarifas",
    icon: Tag,
    description: "Precios por tipo de evento y extras",
  },
  {
    title: "Configuración",
    href: "/configuracion",
    icon: Settings,
    description: "Ajustes de la aplicación",
  },
];

export const appConfig = {
  name: "Calle Levante",
  tagline: "Gestión de eventos musicales",
} as const;
