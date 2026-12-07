import type { FieldCategory } from "@workbench/shared";

const canonicalLabels: Record<string, string> = {
  "company name": "company_name",
  applicant: "company_name",
  "applicant name": "company_name",
  "account holder": "company_name",
  "account holder name": "company_name",
  "registered address": "registered_address",
  address: "registered_address",
  "licence number": "licence_number",
  "license number": "licence_number",
  "licence issue date": "licence_issue_date",
  "license issue date": "licence_issue_date",
  "licence expiry date": "licence_expiry_date",
  "license expiry date": "licence_expiry_date",
  "incorporation date": "incorporation_date",
  "director name": "director_name",
  director: "director_name",
  "gst number": "gst_number",
  gstin: "gst_number",
  "pan number": "pan_number",
  pan: "pan_number",
  "annual revenue": "annual_revenue",
  revenue: "annual_revenue",
  "financial year": "financial_year",
  "total credits": "total_credits",
  "total credit sum": "total_credits",
  "credit sum": "total_credits",
  "total debits": "total_debits",
  "total debit sum": "total_debits",
  "debit sum": "total_debits",
  "closing balance": "closing_balance",
  "account number masked": "account_number_masked",
  "account number": "account_number_masked",
  "net profit": "net_profit",
  "total assets": "total_assets",
};

export function keyFromLabel(label: string): string {
  const normalized = label
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  if (canonicalLabels[normalized]) return canonicalLabels[normalized];

  if (/^total_credit_(min|max)$/.test(normalized.replace(/ /g, "_"))) {
    return normalized.replace(/ /g, "_");
  }
  if (/^total_debit_(min|max)$/.test(normalized.replace(/ /g, "_"))) {
    return normalized.replace(/ /g, "_");
  }

  return normalized.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export function categoryForKey(key: string): FieldCategory {
  if (
    [
      "company_name",
      "director_name",
      "gst_number",
      "pan_number",
      "account_number_masked",
      "account_holder_name",
    ].includes(key)
  ) {
    return "identity";
  }
  if (key.includes("address")) return "address";
  if (key.includes("date") || key === "financial_year") return "date";
  if (
    ["licence_number", "licence_issue_date", "licence_expiry_date"].includes(
      key,
    )
  ) {
    return "licence";
  }
  if (
    [
      "annual_revenue",
      "total_credits",
      "total_debits",
      "closing_balance",
      "net_profit",
      "total_assets",
    ].includes(key) ||
    key.includes("_sum") ||
    key.includes("_min") ||
    key.includes("_max")
  ) {
    return "financial";
  }
  return "other";
}

export function documentTypeFromName(documentName: string): string {
  const name = documentName.toLowerCase();
  if (name.includes("application")) return "application form";
  if (name.includes("bank")) return "bank statement";
  if (name.includes("licen") || name.includes("license"))
    return "licence certificate";
  if (name.includes("financial")) return "financial summary";
  return "document";
}
