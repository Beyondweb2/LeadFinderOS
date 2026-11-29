/* ════════════════════════════════════════════════════════════════════════════════════════════════
   PASTING AN IMAGE INTO THE INBOX REPLY BOX (2026-11-29) — src/lib/pastedAttachment.ts.

   A pasted image is staged in the paperclip exactly like a picked file; text paste is untouched.
   The wiring is read from source to prove the paste goes through the picker's own pick() (same
   checks, preview, caption and send) and never sends on its own.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { pastedImageFile } from '../src/lib/pastedAttachment.ts';
import { classifyAttachment } from '../src/lib/mediaAttachment.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

const png = (name = 'image.png', type = 'image/png') => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type });
const clip = (types: string[], files: File[]) => ({ types, files });

// 1. A screenshot on the clipboard is the pasted file.
const shot = png();
ok(pastedImageFile(clip(['Files'], [shot])) === shot, 'a pasted screenshot is taken as-is');
// 2. Text on the clipboard wins (Excel / Word / web pages add a picture of the text).
ok(pastedImageFile(clip(['text/plain', 'text/html', 'Files'], [shot])) === null, 'text beside an image stays a text paste');
ok(pastedImageFile(clip(['text/plain'], [])) === null, 'plain text paste: nothing to attach');
ok(pastedImageFile(null) === null, 'no clipboard data: nothing');
// 3. Only images: a pasted PDF file is not picked up by paste.
ok(pastedImageFile(clip(['Files'], [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })])) === null, 'a non-image file is ignored');
// 4. A nameless image gets a name from its type, so the normal extension check applies.
const nameless = pastedImageFile(clip(['Files'], [png('', 'image/jpeg')]));
ok(nameless?.name === 'pasted-image.jpg' && nameless.type === 'image/jpeg' && nameless.size === 4, 'a nameless JPEG becomes pasted-image.jpg, bytes kept');
ok(!!nameless && 'ok' in classifyAttachment(nameless.name, nameless.size), 'and passes the same check as a picked JPEG');
// 5. Same refusals as picking: a WebP is still refused by the picker's check.
const webp = pastedImageFile(clip(['Files'], [png('', 'image/webp')]));
ok(webp?.name === 'pasted-image.webp' && 'error' in classifyAttachment(webp.name, webp.size), 'a pasted WebP is refused by the same type check');
const big = pastedImageFile(clip(['Files'], [new File([new Uint8Array(6 * 1024 * 1024)], 'image.png', { type: 'image/png' })]));
ok(!!big && 'error' in classifyAttachment(big.name, big.size), 'a pasted image over 5 MB is refused by the same size check');

// 6. Wiring: composer → Inbox → picker.stage → the picker's own pick(). Paste never sends.
const picker = read('src/components/AttachmentPicker.tsx');
const composer = read('src/components/InboxComposer.tsx');
const inbox = read('src/pages/Inbox.tsx');
ok(/stage: \(file: File\) => \{ if \(blocked\) return false; pickRef\.current\(file\); return true; \}/.test(picker), 'picker.stage goes through pick(), refused while a send is in flight');
ok(!/stage[^\n]*onSend/.test(picker), 'stage never calls onSend');
ok(/onPaste=\{\(e\) => \{\n\s+if \(!onPasteFile\) return;\n\s+const file = pastedImageFile\(e\.clipboardData\);\n\s+if \(file && onPasteFile\(file\)\) e\.preventDefault\(\);/.test(composer), 'composer only blocks the default paste when an image was staged');
ok(inbox.includes('onPasteFile={!sms && active.leadId && replyOpen ? pasteFile : undefined}'), 'paste-to-attach only where the paperclip is offered');
ok(inbox.includes('<AttachmentPicker key={active.key} ref={attachRef}'), 'the paperclip in the reply row receives the paste');

console.log(f ? `\n${f} FAILED` : '\nall passed');
if (f) process.exit(1);
