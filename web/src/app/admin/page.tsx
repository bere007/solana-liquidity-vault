import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin-dashboard";

export const metadata: Metadata = {
  title: "Администратор",
  description: "Обмен через Raydium, позиция в CLMM-пуле, сбор комиссий и ребаланс vault.",
};

export default function AdminPage() {
  return <AdminDashboard />;
}
