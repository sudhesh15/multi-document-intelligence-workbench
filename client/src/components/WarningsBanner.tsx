interface WarningsBannerProps {
  warnings: string[];
}

export function WarningsBanner({ warnings }: WarningsBannerProps) {
  if (warnings.length === 0) return null;
  return (
    <aside className="warnings-banner" aria-label="Analysis warnings">
      <span className="warning-symbol" aria-hidden="true">
        !
      </span>
      <div>
        <strong>Review these notes</strong>
        <ul>
          {warnings.map((warning, index) => (
            <li key={`${index}-${warning}`}>{warning}</li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
