import { useCallback, useEffect, useRef } from "react";

export interface WindowHeightReporterOptions {
  padding: number;
  minHeight: number;
}

export function useWindowHeightReporter(
  report: (height: number) => void,
  { padding, minHeight }: WindowHeightReporterOptions
): (element: HTMLElement | null) => void {
  const observerRef = useRef<ResizeObserver | null>(null);
  const reportRef = useRef(report);
  reportRef.current = report;

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return useCallback(
    (element: HTMLElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (!element) return;

      const measure = () => {
        const height = Math.ceil(element.getBoundingClientRect().height + padding);
        if (height > minHeight) {
          reportRef.current(height);
        }
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      observerRef.current = observer;
    },
    [padding, minHeight]
  );
}
