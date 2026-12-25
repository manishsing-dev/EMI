import "dotenv/config";

export const env = {
  port: Number(process.env.PORT ?? 4000),
  mongodbUri: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/safety_guard",
  jwtSecret: process.env.JWT_SECRET ?? "",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
};

if (!env.jwtSecret && process.env.NODE_ENV === "production") {
  throw new Error("JWT_SECRET is required in production.");
}
