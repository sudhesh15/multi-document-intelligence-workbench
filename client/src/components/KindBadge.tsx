import type { FindingKind } from "@workbench/shared";

interface KindBadgeProps {
  kind: FindingKind;
}

export function KindBadge({ kind }: KindBadgeProps) {
  const extracted = kind === "extracted_fact";
  return (
    <span
      className={`kind-badge ${extracted ? "kind-fact" : "kind-interpretation"}`}
      title={
        extracted
          ? "Directly supported by extracted document fields."
          : "An AI assessment or interpretation of the extracted fields."
      }
    >
      <span aria-hidden="true">{extracted ? "●" : "◆"}</span>
      {extracted ? "Extracted fact" : "AI interpretation"}
    </span>
  );
}
