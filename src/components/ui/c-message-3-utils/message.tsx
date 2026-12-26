/*
 * Author: F-AI
 * Check the LICENSE in the GitHub repo (https://github.com/f-ai-labs/Struct) for more information on permissions to use this code.
 */
/**
 * Message layout primitives (pattern: c-message-3 "Message With Header And
 * Delivery Status"), adapted to Struct's theme variables.
 *
 * The two metadata slots pick their side differently: MessageHeader stays
 * where the content starts whatever the row does, while MessageFooter follows
 * the row to the end. Both inherit the bubble's horizontal padding.
 */
import type { ReactNode } from "react";
import { cx } from "../../../utils/cx";

export function Message({
  align = "start",
  className,
  children,
}: {
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-align={align}
      className={cx(
        "group flex w-full",
        align === "end" ? "justify-end" : "justify-start",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function MessageContent({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "flex min-w-0 max-w-[85%] flex-col group-data-[align=end]:items-end",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function MessageHeader({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "mb-1 flex items-center self-start text-[12.5px] font-semibold text-[var(--text-primary)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function MessageFooter({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "mt-1 flex items-center text-[11px] text-[var(--text-muted)] group-data-[align=end]:self-end",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Decorative separator dot for header/footer metadata rows. */
export function MessageMetaDot() {
  return (
    <span
      aria-hidden="true"
      className="size-1 shrink-0 rounded-full bg-[var(--text-faint)] opacity-60"
    />
  );
}
