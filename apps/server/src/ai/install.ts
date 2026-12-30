import { config } from "../config.js";
import { fetchModel } from "./fetch-model.js";
import { MODELS, modelsInstalled } from "./models.js";

const state = { running: false, failed: false };

export const installState = () => ({ installing: state.running, installFailed: state.failed });

/** Downloads the face models in the background, so nobody has to run a command. Does nothing if they are already there. */
export function installModels(list: Parameters<typeof fetchModel>[0][] = Object.values(MODELS), folder = config.modelsDir, present = modelsInstalled): void {
  if (state.running || present()) return;
  state.running = true;
  state.failed = false;
  void (async () => {
    try {
      for (const model of list) await fetchModel(model, folder);
    } catch (error) {
      state.failed = true;
      console.error("Downloading the face models failed:", error);
    } finally {
      state.running = false;
    }
  })();
}
