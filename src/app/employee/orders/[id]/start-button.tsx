"use client";
import { Play } from "lucide-react";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { api } from "@/lib/http/client";

export function StartButton({ orderId }: { orderId: string }) {
  const { run, pending, error } = useAction();
  return (
    <div className="space-y-3">
      <SubmitButton type="button" size="lg" className="w-full" pending={pending} onClick={() => void run(() => api(`/api/production-orders/${orderId}/start`, "POST"), { success: "Production started" })}>{pending ? null : <Play />} Start production</SubmitButton>
      <FormError error={error} />
    </div>
  );
}
