# サーバー処理の設計

[目次に戻る](README.md)

Next.js のフルスタック構成のため、SNSアプリのような「フロントから REST API を呼ぶ」形ではなく、次の 3 つを使い分ける。

| 種類 | 使う場面 | 例 |
| --- | --- | --- |
| Server Components | 画面を最初に表示するときのデータ取得。サーバーで DB から直接読み、HTML にして返す | 投稿詳細、プロフィール、メニュー一覧、進捗グラフ |
| Server Actions | フォームやボタンからの作成・更新・削除。画面からは関数を呼ぶ形で使う | ワークアウトの記録、セットの追加、いいね、フォロー |
| Route Handlers（`/api/...`） | 画面の表示後に、ブラウザから繰り返し取得するもの。画像のアップロード | タイムラインの続き、通知の未読数、画像のアップロード |

## 共通の方針

- **層の分け方**：DB を扱う処理は `src/server/`（機能ごとのサービス関数）にまとめ、Server Components・Server Actions・Route Handlers からはそれを呼ぶだけにする。認可（ログイン中のユーザーのデータか）はサービス関数の中で必ず確認する。SNS の操作（投稿・コメント・いいね・フォロー）では、メールアドレスが確認済みかどうかも確認し、未確認ならエラー（`EMAIL_NOT_VERIFIED`、403）を返す
- **入力検証**：Server Actions と Route Handlers の入口で Zod のスキーマを使って検証する。同じスキーマを画面のフォームの検証にも使う
- **Server Actions の戻り値**：`{ ok: true, data }` または `{ ok: false, error: { code, message, fieldErrors? } }`。想定内のエラー（入力不正・権限なし）は例外にせず、この形で返す
- **Route Handlers のエラー**：HTTP ステータス（400 / 401 / 404 / 409 / 413）と `{ error: { code, message } }` を返す
- **ページング**：一覧は `?cursor=<最後のid>&limit=20` のカーソル方式。ID は UUIDv7 なので、作成順に並べるキーとしてそのまま使える。応答は `{ items, nextCursor }`
- **再表示**：Server Actions で更新したら、`revalidatePath` / `revalidateTag` で関係する画面のキャッシュを更新する

## Route Handlers 一覧

