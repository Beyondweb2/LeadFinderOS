/* ════════════════════════════════════════════════════════════════════════════════════════════════
   PASTING AN IMAGE INTO THE INBOX REPLY BOX (2026-11-29).

   Ctrl+V / Cmd+V of an image stages it in the paperclip (AttachmentPicker) exactly as if it had been
   chosen with "Attach a file": same preview, caption, size/type check and send path. This file only
   decides WHICH clipboard item, if any, is a pasted image. Pasting never sends.

   ⛔ TEXT WINS. Excel, Word and web pages put a picture of the copied text on the clipboard beside the
   text itself; if any plain text is there, the paste stays an ordinary text paste.
   ⛔ Not reached by any edge function (mediaAttachment.ts is, so this lives apart from it).
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** The slice of a DataTransfer this needs (so it can be tested without a browser). */
export interface ClipboardLike {
  types: readonly string[] | ArrayLike<string>;
  files: ArrayLike<File>;
}

/** The pasted image, or null when the paste should stay a normal text paste. A screenshot on the
 *  clipboard can arrive with no usable name; it gets one from its type so the picker's normal
 *  extension check applies (a GIF or WebP is still refused there, as it is when picked). */
export function pastedImageFile(data: ClipboardLike | null | undefined): File | null {
  if (!data) return null;
  if (Array.from(data.types).includes('text/plain')) return null;
  const file = Array.from(data.files).find((f) => /^image\//i.test(f.type));
  if (!file) return null;
  if (/\.[A-Za-z0-9]+$/.test(file.name.trim())) return file;
  const sub = file.type.slice('image/'.length).toLowerCase().replace(/[^a-z0-9].*$/, '');
  const ext = sub === 'jpeg' ? 'jpg' : sub || 'png';
  return new File([file], `pasted-image.${ext}`, { type: file.type, lastModified: file.lastModified });
}
