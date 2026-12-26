/** A minimal PDF with one page per entry; an empty entry is a page without text. */
export function makePdf(pages: readonly string[]): Buffer {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = pages.map((text) => {
    const stream = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : "";
    const number = objects.length + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${number + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
    return `${number} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, index) => {
    const at = out.length;
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return String(at).padStart(10, "0");
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${at} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** One page, encrypted with a password (made with `qpdf --encrypt`). */
export const ENCRYPTED_PDF = Buffer.from(
  [
    "JVBERi0xLjcKJb/3ov4KMSAwIG9iago8PCAvRXh0ZW5zaW9ucyA8PCAvQURCRSA8PCAvQmFzZVZlcnNpb24gLzEuNyAvRXh0ZW5zaW9uTGV2ZWwgOCA+PiA+",
    "PiAvUGFnZXMgMiAwIFIgL1R5cGUgL0NhdGFsb2cgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL0NvdW50IDEgL0tpZHMgWyAzIDAgUiBdIC9UeXBlIC9QYWdlcyA+",
    "PgplbmRvYmoKMyAwIG9iago8PCAvQ29udGVudHMgNCAwIFIgL01lZGlhQm94IFsgMCAwIDYxMiA3OTIgXSAvUGFyZW50IDIgMCBSIC9SZXNvdXJjZXMgPDwg",
    "L0ZvbnQgPDwgL0YxIDUgMCBSID4+ID4+IC9UeXBlIC9QYWdlID4+CmVuZG9iago0IDAgb2JqCjw8IC9MZW5ndGggNjQgL0ZpbHRlciAvRmxhdGVEZWNvZGUg",
    "Pj4Kc3RyZWFtCiEJwMYu5RarUFkkuPVpKJb7RpJxp6JE4mm+5AA18yL+h8cX7dFM1eYDL+ftwo+v2ULC7sIYL1NjWM4xBb83vrplbmRzdHJlYW0KZW5kb2Jq",
    "CjUgMCBvYmoKPDwgL0Jhc2VGb250IC9IZWx2ZXRpY2EgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250ID4+CmVuZG9iago2IDAgb2JqCjw8IC9DRiA8PCAv",
    "U3RkQ0YgPDwgL0F1dGhFdmVudCAvRG9jT3BlbiAvQ0ZNIC9BRVNWMyAvTGVuZ3RoIDMyID4+ID4+IC9GaWx0ZXIgL1N0YW5kYXJkIC9MZW5ndGggMjU2IC9P",
    "IDxhNTYyM2VmNjEwYmMxMzA0NGE3YzFhZGU5OGI2Y2FkN2I1MTc2YmE3OWFlOGI5YmQzZjdhNTYwZjRjODEyNjE3ZjgzNjM3YjYwZTRhM2E5YmMwNDFhOGU2",
    "ZGQ3MzNkYjI+IC9PRSA8MGQ5MTgwOWUxNWFlNTM5YmM5NTA3ODVjYTA3YzQyYjI3YzVhYmU2NzM3NTUzMDdmODVmNTAzNDY1YWM4ZDc1NT4gL1AgLTQgL1Bl",
    "cm1zIDwyZGFmN2JhOWFmMzQ0ZWYwMzA0NzhiZGI1YzBhNTc1NT4gL1IgNiAvU3RtRiAvU3RkQ0YgL1N0ckYgL1N0ZENGIC9VIDwzNDg2NjMyNGUxMTNiN2Ni",
    "NDVhNTMyZmY5MWIyMTUzNDNkMzc5YWM1ZDNmYzk3NWYwZTY0MTg4MDBhYzFjMjdjMzA0ZWEyNjkyOTE0YTgzMDgwNTgyNjAyNDAzNWNlMzk+IC9VRSA8YTk3",
    "N2Q0NThkMDA0NGIwYjBlOTQxNWI1NTQ1YzdhYWI4YWFhNDlmMDAwMjcwYjQxMjBiODE3NWVlOTNmODZiNz4gL1YgNSA+PgplbmRvYmoKeHJlZgowIDcKMDAw",
    "MDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDE1IDAwMDAwIG4gCjAwMDAwMDAxMzAgMDAwMDAgbiAKMDAwMDAwMDE4OSAwMDAwMCBuIAowMDAwMDAwMzE3IDAw",
    "MDAwIG4gCjAwMDAwMDA0NTEgMDAwMDAgbiAKMDAwMDAwMDUyMSAwMDAwMCBuIAp0cmFpbGVyIDw8IC9Sb290IDEgMCBSIC9TaXplIDcgL0lEIFs8ZjYyYzcy",
    "ZTA4M2FkMGNiODgzYWVhYjFmMTc3NmNlZWI+PGY2MmM3MmUwODNhZDBjYjg4M2FlYWIxZjE3NzZjZWViPl0gL0VuY3J5cHQgNiAwIFIgPj4Kc3RhcnR4cmVm",
    "CjEwNjgKJSVFT0YK",
  ].join(""),
  "base64",
);
