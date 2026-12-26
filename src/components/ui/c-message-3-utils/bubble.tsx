/*
 * Author: F-AI
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * Chat bubble primitives (pattern: c-message-3), themed with Struct vars:
 * `default` is your message (accent), `muted` is everyone else.
 */
import type { ReactNode } from "react";
import { cx } from "../../../utils/cx";

export function Bubble({
  variant = "default",
  className,
  children,
}: {
  variant?: "default" | "muted";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-left text-[14px] leading-relaxed",
        variant === "default"
          ? "bg-[var(--text-primary)] text-[var(--bg-base)]"
          : "bg-[color-mix(in_srgb,var(--text-primary)_15%,transparent)] text-[var(--text-primary)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function BubbleContent({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={className}>{children}</div>;
}
