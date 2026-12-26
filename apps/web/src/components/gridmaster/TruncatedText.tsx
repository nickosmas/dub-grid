"use client";

import type { CSSProperties } from "react";
import { TruncationHint } from "@/components/ui/truncation-hint";

interface TruncatedTextProps {
  text: string;
  style?: CSSProperties;
  className?: string;
}

/** One line that ends in an ellipsis when it doesn't fit, with the whole text on hover only then. */
export function TruncatedText({ text, style, className }: TruncatedTextProps) {
  return (
    <TruncationHint content={text}>
      <span
        className={className}
        style={{
          display: "block",
          minWidth: 0,
          overflowX: "clip",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          ...style,
        }}
      >
        {text}
      </span>
    </TruncationHint>
  );
}
