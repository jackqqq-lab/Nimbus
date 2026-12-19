import { PgBoss } from "pg-boss";

const PROCESS_ASSET = "process-asset";

type ProcessAssetJob = { assetId: string };

export async function startQueue(): Promise<PgBoss> {
  const boss = new PgBoss({ application_name: "nimbus" });
  boss.on("error", (error) => console.error("Antrian bermasalah:", error));
  await boss.start();
  // `exclusive`: satu aset tidak pernah diproses dua kali bersamaan.
  await boss.createQueue(PROCESS_ASSET, {
    policy: "exclusive",
    retryLimit: 2,
    retryDelay: 10,
    expireInSeconds: 2 * 60 * 60,
  });
  return boss;
}

export async function enqueueAsset(boss: PgBoss, assetId: string): Promise<void> {
  await boss.send(PROCESS_ASSET, { assetId } satisfies ProcessAssetJob, { singletonKey: assetId });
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
