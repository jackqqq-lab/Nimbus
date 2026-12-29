import { PgBoss } from "pg-boss";

const PROCESS_ASSET = "process-asset";
const IMPORT = "import";

type ProcessAssetJob = { assetId: string };

export async function startQueue(): Promise<PgBoss> {
  const boss = new PgBoss({ application_name: "nimbus" });
  boss.on("error", (error) => console.error("Antrian bermasalah:", error));
  await boss.start();
  // `exclusive`: satu aset tidak pernah diproses dua kali bersamaan.
  // `heartbeatSeconds`: pekerjaan milik worker yang mati (misalnya direstart saat pengembangan) dicoba ulang
  // dalam semenit, bukan menunggu 2 jam dan menahan fotonya di "diproses".
  const assetQueue = {
    policy: "exclusive",
    retryLimit: 2,
    retryDelay: 10,
    // Video HDR panjang bisa memakan berjam-jam. Pekerjaan yang mati sudah ditangani heartbeat, jadi batas ini hanya memotong yang masih hidup.
    expireInSeconds: 24 * 60 * 60,
    heartbeatSeconds: 60,
  } as const;
  await boss.createQueue(PROCESS_ASSET, assetQueue);
  // `createQueue` tidak mengubah antrian yang sudah ada.
  await boss.updateQueue(PROCESS_ASSET, { retryLimit: assetQueue.retryLimit, retryDelay: assetQueue.retryDelay, expireInSeconds: assetQueue.expireInSeconds, heartbeatSeconds: assetQueue.heartbeatSeconds });
  await boss.createQueue(IMPORT, { retryLimit: 0, expireInSeconds: 23 * 60 * 60 });
  return boss;
}

export async function enqueueAsset(boss: PgBoss, assetId: string): Promise<void> {
  await boss.send(PROCESS_ASSET, { assetId } satisfies ProcessAssetJob, { singletonKey: assetId });
}

/** Membuang semua pekerjaan antrian, termasuk yang tersangkut sebagai "aktif" dan menahan aset itu. */
export async function clearAssetQueue(boss: PgBoss): Promise<void> {
  await boss.deleteAllJobs(PROCESS_ASSET);
}

export async function workAssets(boss: PgBoss, handle: (assetId: string) => Promise<void>): Promise<void> {
  await boss.work<ProcessAssetJob>(
    PROCESS_ASSET,
    { batchSize: 1, localConcurrency: 2, pollingIntervalSeconds: 1 },
    async ([job]) => {
      if (job) await handle(job.data.assetId);
    },
  );
}

export async function enqueueImport(boss: PgBoss, runId: string): Promise<void> {
  await boss.send(IMPORT, { runId });
}

export async function workImports(boss: PgBoss, handle: (runId: string) => Promise<void>): Promise<void> {
  await boss.work<{ runId: string }>(IMPORT, { batchSize: 1, pollingIntervalSeconds: 2 }, async ([job]) => {
    if (job) await handle(job.data.runId);
  });
}
