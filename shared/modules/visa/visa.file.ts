import type { VisaOrderFile } from "./visa.entity";

export const VISA_FILE_CODE_LENGTH = 16;

/** 可选的文件名仅用于展示；短链不依赖文件名。 */
export function visaOrderFileUrl(
    file: Pick<VisaOrderFile, "id" | "name" | "short_code">,
    download = true,
    showName = false,
) {
    if (file.short_code) {
        const safeName = showName && file.name.replace(/[/\\\p{Cs}]/gu, "_");
        const suffix = safeName && safeName !== "." && safeName !== ".." ? `/${encodeURIComponent(safeName)}` : "";
        return `/f/${file.short_code}${suffix}${download ? "" : "?preview=1"}`;
    }

    const query = new URLSearchParams({ id: file.id, name: file.name });
    if (download) query.set("download", "1");
    return `/api/visa/file?${query}`;
}
