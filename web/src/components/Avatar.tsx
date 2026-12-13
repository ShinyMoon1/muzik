import { gradientFor } from "../utils/format";

type AvatarProps = {
  name: string;
  size?: "sm" | "md" | "lg";
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Avatar({ name, size = "md" }: AvatarProps) {
  return (
    <span
      className={`avatar avatar-${size}`}
      style={{ background: gradientFor(name || "muzik") }}
      aria-hidden="true"
    >
      {initials(name || "muzik")}
    </span>
  );
}
