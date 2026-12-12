"use client";

import { usePathname } from "next/navigation";
import { NavView } from "./nav-view";
import { useUnreadCount } from "./unread-badge";

/** 現在の URL を読んで、いま開いているタブを強調するナビゲーション。通知タブには未読数を出す */
export function AppNav() {
  const unreadCount = useUnreadCount();
  return <NavView pathname={usePathname()} unreadCount={unreadCount ?? 0} />;
}
