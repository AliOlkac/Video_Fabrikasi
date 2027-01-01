import Link from "next/link";
import type { FormBilgisi } from "@/lib/paylasim-formu";
import { sureMetni } from "@/lib/zaman";
import { PaylasimFormu } from "./paylasim-formu";
import { VideoYani } from "./video-yani";

/** Solda yapışık duran video, sağda form */
export function FormDuzeni({ bilgi, degistir }: { bilgi: FormBilgisi; degistir?: string }) {
  const v = bilgi.video;
  return (
    <div className="grid items-start gap-7 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8">
      <VideoYani video={v}>
        <p>
          <b>{v.ad}</b>
          {v.sureSn ? <span className="block text-ikincil">{sureMetni(v.sureSn)}</span> : null}
        </p>
        {degistir && (
          <Link href={degistir} className="bag inline-flex min-h-11 items-center">
            Başka video seç
          </Link>
        )}
      </VideoYani>
      <PaylasimFormu key={bilgi.id ?? bilgi.video.id} bilgi={bilgi} />
    </div>
  );
}
