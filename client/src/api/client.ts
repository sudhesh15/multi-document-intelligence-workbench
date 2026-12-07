import {
  AnalyzeRequest,
  ApiError,
  RunDto,
  UploadItemResult,
  type AnalyzeRequest as AnalyzeRequestType,
  type RunDto as RunDtoType,
  type UploadItemResult as UploadItemResultType,
} from "@workbench/shared";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";
const uploadItemsSchema = UploadItemResult.array();
const uploadResponseSchema = {
  safeParse(value: unknown):
    | { success: true; data: UploadItemResultType[] }
    | { success: false } {
    if (typeof value !== "object" || value === null || !("results" in value)) {
      return { success: false };
    }
    const result = uploadItemsSchema.safeParse(value.results);
    return result.success ? { success: true, data: result.data } : { success: false };
  },
};

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function createRun(): Promise<RunDtoType> {
  return request("/runs", { method: "POST" }, RunDto);
}

export async function getRun(runId: string): Promise<RunDtoType> {
  return request(`/runs/${encodeURIComponent(runId)}`, {}, RunDto);
}

export async function uploadDocuments(
  runId: string,
  files: File[],
): Promise<UploadItemResultType[]> {
  const body = new FormData();
  for (const file of files) body.append("files", file);
  const result = await request(
    `/runs/${encodeURIComponent(runId)}/documents`,
    { method: "POST", body },
    uploadResponseSchema,
  );
  return result;
}

export async function deleteDocument(
  runId: string,
  documentId: string,
): Promise<void> {
  await request(
    `/runs/${encodeURIComponent(runId)}/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" },
  );
}

export async function analyze(
  runId: string,
  input: AnalyzeRequestType,
): Promise<RunDtoType> {
  const body = AnalyzeRequest.parse(input);
  return request(
    `/runs/${encodeURIComponent(runId)}/analyze`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    RunDto,
  );
}

async function request<T>(
  path: string,
  init: RequestInit,
  schema?: {
    safeParse(value: unknown):
      | { success: true; data: T }
      | { success: false };
  },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new ApiClientError(
      "The server could not be reached. Check that it is running and try again.",
      "LLM_UNAVAILABLE",
      0,
    );
  }

  if (!response.ok) {
    let message = `The request failed (${response.status}).`;
    let code = "INTERNAL_ERROR";
    try {
      const error = ApiError.parse(await response.json());
      message = error.error.message;
      code = error.error.code;
    } catch {
      // Keep the generic response when the server error body is malformed.
    }
    throw new ApiClientError(message, code, response.status);
  }

  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json();
  if (!schema) return undefined as T;
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new ApiClientError(
      "The server returned a response in an unexpected format.",
      "INTERNAL_ERROR",
      response.status,
    );
  }
  return result.data;
}
