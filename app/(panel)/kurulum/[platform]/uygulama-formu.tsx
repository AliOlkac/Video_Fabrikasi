import { EylemFormu, GonderDugmesi } from "@/bilesenler/eylem-formu";
import { Etiket } from "@/bilesenler/parcalar";
import type { UygulamaDurumu } from "@/lib/uygulamalar";
import { uygulamayiKaydet } from "../eylemler";

/** Platformdan alınan kimlik ve gizli anahtarın yapıştırıldığı form */
export function UygulamaFormu({ durum, kimlikAdi, sirAdi, ornek, children }: { durum: UygulamaDurumu; kimlikAdi: string; sirAdi: string; ornek: string; children?: React.ReactNode }) {
  return (
    <EylemFormu key={durum.istemciKimligi} eylem={uygulamayiKaydet} gizli={{ platform: durum.platform }} className="space-y-4 rounded-[14px] border-2 border-metin p-4 sm:p-5">
      <div>
        <Etiket id="kimlik">
          <span lang="en">{kimlikAdi}</span>
        </Etiket>
        <input id="kimlik" name="kimlik" required defaultValue={durum.istemciKimligi} placeholder={ornek} autoComplete="off" spellCheck={false} className="alan font-mono text-kucuk" />
      </div>
      <div>
        <Etiket
          id="sir"
          yardim={
            durum.kurulu
              ? "Kayıtlı ve şifreli duruyor. Yalnızca değiştireceksen doldur."
              : durum.okunamiyor
                ? "Kayıtlı olan açılamıyor; yeniden yapıştır."
                : "Şifrelenerek saklanır, bir daha hiçbir yerde gösterilmez."
          }
        >
          <span lang="en">{sirAdi}</span>
        </Etiket>
        <input id="sir" name="sir" type="password" required={!durum.kurulu} autoComplete="new-password" spellCheck={false} aria-describedby="sir-yardim" className="alan font-mono text-kucuk" />
      </div>
      {children}
      <GonderDugmesi bekleyen="Kaydediliyor">{durum.kurulu ? "Değişikliği kaydet" : "Kaydet"}</GonderDugmesi>
    </EylemFormu>
  );
}
