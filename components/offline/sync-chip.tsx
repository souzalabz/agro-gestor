"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  getSyncSnapshot,
  type SyncSnapshot,
} from "@/lib/offline/sync";

export function SyncChip() {
  const [snapshot, setSnapshot] = useState<SyncSnapshot | null>(null);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      try {
        const next = await getSyncSnapshot();
        if (active) setSnapshot(next);
      } catch {
        // Sem IndexedDB, o chip apenas não aparece.
      }
    };

    void refresh();

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<SyncSnapshot>).detail;
      if (active) setSnapshot(detail);
    };

    const onOffline = () =>
      setSnapshot((current) => (current ? { ...current, online: false } : current));
    const onOnline = () =>
      setSnapshot((current) => (current ? { ...current, online: true } : current));

    window.addEventListener("agro:sync", handler);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    return () => {
      active = false;
      window.removeEventListener("agro:sync", handler);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (!snapshot) return null;

  if (!snapshot.online) {
    return (
      <Link href="/diario" aria-label="Estado da sincronização">
        <Badge tone="accent">
          <WifiOff className="mr-1 size-3" aria-hidden />
          Offline
        </Badge>
      </Link>
    );
  }

  if (snapshot.conflicts > 0) {
    return (
      <Link href="/rebanho" aria-label="Edições em conflito">
        <Badge tone="danger">
          <AlertTriangle className="mr-1 size-3" aria-hidden />
          {snapshot.conflicts} conflito{snapshot.conflicts > 1 ? "s" : ""}
        </Badge>
      </Link>
    );
  }

  if (snapshot.error) {
    return (
      <Link href="/diario" aria-label="Erro de sincronização">
        <Badge tone="danger">
          <AlertTriangle className="mr-1 size-3" aria-hidden />
          Sync com erro
        </Badge>
      </Link>
    );
  }

  if (snapshot.pending > 0) {
    return (
      <Link href="/diario" aria-label="Registros pendentes de sincronização">
        <Badge tone="accent">
          <RefreshCw className="mr-1 size-3" aria-hidden />
          {snapshot.pending} pendente{snapshot.pending > 1 ? "s" : ""}
        </Badge>
      </Link>
    );
  }

  return (
    <Link href="/diario" aria-label="Tudo sincronizado">
      <Badge tone="success">
        <CheckCircle2 className="mr-1 size-3" aria-hidden />
        Sincronizado
      </Badge>
    </Link>
  );
}
