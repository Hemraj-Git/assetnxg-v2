import { evidenceSrc } from "@/lib/evidence";

/** Photos taken in the field, opened full size through a signed link. */
export function PhotoStrip({ photos }: { photos: [string, string | null | undefined][] }) {
  return (
    <div className="flex flex-wrap gap-3">
      {photos.map(([label, path]) => (
        <div key={label} className="flex flex-col gap-1">
          <span className="text-xs text-text-3">{label} photo</span>
          {path ? (
            <a href={evidenceSrc(path)} target="_blank" rel="noreferrer" aria-label={`Open the ${label.toLowerCase()} photo`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo behind a signed link */}
              <img src={evidenceSrc(path)} alt="" className="size-20 rounded-sm border border-border object-cover" />
            </a>
          ) : (
            <span className="flex size-20 items-center justify-center rounded-sm border border-dashed border-border text-small text-text-3">None</span>
          )}
        </div>
      ))}
    </div>
  );
}
