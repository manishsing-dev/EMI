import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";
import { apiRouter } from "./routes/index.js";
import { deviceRouter } from "./routes/device.js";
import { applicationsRouter } from "./routes/applications.js";
import { complianceRouter } from "./routes/compliance.js";
import { financeRouter } from "./routes/finance.js";
import { rateLimit } from "./middleware/security.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: env.corsOrigin }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/v1", rateLimit(120, 60_000));
app.use("/api/v1", apiRouter);
app.use("/api/v1", deviceRouter);
app.use("/api/v1", applicationsRouter);
app.use("/api/v1", complianceRouter);
app.use("/api/v1", financeRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : "Internal server error";
  console.error(message);
  res.status(500).json({ error: message });
});

async function start(): Promise<void> {
  await connectDatabase();
  app.listen(env.port, () => {
    console.log(`Safety Guard backend listening on http://localhost:${env.port}`);
  });
}

void start();
