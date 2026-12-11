"use client";

/**
 * Image upload with crop: pick (or drop) a JPEG/PNG/WebP, crop it to the slot's shape, get back a
 * cropped JPEG blob and a preview. The caller sends the blob to the API's media upload (the content
 * sections wire that in; the API checks the file type and size again).
 */
import Dialog from "@mui/material/Dialog";
import Slider from "@mui/material/Slider";
import { ImagePlus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Button } from "./glass";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 8 * 1024 * 1024;

async function crop(src: string, area: Area, maxWidth = 1600): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("could not read the image"));
    i.src = src;
  });
  const scale = Math.min(1, maxWidth / area.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  canvas.getContext("2d")!.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("crop failed"))), "image/jpeg", 0.88));
}

export function ImageUpload({ id, label, aspect = 16 / 9, onChange, hint }: { id: string; label: string; aspect?: number; onChange: (img: { blob: Blob; previewUrl: string } | null) => void; hint?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [area, setArea] = useState<Area | null>(null);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const pick = (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError("Use a JPEG, PNG or WebP image.");
    if (f.size > MAX_BYTES) return setError("The image is larger than 8 MB.");
    setZoom(1);
    setPos({ x: 0, y: 0 });
    setArea(null); // "Use this crop" waits until the cropper reports the new area
    setSrc(URL.createObjectURL(f));
  };

  const done = useCallback(async () => {
    if (!src || !area) return;
    const blob = await crop(src, area);
    const url = URL.createObjectURL(blob);
    setPreview(url);
    onChange({ blob, previewUrl: url });
    URL.revokeObjectURL(src);
    setSrc(null);
  }, [src, area, onChange]);

  return (
    <div className="grid gap-1.5" data-testid="image-upload">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-28 items-center justify-center overflow-hidden rounded-[14px] border border-dashed border-[rgba(2,63,117,.3)] bg-[#f6f9fc]" style={{ aspectRatio: String(aspect) }}>
          {/* A local blob preview (not a site image), so a plain img, not next/image. */}
          {preview ? <img src={preview} alt="Cropped preview" className="size-full object-cover" /> : <ImagePlus className="size-7 text-muted" aria-hidden />}
        </div>
        <div className="flex flex-wrap gap-2">
          <label htmlFor={id} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-navy px-5 text-[15px] font-semibold text-white hover:bg-navy-deep focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-navy">
            <ImagePlus className="size-4" aria-hidden />
            {preview ? "Replace image" : "Choose image"}
            <input id={id} type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-describedby={`${id}-hint`} />
          </label>
          {preview ? (
            <Button
              variant="tertiary"
              onClick={() => {
                setPreview(null);
                onChange(null);
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <p id={`${id}-hint`} className="text-[13px] text-muted">
        {hint ?? "JPEG, PNG or WebP, up to 8 MB. You can crop it after choosing."}
      </p>
      {error ? (
        <p className="text-[13px] font-medium text-red" role="alert">
          {error}
        </p>
      ) : null}
      <Dialog open={!!src} onClose={() => setSrc(null)} fullWidth maxWidth="sm" aria-labelledby={`${id}-crop`} slotProps={{ paper: { sx: { borderRadius: "26px" } } }}>
        <div className="p-5">
          <h2 id={`${id}-crop`} className="text-lg font-bold text-ink">
            Crop the image
          </h2>
          <div className="relative mt-4 h-72 overflow-hidden rounded-[18px] bg-navy-deep">
            {src ? <Cropper image={src} crop={pos} zoom={zoom} aspect={aspect} onCropChange={setPos} onZoomChange={setZoom} onCropComplete={(_, px) => setArea(px)} /> : null}
          </div>
          <div className="mt-4 flex items-center gap-4">
            <span id={`${id}-zoom`} className="text-sm font-semibold text-ink">
              Zoom
            </span>
            <Slider value={zoom} min={1} max={3} step={0.05} onChange={(_, v) => setZoom(v as number)} aria-labelledby={`${id}-zoom`} />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="tertiary" onClick={() => setSrc(null)}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={() => void done()} disabled={!area} data-testid="crop-done">
              Use this crop
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
