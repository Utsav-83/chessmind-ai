import { setupWorker } from "msw/browser";
import { mockHandler } from "./handlers";
export const worker = setupWorker(mockHandler);
