import { config } from "../config.js";
import { fetchModel } from "./fetch-model.js";
import { MODELS } from "./models.js";

// The version is pinned and the contents are checked, so a file that changes at the source isn't picked up.
for (const model of Object.values(MODELS)) {
  console.log((await fetchModel(model, config.modelsDir)) ? `Downloaded ${model.file}.` : `${model.file} already exists.`);
}
console.log("Models ready. Restart Nimbus if it is running.");
