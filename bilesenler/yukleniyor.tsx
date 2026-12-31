import { Iskelet } from "@/bilesenler/parcalar";

export default function Yukleniyor() {
  return (
    <div role="status">
      <span className="sr-only">Yükleniyor</span>
      <Iskelet className="mb-3 h-11 w-[min(420px,80%)]" />
      <Iskelet className="mb-8 h-6 w-[min(300px,60%)]" />
      <Iskelet className="mb-3.5 h-52" />
      <Iskelet className="mb-3.5 h-24" />
      <Iskelet className="h-24" />
    </div>
  );
}
