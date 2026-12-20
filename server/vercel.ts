import type { IncomingMessage, ServerResponse } from "http";
import { createApp } from "./app";

// Entry point for Vercel's serverless functions. The app is created once per warm instance.
const ready = createApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { app } = await ready;
  app(req as any, res as any);
}
