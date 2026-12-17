import Link from "next/link";
import { CalendarPlus, FileText, Mail, MessageCircle, Wallet } from "lucide-react";

export type TimelineItem = {
  id: string;
  at: string;
  kind: "event" | "payment" | "email" | "delivery" | "whatsapp";
  title: string;
  detail: string;
  href: string;
};

const ICONS = {
  event: CalendarPlus,
  payment: Wallet,
  email: Mail,
  delivery: FileText,
  whatsapp: MessageCircle,
};

const when = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

export function ClientTimeline({ items }: { items: TimelineItem[] }) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Historial</h2>
      </div>
      {items.length === 0 ? (
        <p className="p-4 text-sm text-zinc-500 dark:text-zinc-400">Sin actividad todavía.</p>
      ) : (
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {items.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <li key={item.id}>
                <Link href={item.href} className="flex gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <Icon className="mt-0.5 size-4 shrink-0 text-zinc-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">{item.title}</p>
                      <span className="text-xs text-zinc-400">{when.format(new Date(item.at))}</span>
                    </div>
                    {item.detail ? (
                      <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">{item.detail}</p>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
