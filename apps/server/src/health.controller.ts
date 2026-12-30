import { Controller, Get } from "@nestjs/common";
import { workerAlive } from "./worker/heartbeat.js";

@Controller("health")
export class HealthController {
  /** The API answered, so only the worker (photo processing, imports, backups) can be down. */
  @Get()
  async health(): Promise<{ worker: boolean }> {
    return { worker: await workerAlive() };
  }
}
