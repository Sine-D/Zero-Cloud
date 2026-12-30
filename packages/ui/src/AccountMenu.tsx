import React from "react";
import { LogOut } from "lucide-react";
import { UserAvatar } from "./UserAvatar";
import type { AuthUser } from "./AuthPanel";

export interface AccountMenuProps {
  user: AuthUser;
  onLogout: () => void;
}

export const AccountMenu: React.FC<AccountMenuProps> = ({ user, onLogout }) => (
  <div className="flex items-center gap-2">
    <div
      title={user.email}
      className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-1 pr-3"
    >
      <UserAvatar name={user.username} size="sm" online />
      <span className="hidden max-w-[120px] truncate text-sm font-medium text-zinc-200 sm:block">
        {user.username}
      </span>
    </div>

    <button
      type="button"
      onClick={onLogout}
      aria-label="Sign out"
      title="Sign out"
      className="flex h-9 w-9 items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/10 text-rose-400 transition-colors hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50"
    >
      <LogOut className="h-4 w-4" />
    </button>
  </div>
);
