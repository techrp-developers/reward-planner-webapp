// Safe download filename for a service invoice PDF.
//
// The server's Content-Disposition name is used when the browser can read it (the backend must
// list Content-Disposition in Access-Control-Expose-Headers for that). Otherwise, or when the
// name is unusable, a fallback built from the order reference is used.

const MAX_NAME_LENGTH = 120;

/** Removes paths, control and reserved characters, and makes sure the name ends in ".pdf". */
export function safePdfFilename(name: string | undefined | null): string | null {
  if (typeof name !== 'string') return null;
  let clean = name.split(/[\\/]/).pop() ?? '';
  clean = clean
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Needs a real name, not just an extension (".pdf") or dots.
  if (!/[\p{L}\p{N}]/u.test(clean.replace(/\.pdf$/i, ''))) return null;
  clean = clean.replace(/^[.\s]+|[.\s]+$/g, '');
  if (!/\.pdf$/i.test(clean)) clean = `${clean}.pdf`;
  if (clean.length > MAX_NAME_LENGTH) clean = `${clean.slice(0, MAX_NAME_LENGTH - 4).trim()}.pdf`;
  return clean;
}

/** Reads the filename from a Content-Disposition header (RFC 6266: filename* wins over filename). */
export function filenameFromContentDisposition(header: string | undefined | null): string | null {
  if (typeof header !== 'string' || !header.trim()) return null;
  const extended = header.match(/filename\*\s*=\s*([^;]+)/i);
  if (extended) {
    const value = extended[1].trim().replace(/^"(.*)"$/, '$1');
    const encoded = value.match(/^[\w!#$%&+^`{}~-]+'[^']*'(.+)$/)?.[1];
    if (encoded) {
      try {
        const decoded = safePdfFilename(decodeURIComponent(encoded));
        if (decoded) return decoded;
      } catch { /* malformed encoding: fall back to the plain filename */ }
    }
  }
  const plain = header.match(/(?:^|;)\s*filename\s*=\s*("((?:\\.|[^"\\])*)"|[^;]+)/i);
  if (!plain) return null;
  const value = plain[2] !== undefined ? plain[2].replace(/\\(.)/g, '$1') : plain[1].trim();
  return safePdfFilename(value);
}

export function fallbackInvoiceFilename(reference: string | number | undefined | null) {
  const id = String(reference ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return id ? `service-invoice-${id}.pdf` : 'service-invoice.pdf';
}

export function invoiceFilename(contentDisposition: string | undefined | null, reference: string | number | undefined | null) {
  return filenameFromContentDisposition(contentDisposition) ?? fallbackInvoiceFilename(reference);
}
