import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "w-full min-w-0 rounded-lg border border-input bg-background text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 aria-invalid:border-destructive";

export const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(({ className, type, ...props }, ref) => (
  <input ref={ref} type={type} className={cn(base, "flex h-9 px-3 py-1", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "flex min-h-20 px-3 py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";

/** Native select styled like shadcn inputs: accessible and mobile-friendly. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(base, "flex h-9 px-3 py-1", className)} {...props}>
    {children}
  </select>
));
NativeSelect.displayName = "NativeSelect";
