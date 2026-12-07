import type { LlmAnalysisOutput, LlmExtractionOutput } from "@workbench/shared";

export interface LlmDocumentField {
  fieldId: string;
  key: string;
  label: string;
  value: string;
  category: string;
}

export interface LlmDocumentInput {
  documentId: string;
  documentName: string;
  documentType: string;
  fields: LlmDocumentField[];
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  extractFields(input: {
    documentId: string;
    documentName: string;
    chunk: { labels: string[]; text: string };
  }): Promise<LlmExtractionOutput>;
  analyze(input: {
    prompt: string;
    documents: LlmDocumentInput[];
  }): Promise<LlmAnalysisOutput>;
}
