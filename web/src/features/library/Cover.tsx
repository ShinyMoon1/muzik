import { useEffect, useState } from "react";
import { Music2 } from "lucide-react";

import { gradientFor } from "../../utils/format";

type CoverProps = {
  trackId: string;
  coverUrl: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
};

export function Cover({ trackId, coverUrl, size = "md", className = "" }: CoverProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  if (!coverUrl || failed) {
    return (
      <div
        className={`cover cover-${size} cover-fallback ${className}`.trim()}
        style={{ background: gradientFor(trackId) }}
        aria-hidden="true"
      >
        <Music2 size={size === "lg" ? 42 : size === "md" ? 22 : 16} />
      </div>
    );
  }

  return (
    <img
      className={`cover cover-${size} ${className}`.trim()}
      src={coverUrl}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
