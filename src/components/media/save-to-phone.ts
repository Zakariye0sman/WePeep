// Putting a file on the phone: an iPhone's share sheet (where "Save Image" is), elsewhere a download.
import { toast } from "@/components/shell/toasts";

export async function saveToPhone(file: File): Promise<void> {
  const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch {
      /* the sheet was closed: nothing saved, nothing to say */
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast({ text: "Saved to this phone's downloads" });
}