| 分類 | メソッドとパス | 概要 |
| --- | --- | --- |
| タイムライン | `GET /api/timeline/home` `GET /api/timeline/explore` | ホーム（自分とフォロー中のユーザー。ログイン必須）／全体（全員。ログイン不要）タイムラインの続き（無限スクロール）。`?cursor=<最後のid>&limit=20` → `{ items, nextCursor }`。並びとカーソルは投稿 ID（UUIDv7）の新しい順。添付ワークアウトは簡易カード（種目のまとめ・時間・総ボリューム。自己ベストは投稿詳細だけ）。いいね数・コメント数（削除されたものを除く）・見ている人がいいね済みかも、1 ページ分をまとめて数えて付ける |
| | `GET /api/timeline/home/new-count?since=<id>` `GET /api/timeline/explore/new-count?since=<id>` | 新着件数（`since` より新しい、自分以外の投稿の数。未ログインなら全員分。ホームはフォロー中のユーザーだけ。30 秒ごとに取得する。F-57）。`{ count }` |
| 投稿 | `GET /api/users/[handle]/posts?cursor=&limit=20` | プロフィールの投稿一覧の続き（ログイン不要）。形はタイムラインと同じ `{ items, nextCursor }` |
| 記録 | `GET /api/workouts?cursor=&exerciseId=&bodyPart=` | 履歴リストの続き（本人のみ） |
| 画像 | `POST /api/uploads/post-images`（multipart の `file`、1 枚ずつ） | 画像を検証・変換して S3 に保存し、一時的な画像 ID を返す（201 `{ id, width, height }`）。メールアドレスの確認が必要。投稿作成時にその ID を指定する。24 時間以内に投稿に使われなかった画像は削除する（定期実行の仕組みがないので、アップロードの応答のあとに `after()` で全ユーザー分から最大 50 件、主キーで消す。画像のキーでは使われているかを見分けられないので、S3 のライフサイクルルールでは消さない） |
| | `GET /api/images/[id]?size=thumb|display` | 画像の表示。画面にはこの変わらない URL を書き、開かれたら署名付き URL（期限 1 時間）へ 302 で転送する（`Cache-Control: private, max-age=300`）。投稿前の画像は本人だけ、投稿済みは投稿と同じく誰でも（未ログインでも）見られる。それ以外は 404 |
| | `POST /api/uploads/avatar`（multipart の `file` と `crop`） | アイコン画像のアップロード（F-71）。`crop` は切り抜く正方形の範囲 `{ x, y, size }`（向きを補正した画像に対する割合 0〜1。`size` は短い辺に対する一辺の長さ）。サーバーで切り抜いて 400×400 の WebP にし、すぐ自分のアイコンにする（古いファイルは消す）。プロフィール編集なので、メールアドレスが未確認でもできる。200 `{ avatarUrl }` |
| | `GET /api/avatars/[userId]?v=<画像ID>` | アイコンの表示。誰でも（未ログインでも）見られる。署名付き URL（期限 1 時間）へ 302 で転送する（`Cache-Control: public, max-age=300`）。アイコンを変えると `v` が変わる。アイコンが無ければ 404（画面は頭文字の丸を出す） |
| 通知 | `GET /api/notifications?cursor=&limit=20` | 通知一覧の続き（F-80）。新しい順（ID の降順。カーソルは最後の ID）。`{ items, nextCursor }`。items は種類・操作した人・投稿 ID・コメント ID・本文の冒頭（いいねは投稿、コメント・返信はコメントの本文。40 文字）・日時・既読か。未ログインは 401、メールアドレスが未確認なら 403 |
| | `GET /api/notifications/unread-count` | 未読数（F-81。60 秒ごとと、画面に戻ったときに取得）。`{ count }`（`Cache-Control: no-store`）。メールアドレスが未確認なら 0、未ログインは 401（取得をやめる） |
| 検索 | `GET /api/search/users?q=&cursor=&limit=20` | ユーザー検索（F-74。ログイン不要）。ユーザーID・表示名の部分一致（`LIKE`。`%`・`_`・`\` は文字として扱う）で、大文字小文字は区別しない（照合順序による）。ユーザーID が完全に一致する人を 1 ページ目の先頭に置き、残りは登録の新しい順（ID の降順。カーソルは最後の ID）。`q` は前後の空白を除いて 50 文字まで、空なら 0 件。`{ items, nextCursor }`（items はフォロー一覧と同じ形） |

## Server Actions 一覧

| 分類 | 関数 | 概要 |
| --- | --- | --- |
| アカウント | `signUpAction` | 新規登録（続けてログインし、確認メールを送る） |
| | `logInAction(input, next)` | ログイン。成功したら `next`（自サイト内のパスだけ）かホームへ移る（F-03） |
| | `logOutAction` | ログアウト。セッションを削除してログイン画面へ移る（F-03） |
| | `verifyEmailAction(token)` | メールアドレスの確認（確認リンクの着地ページのボタンから呼ぶ。結果は `verified`・`expired`・`used`・`invalid`。F-02） |
| | `resendVerificationEmailAction` | 確認メールの再送（1 分に 1 回まで） |
| | `deleteAccountAction({ password })` | 退会（F-06）。パスワードが違えば VALIDATION_ERROR（password 欄）。アカウントと本人のデータを 1 トランザクションで消し（[順番](05_data-model.md#退会のときの削除の順番)）。Cookie は消さない（Server Action で Cookie を変えると今の画面が作り直され、ログイン画面へ移されてしまうため。セッションの行は消えるので、残った Cookie は期限切れと同じ扱い）。S3 の画像はそのあとに消す（失敗した分は控えが残り、あとで消し直す）。画面は端末の記録を消してから `/explore` へ移る |
| | `updateProfileAction({ displayName, bio })` | 表示名（1〜50 文字）・自己紹介（160 文字以内）の変更。メールアドレスが未確認でもできる。アイコンは `POST /api/uploads/avatar` で変える |
| | `updateSettings` | 画面スリープ防止の切り替え |
| 種目 | `createExerciseAction` `updateExerciseAction` | 自分の種目の追加・編集 |
| | `hideExerciseAction` `unhideExerciseAction` | 自分の種目の非表示・再表示 |
| | `deleteExerciseAction` | 自分の種目の削除。記録・メニューで使っている種目は削除できない（CONFLICT） |
| ワークアウト | `updateWorkout` `deleteWorkout` | 終了済みのワークアウトの実施日・メモ・セットの修正、削除（F-14） |
| メニュー | `createRoutineAction` `updateRoutineAction` | メニューの作成・更新（名前と項目の全体を送り、項目はまとめて置き換える。作成はメニューの ID を返す）。種目は本人の種目かプリセットに限り、目標値は種目の種別に合わせる（時間・有酸素は回数なし、有酸素は重量なし） |
| | `deleteRoutineAction` | メニューの削除（項目も消える。これまでの記録は消えない） |
| 体重 | `upsertBodyWeight` `deleteBodyWeight` | 体重の記録（同じ日は上書き）・削除 |
| | `updateTargetWeight({ targetWeightKg })` | 目標体重の設定・解除（null で解除。F-42） |
| 投稿 | `createPost({ body, imageIds, workoutId? })` | 投稿の作成。メールアドレスの確認が必要。imageIds は本人の・まだ投稿に使われていない画像に限る（1 枚でも違えば投稿ごと取り消す）。並び順は指定どおり。workoutId は本人の終了済みワークアウトに限る |
| | `deletePost` | 投稿の削除（本人のみ。画像の行は外部キーで一緒に消え、S3 のファイルはそのあとに消す。添付したワークアウトは消さない） |
| いいね | `likePost` `unlikePost` | いいね・取り消し（冪等。`{ liked, likeCount }` を返す）。二重のいいねは主キーで防ぐ（同時に押されても 1 件）。タイムラインの各投稿・投稿詳細から押せる |
| コメント | `createComment({ postId, body, parentId? })` `deleteComment` | コメント・返信の作成、削除。返信への返信は最上位のコメントにぶら下げ、相手を `reply_to_user_id` に入れる（「@ユーザー」表示）。削除されたコメントには返信できない。削除は本人のみ：返信が付いた最上位のコメントは本文を消して論理削除、それ以外は行ごと消し、論理削除した親に返信が残らなくなったら親も消す |
| フォロー | `followAction(handle)` `unfollowAction(handle)` | フォロー・解除（冪等。`{ following, followerCount }` を返す）。メールアドレスの確認が必要。自分自身はフォローできない（VALIDATION_ERROR）。二重のフォローは主キーで防ぐ |
| 通知 | `markNotificationsReadAction` | 通知一覧を開いたとき、未読があればまとめて既読にする（`{ count }` を返す）。メールアドレスの確認が必要。一覧の未読の強調は、開いた時点のまま残す |

ワークアウトの開始から終了までの操作（記録中の操作）は、圏外でも使えるよう Server Actions にせず、[記録中のデータの同期](#記録中のデータの同期)で扱う。

## 記録中のデータの同期

記録画面（S-11）は圏外でも使えるよう、次の流れで動かす（F-16）。

1. **準備**：オンラインのときに `GET /api/workouts/offline-data` で、記録に必要なデータ（種目一覧、メニュー、種目ごとの前回の記録、自己ベストの現在値）を取得し、端末（IndexedDB）に保存しておく。記録トップ（S-10）を開いたときと、ワークアウトの終了後に更新する
2. **記録**：ワークアウトの開始、種目の追加・並べ替え・削除、セットの追加・更新・削除・完了、終了は、すべて端末の中で行う。ワークアウト・ワークアウトの種目・セットの ID は端末で UUIDv7 を作る。操作は「変更の一覧（送信待ち）」として端末に溜める
3. **自己ベストの判定**：セットを完了したとき、端末に保存した自己ベストの現在値と比べて、その場で「PR」バッジを出す（圏外でも出る）
4. **送信**：通信できるときに、送信待ちの変更を `POST /api/workouts/sync` へ古い順にまとめて送る。送れなかった場合は、通信が戻ったとき（`online` イベント）と、画面を開き直したときに再送する。サーバーの記録から描く画面（記録トップの履歴・カレンダー、進捗トップ）は、送り終えたら取り直す
5. **確定**：サーバーは受け取った変更を反映し、自己ベストを判定し直した結果を返す。端末の判定と違えば、サーバーの結果で表示を直す

| メソッドとパス | 概要 |
| --- | --- |
| `GET /api/workouts/offline-data` | 記録に必要なデータをまとめて返す（本人のみ）：`exercises`（種目一覧）、`previousRecords`（種目ごとに、終了済みで最も新しいワークアウトのセット）、`routines`（メニュー。項目ごとに種目の情報と目標値を持つ）、`personalRecords`（種目ごとの自己ベストの現在値 `[{ exerciseId, kind, bests: { maxWeightKg, estimated1rm, repsByWeight, durationByWeight } }]`。終了済みのワークアウトだけから作る） |
| `POST /api/workouts/sync` | 変更の一覧 `{ changes: [{ changeId, entity, op, id, data?, clientUpdatedAt }] }`（200 件まで）を受け取り、送られた順に 1 つのトランザクションで反映する。応答は `{ results: [{ changeId, status, reason? }], autoFinished, personalRecords }` |

- **変更の形**：`entity` は `workout`・`workoutExercise`・`set`、`op` は `upsert`（そのエンティティの**全項目**を `data` に入れて送る）と `delete` の 2 種類。開始・メモ変更・終了はワークアウトの upsert、追加・並べ替えはワークアウトの種目の upsert、入力・完了はセットの upsert になる。毎回全項目を送るので、競合したときは新しいほうを丸ごと採用するだけで済む
- **変更ごとの結果（status）**：`applied`（反映した）・`duplicate`（反映済みの changeId）・`ignored`（ほかの端末の新しい変更がある、または削除済み）・`rejected`（不正な値・他人のデータ・存在しない親。`reason` に理由）。端末はどの結果でも、その変更を送信待ちから消す。1 件が不正でも、ほかの変更は反映する（送信待ちが詰まらないように）
- **二重送信への備え（冪等性）**：変更ごとに端末で作った `changeId` を付け、サーバーは反映済みの `changeId` を一定期間（7 日）覚えておき、同じものは反映しない。応答が届かずに再送した場合も、二重に登録されない
- **競合の扱い**：同じものを複数の端末で変えた場合は、`clientUpdatedAt`（端末で変更した時刻）が新しいほうを採用する（同じ時刻なら先に届いたほう）。削除されたものへの更新は無視する。そのため、削除したもの（子の種目・セットも含む）の ID を `deleted_records` に 7 日間覚えておく
- **種別ごとの検証**：セットの項目は種目の種別に合わせる（例：有酸素に回数は入れられない）。必須の項目（重量種目の重量と回数など）は、「完了」にしたときだけ求める（記録中は値を入れる前のセットを先に作るため。`src/lib/workout-set.ts`）
- **記録中は 1 件まで**：別の端末で記録中のワークアウトがあるのに新しく開始した場合は、同期の時点で、開始がいちばん新しいもの以外を「新しいほうの開始時刻」で終了にする。終了にしたワークアウトの ID を `autoFinished` で返し、画面で知らせる
- **古い記録の掃除**：7 日より古い `applied_changes`・`deleted_records` は、そのユーザーの同期のついでに、トランザクションの外で主キーを指定して消す（定期実行の仕組みを持たないため。範囲で消すと別ユーザーの同期とデッドロックになるため。#49）
- **更新した自己ベスト**：送られたセット（upsert）のうち、自己ベストを更新した完了済みのものを `personalRecords: [{ setId, workoutExerciseId, exerciseId, types }]` で返す。`types` は `maxWeight`・`estimated1rm`・`reps`・`duration`。送ったセットでここに無いものは更新なし。比べる相手は、そのワークアウトより前に開始したワークアウトの完了済みセットだけ（F-33。計算は `src/lib/personal-records.ts` で、端末と共通）
- **CSRF 対策**：`Origin` がリクエスト先のホストと同じときだけ受け付ける（`isSameOrigin`、`src/server/http.ts`）
- **ログアウト時**：送信待ちの変更があれば警告し、送ってから端末のデータを消す

## 集計処理（Server Components から呼ぶ）

| 関数 | 概要 |
| --- | --- |
| `getExerciseProgress(userId, exerciseId, range)` | 日ごとの最大重量・推定 1RM・総ボリューム（F-30, F-31）。重量のない種目は、自重＝最大回数・合計回数、時間＝最長時間・合計時間、有酸素＝距離・時間。`range` は `1m`・`3m`（既定）・`1y`・`all`。本人から見えない種目なら null（画面は 404） |
| `listRecordedExercises(userId)` | 記録のある種目（種目別グラフの種目の切り替えに使う。有酸素も含む） |
| `getPersonalRecords(userId, exerciseId?)` | 種目ごとの自己ベスト一覧（最大重量・推定 1RM・重量ごとの最大回数／最長時間と、それぞれを最初に達成した日。F-32）。終了済みのワークアウトの完了したセットだけを数える。3 年分でも 1 秒以内に返すよう、JOIN 1 回の SQL でセットの値だけを取る |
| `getWeeklySummary(userId, weeks = 8)` | 週ごとのトレーニング日数・総ボリューム・部位別の割合（F-34）。部位別の割合は、完了したセットの数で数える（重量のない自重・時間・有酸素の種目も含めるため） |
| `getBodyWeightSeries(userId, range)` | 期間内の体重・体脂肪率と 7 日間の移動平均、目標体重と最新値との差（F-41, F-42）。移動平均は「日付で 7 日間」（その日を含む 6 日前〜当日にある記録の平均。記録のない日は数えない）で、期間の最初の日の平均のため開始の 6 日前から取る。最新値は期間に関係なく最新の記録 |
| `getBodyWeightStatus(userId)` | 最新の体重と目標との差（進捗トップ S-20 に表示） |
| `getUntrainedBodyParts(userId)` | 過去 7 日間に完了したセットがない主要 5 部位（F-35・F-37。進捗トップのお知らせと記録トップのおすすめ） |
| `getProfileStats(userId)` | 総トレーニング日数・今月（日本時間）のトレーニング日数（F-70。他人にも公開する集計値）。終了済みのワークアウトをした日を数える（同じ日は 1 日） |
| `listFollowing(handle, cursor)` `listFollowers(handle, cursor)` | フォロー中・フォロワーの一覧（F-73）。フォローした日時の新しい順に 20 人ずつ。カーソルは「フォローした時刻（ミリ秒）.相手のユーザー ID」（同じ時刻のフォローがあっても重複・欠落しない）。画面は `?cursor=` で次のページを開く |
