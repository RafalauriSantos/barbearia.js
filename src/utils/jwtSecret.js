const DEV_SECRET = "development-only-secret-change-before-production";

// Em produção sem JWT_SECRET lança (500 genérico): nunca assina nem aceita com o segredo de dev.
export function getJwtSecret(c) {
  const secret = c.env?.JWT_SECRET || (typeof process !== "undefined" && process.env?.JWT_SECRET);
  if (secret) return secret;
  const nodeEnv = c.env?.NODE_ENV ?? (typeof process !== "undefined" ? process.env?.NODE_ENV : undefined);
  if (nodeEnv === "production") throw new Error("Server misconfigured");
  return DEV_SECRET;
}
