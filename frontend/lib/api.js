export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status; // 0 = the server could not be reached
  }
}

export async function api(path, { method = "GET", body, token, keepalive, timeout = 12000 } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      keepalive,
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your internet connection.", 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : "Check what you entered and try again.";
    throw new ApiError(response.status >= 500 && !data ? "The server had a problem. Try again in a moment." : detail, response.status);
  }
  return data;
}
