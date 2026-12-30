import React from "react";

const AVATAR_GRADIENTS = [
  "from-indigo-500 to-violet-500",
  "from-sky-500 to-cyan-400",
  "from-emerald-500 to-teal-400",
  "from-amber-500 to-orange-500",
  "from-rose-500 to-pink-500",
  "from-fuchsia-500 to-purple-500",
] as const;

const SIZE_CLASSES = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
} as const;

const DOT_CLASSES = {
  sm: "h-2 w-2",
  md: "h-2.5 w-2.5",
  lg: "h-3 w-3",
} as const;

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getInitials(name: string): string {
  const parts = name
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

export interface UserAvatarProps {
  name: string;
  size?: keyof typeof SIZE_CLASSES;
  online?: boolean;
  className?: string;
}

/**
 * Deterministic gradient avatar — the same username always gets the same color.
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  size = "md",
  online = false,
  className = "",
}) => {
  const gradient = AVATAR_GRADIENTS[hashString(name) % AVATAR_GRADIENTS.length];

  return (
    <span className={`relative inline-flex shrink-0 rounded-full ${className}`}>
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ring-1 ring-inset ring-white/20 ${gradient} ${SIZE_CLASSES[size]}`}
      >
        {getInitials(name)}
      </span>
      {online ? (
        <span
          className={`absolute bottom-0 right-0 rounded-full bg-emerald-400 ring-2 ring-[#0b0b10] ${DOT_CLASSES[size]}`}
        />
      ) : null}
    </span>
  );
};
