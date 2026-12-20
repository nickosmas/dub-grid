"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";

interface TruncatedTextProps {
  text: string;
  style?: CSSProperties;
  className?: string;
}

/**
 * One line that ends in an ellipsis when it doesn't fit, and shows the whole
 * text on hover only then: a hint repeating text already in full is noise.
 */
export function TruncatedText({ text, style, className }: TruncatedTextProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [truncated, setTruncated] = useState(false);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setTruncated(node.scrollWidth > node.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);

  return (
    <Hint content={hint(text)} disabled={!truncated}>
      <span
        ref={ref}
        className={className}
        style={{
          display: "block",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          ...style,
        }}
      >
        {text}
      </span>
    </Hint>
  );
}
