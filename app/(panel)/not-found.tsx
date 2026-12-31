import { DugmeBag } from "@/bilesenler/dugme";
import { BosDurum } from "@/bilesenler/parcalar";

export default function Bulunamadi() {
  return (
    <BosDurum baslik="Burada bir şey yok" eylem={<DugmeBag href="/">Masaya dön</DugmeBag>}>
      Aradığın kayıt silinmiş ya da bağlantı eksik kopyalanmış olabilir.
    </BosDurum>
  );
}
