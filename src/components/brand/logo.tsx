import Image from "next/image";
import { cn } from "@/lib/cn";
import logo from "./logo.svg";

/** The company logo. To change it, replace logo.svg next to this file (and icon.svg and apple-icon.png in src/app). */
export const Logo = ({ name, className }: { name: string; className?: string }) => (
  <Image src={logo} alt={name} unoptimized loading="eager" className={cn("h-auto w-40", className)} />
);
