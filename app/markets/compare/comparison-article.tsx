"use client";

import type { ReactNode } from "react";
import { localizeAfterHydration } from "@/app/ui/language-provider";

export default function ComparisonArticle({ headingId, className, children }: {
  headingId: string;
  className: string;
  children: ReactNode;
}) {
  return <article aria-labelledby={headingId} className={className} {...localizeAfterHydration}>{children}</article>;
}
