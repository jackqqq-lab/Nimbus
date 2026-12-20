import type { ReactNode } from "react";
import { Shell } from "@/components/nimbus/shell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
