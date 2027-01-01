import type { Video } from "@/lib/db/sema";
import { VideoOynatici } from "./video-oynatici";

/** Geniş ekranda solda yapışık duran video; telefonda yer kaplamasın diye küçük bir satır. */
export function VideoYani({ video: v, children }: { video: Pick<Video, "ad" | "dosyaUrl" | "kapakUrl" | "genislik" | "yukseklik">; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 lg:sticky lg:top-9 lg:block">
      <div className="w-24 shrink-0 lg:w-full">
        <VideoOynatici key={v.kapakUrl} url={v.dosyaUrl} kapak={v.kapakUrl} ad={v.ad} genislik={v.genislik} yukseklik={v.yukseklik} />
      </div>
      <div className="min-w-0 text-kucuk [overflow-wrap:anywhere] lg:mt-2.5 lg:text-center">{children}</div>
    </div>
  );
}
