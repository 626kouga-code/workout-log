import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BodyWeightStatusView } from "@/components/body-weight/body-weight-status";
import { BalanceNotice } from "@/components/progress/balance-notice";
import { BodyPartShare } from "@/components/progress/body-part-share";
import { PersonalRecordList } from "@/components/progress/personal-record-list";
import { ProgressSync } from "@/components/progress/progress-sync";
import { WeeklyChart } from "@/components/progress/weekly-chart";
import { SUMMARY_WEEKS } from "@/lib/weekly-summary";
import { requireUser } from "@/server/auth/session";
import { getBodyWeightStatus } from "@/server/body-weights/body-weight-service";
import {
  getPersonalRecords,
  getUntrainedBodyParts,
  getWeeklySummary,
} from "@/server/progress/progress-service";

export const metadata: Metadata = { title: "進捗" };

/** 進捗トップ（S-20）：週間サマリー（F-34）・自己ベスト一覧（F-32）・最新の体重と目標との差（F-42） */
export default function ProgressPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-6 px-4 py-6">
      <h1 className="text-xl font-bold">進捗</h1>
      <Suspense>
        <SyncLoader />
      </Suspense>
      <Suspense>
        <BalanceNoticeLoader />
      </Suspense>
      <Section id="weekly" title={`直近${SUMMARY_WEEKS}週間`}>
        <Suspense fallback={<Loading />}>
          <WeeklySummaryLoader />
        </Suspense>
      </Section>
      <Section id="records" title="自己ベスト">
        <Suspense fallback={<Loading />}>
          <PersonalRecordsLoader />
        </Suspense>
      </Section>
      <Section id="body" title="体重">
        <div className="flex flex-col items-start gap-2">
          <Suspense fallback={<Loading />}>
            <BodyWeightLoader />
          </Suspense>
          <Link
            href="/progress/body"
            className="text-sm text-blue-600 underline"
          >
            体重を記録する
          </Link>
        </div>
      </Section>
    </main>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="w-full">
      <h2 id={`${id}-heading`} className="mb-2 font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Loading() {
  return <p className="text-sm text-neutral-500">読み込み中…</p>;
}

async function SyncLoader() {
  const user = await requireUser();
  return <ProgressSync userId={user.id} />;
}

async function WeeklySummaryLoader() {
  const user = await requireUser();
  const summary = await getWeeklySummary(user.id);
  return (
    <div className="flex w-full flex-col gap-4">
      <WeeklyChart weeks={summary.weeks} metric="trainingDays" />
      <WeeklyChart weeks={summary.weeks} metric="volumeKg" />
      <div>
        <h3 className="mb-1 text-sm font-bold">部位別の割合</h3>
        <BodyPartShare shares={summary.bodyParts} />
      </div>
    </div>
  );
}

async function PersonalRecordsLoader() {
  const user = await requireUser();
  const records = await getPersonalRecords(user.id);
  return <PersonalRecordList records={records} />;
}

async function BodyWeightLoader() {
  const user = await requireUser();
  const status = await getBodyWeightStatus(user.id);
  return <BodyWeightStatusView status={status} />;
}

async function BalanceNoticeLoader() {
  const user = await requireUser();
  const untrained = await getUntrainedBodyParts(user.id);
  return <BalanceNotice untrained={untrained} />;
}
