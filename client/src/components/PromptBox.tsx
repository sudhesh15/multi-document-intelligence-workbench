import { AnalyzeRequest } from "@workbench/shared";
import { useState } from "react";

const examples = [
  "Compare the information across all uploaded documents.",
  "Identify inconsistencies between the application form and supporting documents.",
  "Extract key dates, obligations, financial values, and missing information.",
  "Compare the financial position of the companies represented in the documents.",
  "Highlight discrepancies in names, addresses, licence details, or revenue figures.",
];

interface PromptBoxProps {
  parsedDocumentCount: number;
  busy?: boolean;
  disabled?: boolean;
  onAnalyze(prompt: string): Promise<void>;
}

export function PromptBox({
  parsedDocumentCount,
  busy = false,
  disabled = false,
  onAnalyze,
}: PromptBoxProps) {
  const [prompt, setPrompt] = useState("");
  const valid = AnalyzeRequest.safeParse({ prompt }).success;
  const canAnalyze = parsedDocumentCount > 0 && valid && !busy && !disabled;

  return (
    <section className="panel prompt-panel" aria-labelledby="prompt-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">02 / INSTRUCTION</p>
          <h2 id="prompt-heading">What should we look for?</h2>
        </div>
        <span className="step-mark" aria-hidden="true">
          02
        </span>
      </div>
      <label className="visually-hidden" htmlFor="analysis-prompt">
        Analysis instruction
      </label>
      <textarea
        id="analysis-prompt"
        className="prompt-input"
        value={prompt}
        onChange={(event) =>
          setPrompt(event.currentTarget.value.slice(0, 2000))
        }
        placeholder="For example: Compare the company names, registered addresses, and licence details across these documents."
        minLength={5}
        maxLength={2000}
        disabled={disabled || busy}
      />
      <div className="prompt-footer">
        <span
          className={
            prompt.length > 0 && prompt.trim().length < 5
              ? "counter counter-invalid"
              : "counter"
          }
        >
          {prompt.length.toLocaleString()} / 2,000
        </span>
        <div className="example-chips" aria-label="Example instructions">
          {examples.map((example) => (
            <button
              className="example-chip"
              key={example}
              type="button"
              disabled={disabled || busy}
              onClick={() => setPrompt(example)}
            >
              {example}
            </button>
          ))}
        </div>
      </div>
      <div className="analyze-row">
        <span className="analyze-hint">
          {parsedDocumentCount === 0
            ? "Add at least one successfully parsed document to continue."
            : parsedDocumentCount === 1
              ? "One document ready · comparisons work best with two or more."
              : `${parsedDocumentCount} parsed documents ready for analysis.`}
        </span>
        <button
          type="button"
          className="primary-button analyze-button"
          disabled={!canAnalyze}
          onClick={() => void onAnalyze(prompt.trim())}
        >
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" /> Extracting and
              comparing…
            </>
          ) : (
            <>
              Analyse documents <span aria-hidden="true">↗</span>
            </>
          )}
        </button>
      </div>
      {busy && (
        <p className="loading-caption" role="status">
          Extracting from each document, then comparing…
        </p>
      )}
    </section>
  );
}
