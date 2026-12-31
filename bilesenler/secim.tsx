import type { ComponentProps } from "react";

/** Yazısına da dokunulabilen işaret kutusu */
export function SecimKutusu({ children, yardim, className = "", ...p }: Omit<ComponentProps<"input">, "type"> & { yardim?: React.ReactNode }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-1.5 ${className}`}>
      <input type="checkbox" className="mt-0.5 size-[22px] shrink-0 accent-[var(--ana)]" {...p} />
      <span className="min-w-0">
        <span className="block font-semibold">{children}</span>
        {yardim && <span className="mt-0.5 block max-w-[68ch] text-kucuk text-ikincil">{yardim}</span>}
      </span>
    </label>
  );
}
