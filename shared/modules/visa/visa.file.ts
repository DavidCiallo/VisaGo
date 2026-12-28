import type { VisaOrderFile } from "./visa.entity";

/** 文件名用于展示，实际文件仍由随机 id 定位。 */
export function visaOrderFileUrl(file: Pick<VisaOrderFile, "id" | "name">, download = true) {
    const query = new URLSearchParams({ id: file.id, name: file.name });
    if (download) query.set("download", "1");
    return `/api/visa/file?${query}`;
}
