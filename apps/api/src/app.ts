import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { toNodeHandler } from "better-auth/node";
import { env } from "./config/env";
import { auth } from "./services/auth";
import { csrf, loadUser } from "./middleware/auth";
import { errorHandler } from "./middleware/error";
import { router } from "./routes";

export const app = express();
app.set("trust proxy", env.TRUST_PROXY);
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(pinoHttp({
  level: env.NODE_ENV === "test" ? "silent" : "info",
  redact: ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'],
  serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
}));
app.all("/api/auth/{*path}", toNodeHandler(auth)); // must run before the JSON body parser
app.use(express.json({ limit: "32kb" }));
app.use("/api", csrf, loadUser, router);
app.use((_req, res) => { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Endpoint not found" } }); });
app.use(errorHandler);
