import type { AnalysisResult } from "@workbench/shared";
import { useState } from "react";
import { formatAsJson, formatAsMarkdown } from "../lib/formatters.js";

interface CopyButtonsProps {
  prompt: string | null;
  result: AnalysisResult;
}

export function CopyButtons({ prompt, result }: CopyButtonsProps) {
  const [copied, setCopied] = useState<"markdown" | "json" | null>(null);
  const [copyError, setCopyError] = useState(false);

  async function copy(format: "markdown" | "json") {
    const text =
      format === "markdown"
        ? formatAsMarkdown(prompt, result)
        : formatAsJson(result);
    setCopyError(false);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        copyWithTextarea(text);
      }
      setCopied(format);
      window.setTimeout(
        () => setCopied((current) => (current === format ? null : current)),
        1800,
      );
    } catch {
      setCopyError(true);
      setCopied(null);
    }
  }

  return (
    <div className="copy-controls">
      <span className="copy-label">EXPORT</span>
      <button
        type="button"
        className="copy-button"
        onClick={() => void copy("markdown")}
      >
        {copied === "markdown" ? "Copied" : "Copy as Markdown"}
      </button>
      <button
        type="button"
        className="copy-button"
        onClick={() => void copy("json")}
      >
        {copied === "json" ? "Copied" : "Copy as JSON"}
      </button>
      {copyError && (
        <span className="copy-error" role="status">
          Could not copy. Please select and copy the result.
        </span>
      )}
    </div>
  );
}

function copyWithTextarea(value: string) {
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("Clipboard copy failed.");
}
