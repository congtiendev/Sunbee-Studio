import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { paths } from "@/lib/paths";
import type { ReactNode } from "react";
import { Navigate } from "react-router";

/** A page that needs CapCut: where the server has none, its URL leads to the overview. */
export function CapcutOnly({ children }: { children: ReactNode }) {
  const supported = useCapcutSupport();
  if (supported === null) return null;
  return supported ? children : <Navigate to={paths.overview} replace />;
}
