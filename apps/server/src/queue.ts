import { PgBoss } from "pg-boss";

const PROCESS_ASSET = "process-asset";
const IMPORT = "import";

type ProcessAssetJob = { assetId: string };

export async function startQueue(): Promise<PgBoss> {
  const boss = new PgBoss({ application_name: "nimbus" });
  boss.on("error", (error) => console.error("Antrian bermasalah:", error));
  await boss.start();
  // `exclusive`: one asset is never processed twice at the same time.
  // `heartbeatSeconds`: a job owned by a dead worker (for example restarted during development) is retried
  // within a minute, instead of waiting 2 hours and holding the photo in "processing".
  const assetQueue = {
    policy: "exclusive",
    retryLimit: 2,
    retryDelay: 10,
    // A long HDR video can take hours. Dead jobs are already handled by the heartbeat, so this limit only cuts off ones that are still alive.
    expireInSeconds: 24 * 60 * 60,
    heartbeatSeconds: 60,
  } as const;
  await boss.createQueue(PROCESS_ASSET, assetQueue);
  // `createQueue` doesn't change a queue that already exists.
  await boss.updateQueue(PROCESS_ASSET, { retryLimit: assetQueue.retryLimit, retryDelay: assetQueue.retryDelay, expireInSeconds: assetQueue.expireInSeconds, heartbeatSeconds: assetQueue.heartbeatSeconds });
  await boss.createQueue(IMPORT, { retryLimit: 0, expireInSeconds: 23 * 60 * 60 });
  return boss;
}

export async function enqueueAsset(boss: PgBoss, assetId: string): Promise<void> {
  await boss.send(PROCESS_ASSET, { assetId } satisfies ProcessAssetJob, { singletonKey: assetId });
}

/** Drops all queue jobs, including ones stuck as "active" that hold the asset. */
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
