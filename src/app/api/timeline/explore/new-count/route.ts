import { newCountResponse } from "@/server/posts/new-count-response";

/** 全体タイムラインの新着件数（F-57）。?since=<投稿ID> */
export function GET(request: Request) {
  return newCountResponse(request, "explore");
}
