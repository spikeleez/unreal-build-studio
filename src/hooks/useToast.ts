import { useCallback, useEffect, useState } from "react";

const TOAST_DURATION_MS = 3800;

export interface ToastState {
  toast: string | null;
  showToast: (message: string) => void;
}

export function useToast(): ToastState {
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return { toast, showToast };
}
