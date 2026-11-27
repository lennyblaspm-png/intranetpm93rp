export function getPublicOrigin(request: Request): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();

  if (host) {
    const isLocal =
      host.startsWith("127.0.0.1") ||
      host.startsWith("localhost") ||
      host.startsWith("[::1]");
    const proto =
      forwardedProto || (isLocal ? "http" : "https");
    return `${proto}://${host}`;
  }

  return new URL(request.url).origin;
}

export function isHttpsRequest(request: Request): boolean {
  return getPublicOrigin(request).startsWith("https://");
}
