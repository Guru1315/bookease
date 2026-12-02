import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*=size-])]:size-4 shrink-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
  {
    variants: {
      variant: {
        default: "bg-violet-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/.18),0_4px_18px_-6px_rgb(139_92_246/.7)] hover:bg-violet-500",
        destructive: "bg-[#e11d48] text-white shadow-[0_6px_20px_-8px_rgb(225_29_72/.8)] hover:bg-[#f43f5e]",
        outline: "border border-white/10 bg-white/[0.03] text-foreground backdrop-blur hover:border-violet-400/40 hover:bg-white/[0.07]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-white/10",
        ghost: "text-foreground/80 hover:bg-white/[0.06] hover:text-foreground",
        link: "text-violet-300 underline-offset-4 hover:underline",
        glow: "relative bg-[linear-gradient(110deg,#7c3aed,#c026d3_55%,#0891b2)] bg-[length:200%_100%] bg-left text-white shadow-[inset_0_1px_0_rgb(255_255_255/.25),0_8px_30px_-8px_rgb(168_85_247/.8)] transition-[background-position,transform,box-shadow] duration-500 hover:-translate-y-px hover:bg-right hover:shadow-[inset_0_1px_0_rgb(255_255_255/.25),0_14px_40px_-10px_rgb(217_70_239/.9)] active:translate-y-0",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 gap-1.5 px-3.5 text-xs",
        lg: "h-12 px-7 text-base",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />;
  },
);
Button.displayName = "Button";
