'use client';

import AdminGate from '@/components/ui/admin-gate';
import { StatistiquesPanel } from './statistiques-panel';

// Accès réservé aux administrateurs connectés (même garde que les autres pages de gestion).
export default function StatistiquesPage() {
  return (
    <AdminGate active="statistiques">
      <StatistiquesPanel />
    </AdminGate>
  );
}
