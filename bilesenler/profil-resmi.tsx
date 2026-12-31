"use client";

import { useState } from "react";

/**
 * Platformların profil resmi adresleri bir süre sonra ölür. Yüklenemeyen resim
 * kendini gizler, arkasındaki baş harf görünür.
 */
export function ProfilResmi({ adres }: { adres: string }) {
  const [bozuk, setBozuk] = useState(false);
  if (bozuk) return null;
  return (
    <img
      // Hata, sayfa canlanmadan önce olduysa olay kaçmış olabilir; bir de elden bakılır.
      ref={(r) => {
        if (r?.complete && r.naturalWidth === 0) setBozuk(true);
      }}
      src={adres}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setBozuk(true)}
      className="absolute inset-0 size-full object-cover"
    />
  );
}
