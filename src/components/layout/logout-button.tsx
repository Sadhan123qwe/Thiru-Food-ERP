"use client";
import { LogOut } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api } from "@/lib/http/client";

export function LogoutButton(props: ButtonProps) {
  return (
    <Button
      variant="ghost"
      {...props}
      onClick={async () => {
        await api("/api/auth/logout", "POST").catch(() => undefined);
        window.location.assign("/login"); // Full load, so nothing stays in memory.
      }}
    >
      <LogOut /> Log out
    </Button>
  );
}
