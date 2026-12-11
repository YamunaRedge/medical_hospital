export interface ApiResponse<T> {
  data: T;
  requestId: string;
}

export function apiResponse<T>(data: T, requestId: string): ApiResponse<T> {
  return { data, requestId };
}
