"use client";
import { useRouter } from "next/navigation";
import { Field, Textarea } from "@/components/ui/field";
import type { ButtonProps } from "@/components/ui/button";
import { api } from "@/lib/http/client";
import { FormDialog } from "./form";

/** Confirmation for one API action. All props are plain data, so server pages can use it. */
export function ConfirmAction({
  label, title, description, path, method = "POST", body, reason, reasonField = "reason", success, confirmLabel, danger, redirect, variant = "secondary", size = "md",
}: {
  label: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  path: string;
  method?: "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
  /** Asks for a mandatory reason. The text is the label of the field. */
  reason?: string;
  /** Name of the API field that receives the reason. */
  reasonField?: string;
  success: string;
  confirmLabel: string;
  danger?: boolean;
  redirect?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const router = useRouter();
  return (
    <FormDialog
      trigger={label}
      triggerProps={{ variant, size }}
      title={title}
      description={description}
      submitLabel={confirmLabel}
      success={success}
      danger={danger}
      onSubmit={async (values) => {
        await api(path, method, { ...body, ...(reason ? { [reasonField]: values[reasonField] } : {}) });
        if (redirect) router.push(redirect);
      }}
    >
      {reason ? <Field name={reasonField} label={reason} required><Textarea maxLength={500} /></Field> : null}
    </FormDialog>
  );
}
