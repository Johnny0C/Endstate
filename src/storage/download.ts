// Hands bytes to the browser as a download. Nothing leaves the computer: the file is made here and
// saved by the browser, wherever it saves downloads (decision 63: no File System Access).

export function downloadBytes(bytes: Uint8Array<ArrayBuffer>, fileName: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers start the download after the click returns; let them read the blob first.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
