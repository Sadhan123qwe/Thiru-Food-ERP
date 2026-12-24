import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

export const buttonStyles = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition active:scale-97 disabled:cursor-not-allowed disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand text-white hover:bg-brand-strong",
        secondary: "border-[1.5px] border-brand/70 bg-surface/70 text-brand-strong hover:bg-brand-tint",
        ghost: "text-ink hover:bg-brand/10",
        danger: "bg-bad text-white hover:bg-bad/90",
        "danger-outline": "border border-bad/40 bg-surface text-bad hover:bg-bad-tint",
      },
      size: { sm: "h-9 px-4 text-sm", md: "h-11 px-5 text-sm", lg: "h-14 px-6 text-lg", icon: "size-10" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonStyles> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type = "button", ...props }: ButtonProps) {
  if (asChild) return <Slot.Root className={cn(buttonStyles({ variant, size }), className)} {...props} />;
  return <button type={type} className={cn(buttonStyles({ variant, size }), className)} {...props} />;
}
