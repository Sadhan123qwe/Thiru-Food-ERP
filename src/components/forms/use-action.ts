"use client";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/http/client";

interface Options<T> {
  success?: string;
  redirect?: string | ((result: T) => string);
  onSuccess?: (result: T) => void;
}

/** Runs one API call at a time and turns the outcome into messages, field errors and a refresh. */
export function useAction() {
  const router = useRouter();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<ApiError | null>(null);

  const run = useCallback(
    async <T,>(request: () => Promise<T>, options: Options<T> = {}): Promise<boolean> => {
      if (busy.current) return false; // A double tap must not send twice.
      busy.current = true;
      setPending(true);
      setErrors({});
      setError(null);
      try {
        const result = await request();
        if (options.success) toast.success(options.success);
        options.onSuccess?.(result);
        startTransition(() => {
          if (options.redirect) router.push(typeof options.redirect === "function" ? options.redirect(result) : options.redirect);
          router.refresh();
        });
        return true;
      } catch (caught) {
        const failure = caught instanceof ApiError ? caught : new ApiError("Something went wrong. Please try again.", "UNKNOWN", 0);
        if (!(caught instanceof ApiError)) console.error(caught);
        setErrors(failure.fields);
        setError(failure);
        return false;
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [router],
  );
  const reset = useCallback(() => {
    setErrors({});
    setError(null);
  }, []);
  return { run, reset, pending: pending || refreshing, errors, error };
}
