/**
 * ホーム・みんなの投稿の上に置く、ユーザー検索の入口（F-74）。
 * Enter で検索画面（/search?q=…）を開く。普通の GET のフォームなので、画面の準備前でも動く。
 */
export function SearchBox() {
  return (
    <form
      role="search"
      action="/search"
      aria-label="ユーザー検索"
      className="w-full"
    >
      <input
        type="search"
        name="q"
        aria-label="ユーザーを検索"
        placeholder="ユーザーを検索（ユーザーID・表示名）"
        autoComplete="off"
        enterKeyHint="search"
        className="w-full rounded-full border border-neutral-300 bg-white px-4 py-2 text-base"
      />
    </form>
  );
}
