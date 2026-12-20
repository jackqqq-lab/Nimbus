import { existsSync } from "node:fs";
import { join } from "node:path";
import { config } from "../config.js";

const BUFFALO = "https://huggingface.co/immich-app/buffalo_s/resolve/0ff1751885575e62e084dff70549ce24a11fa5dc";

export const MODELS = {
  faceDetection: {
    file: "buffalo_s/detection.onnx",
    url: `${BUFFALO}/detection/model.onnx`,
    sha256: "5e4447f50245bbd7966bd6c0fa52938c61474a04ec7def48753668a9d8b4ea3a",
  },
  faceRecognition: {
    file: "buffalo_s/recognition.onnx",
    url: `${BUFFALO}/recognition/model.onnx`,
    sha256: "9cc6e4a75f0e2bf0b1aed94578f144d15175f357bdc05e815e5c4a02b319eb4f",
  },
};

export const modelPath = (name: keyof typeof MODELS) => join(config.modelsDir, MODELS[name].file);

export const modelsInstalled = () =>
  (Object.keys(MODELS) as (keyof typeof MODELS)[]).every((name) => existsSync(modelPath(name)));

/** Dimuat saat pertama dipakai, supaya Nimbus tetap menyala kalau paket AI-nya bermasalah. */
export async function openModel(name: keyof typeof MODELS) {
  const { InferenceSession, Tensor } = await import("onnxruntime-node");
  const session = await InferenceSession.create(modelPath(name), { intraOpNumThreads: 4, logSeverityLevel: 3 });
  return {
    async run(data: Float32Array | BigInt64Array, shape: number[]) {
      const input =
        data instanceof Float32Array ? new Tensor("float32", data, shape) : new Tensor("int64", data, shape);
      return session.run({ [session.inputNames[0]!]: input });
    },
    close: () => session.release(),
  };
}

export type Model = Awaited<ReturnType<typeof openModel>>;
