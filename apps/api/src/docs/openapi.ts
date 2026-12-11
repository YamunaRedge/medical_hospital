export const foundationOpenApi = {
  openapi: "3.1.0",
  info: {
    title: "Narayana platform API - Express foundation",
    version: "0.0.0-foundation",
  },
  servers: [{ url: "/" }],
  paths: {
    "/healthz": {
      get: {
        tags: ["health"],
        responses: { "200": { description: "Process is alive" } },
      },
    },
    "/readyz": {
      get: {
        tags: ["health"],
        responses: { "200": { description: "Database ready" }, "503": { description: "Database not ready" } },
      },
    },
    "/v1/health": {
      get: {
        tags: ["health"],
        responses: { "200": { description: "Foundation health" } },
      },
    },
    "/v1/public/settings": {
      get: {
        tags: ["public"],
        responses: { "200": { description: "Public, non-secret settings" } },
      },
    },
    "/v1/public/service-categories": {
      get: {
        tags: ["public"],
        responses: { "200": { description: "Service categories" } },
      },
    },
    "/v1/public/services": {
      get: {
        tags: ["public"],
        responses: { "200": { description: "Published services" } },
      },
    },
  },
};
