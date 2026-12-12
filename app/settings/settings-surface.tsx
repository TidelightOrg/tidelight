"use client";

import type { ReactNode } from "react";
import { localizeAfterHydration } from "@/app/ui/language-provider";

export default function SettingsSurface({ children }: { children: ReactNode }) {
  return <div className="content-wrap inner-page settings-page" {...localizeAfterHydration}>{children}</div>;
}
