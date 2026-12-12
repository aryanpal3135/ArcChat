"use client";

import { getInitials } from "@/lib/format";

const COLOR_CLASSES: Record<string, string> = {
  blue: "bg-blue-600 text-white",
  teal: "bg-teal-600 text-white",
  green: "bg-emerald-600 text-white",
  indigo: "bg-indigo-600 text-white",
  purple: "bg-purple-600 text-white",
  orange: "bg-orange-500 text-white",
  pink: "bg-pink-600 text-white",
};

const SIZE_CLASSES: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-16 w-16 text-xl",
};

interface AvatarProps {
  name: string;
  color?: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  isOnline?: boolean;
}

export function Avatar({
  name,
  color = "blue",
  imageUrl,
  size = "md",
  isOnline,
}: AvatarProps) {
  const colorClass = COLOR_CLASSES[color] ?? COLOR_CLASSES.blue;
  const sizeClass = SIZE_CLASSES[size];

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none ${sizeClass} ${colorClass}`}>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={name}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
      {isOnline && (
        <span
          aria-label="Online"
          className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
        />
      )}
    </div>
  );
}
