import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BodyWeightCharts } from "@/components/body-weight/body-weight-charts";
import { BodyWeightRecorder } from "@/components/body-weight/body-weight-recorder";
import { BodyWeightStatusView } from "@/components/body-weight/body-weight-status";
import { TargetWeightForm } from "@/components/body-weight/target-weight-form";
import { RangeTabs } from "@/components/progress/range-tabs";
import { jstToday } from "@/lib/date";
import { parseProgressRange } from "@/lib/progress-range";
import { requireUser } from "@/server/auth/session";
import { getBodyWeightSeries } from "@/server/body-weights/body-weight-service";

export const metadata: Metadata = { title: "体重" };

type Props = PageProps<"/progress/body">;

/**
 * 体重（S-22、F-40〜F-42）：最新の体重と目標との差、記録の入力、推移のグラフ（期間は ?range=）、
 * 記録の一覧（修正・削除）、目標体重。体重・体脂肪率は本人にしか見せない。
 */
export default function BodyWeightPage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <Link href="/progress" className="text-sm text-blue-600 underline">
        ← 進捗
      </Link>
      <h1 className="text-xl font-bold">体重</h1>
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ searchParams }: Pick<Props, "searchParams">) {
  const user = await requireUser();
  const range = parseProgressRange((await searchParams).range);
  const series = await getBodyWeightSeries(user.id, range);

  return (
    <>
      <BodyWeightStatusView status={series} />
      <BodyWeightRecorder today={jstToday()} records={series.records}>
        <section
          aria-labelledby="body-graph-heading"
          className="flex w-full flex-col gap-3"
        >
          <h2 id="body-graph-heading" className="font-bold">
            推移
          </h2>
          <RangeTabs basePath="/progress/body" current={range} />
          <BodyWeightCharts
            points={series.points}
            targetWeightKg={series.targetWeightKg}
          />
        </section>
      </BodyWeightRecorder>
      <section aria-labelledby="target-heading" className="w-full">
        <h2 id="target-heading" className="mb-2 font-bold">
          目標体重
        </h2>
        <TargetWeightForm current={series.targetWeightKg} />
      </section>
    </>
  );
}
