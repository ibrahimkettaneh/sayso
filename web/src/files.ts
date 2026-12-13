/** Ask the person for one file. Null when they close the picker without choosing. */
export function pickFile(
  accept: string,
  capture?: "environment",
): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    if (capture) input.capture = capture;
    input.style.display = "none";
    const finish = (file: File | null) => {
      input.remove();
      resolve(file);
    };
    input.oncancel = () => finish(null);
    input.onchange = () => finish(input.files?.[0] ?? null);
    // iPhone Safari only opens the picker for an input that is on the page.
    document.body.append(input);
    input.click();
  });
}

/**
 * Redraw a picture no larger than `max` pixels on its long side, as a JPEG.
 * An iPhone photo is several megabytes; a tile needs a few hundred pixels,
 * and small pictures keep backups and uploads small.
 */
export async function shrinkPicture(
  file: Blob,
  max: number,
  options: { square?: boolean; quality?: number } = {},
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const source = options.square
      ? {
          x: (bitmap.width - side) / 2,
          y: (bitmap.height - side) / 2,
          width: side,
          height: side,
        }
      : { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
    const scale = Math.min(1, max / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    // JPEG has no transparency: a see-through symbol gets a white background.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      bitmap,
      source.x,
      source.y,
      source.width,
      source.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("no picture"))),
        "image/jpeg",
        options.quality ?? 0.85,
      ),
    );
  } finally {
    bitmap.close();
  }
}

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(blob);
  });
}
