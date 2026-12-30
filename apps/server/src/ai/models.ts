import { existsSync } from "node:fs";
import { join } from "node:path";
import { config } from "../config.js";

// OpenCV Zoo, pinned to one commit. The files are in Git LFS, so they are served from media.githubusercontent.com.
const ZOO = "https://media.githubusercontent.com/media/opencv/opencv_zoo/eb9f4f2d4b79b58e5513b5d25d5f0243a8357bf4/models";

/** Written on every face and photo it analyzed, so vectors of different models are never mixed. */
export const FACE_MODEL = "yunet-sface";

export const MODELS = {
  // YuNet, MIT license. Input 640x640.
  faceDetection: {
    file: "opencv/yunet.onnx",
    url: `${ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx`,
    sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
  },
  // SFace, Apache 2.0 license. Aligned 112x112 face in, 128 numbers out.
  faceRecognition: {
    file: "opencv/sface.onnx",
    url: `${ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx`,
    sha256: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
  },
};

export const modelPath = (name: keyof typeof MODELS) => join(config.modelsDir, MODELS[name].file);

export const modelsInstalled = () =>
  (Object.keys(MODELS) as (keyof typeof MODELS)[]).every((name) => existsSync(modelPath(name)));

/** Loaded on first use, so Nimbus keeps running if the AI package has a problem. */
export async function openModel(name: keyof typeof MODELS) {
  const { InferenceSession, Tensor } = await import("onnxruntime-node");
  const session = await InferenceSession.create(modelPath(name), { intraOpNumThreads: 4, logSeverityLevel: 3 });
  return {
    async run(data: Float32Array, shape: number[]) {
      return session.run({ [session.inputNames[0]!]: new Tensor("float32", data, shape) });
    },
    close: () => session.release(),
  };
}

export type Model = Awaited<ReturnType<typeof openModel>>;
