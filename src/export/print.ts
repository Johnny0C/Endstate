// Printing goes through the PDF (decision 68, stage 8.5): the PDF opens in a new tab, in the
// browser's own viewer, and is printed from there at "Actual size". The tab is opened at the click
// itself, before the PDF is made: opened later, a browser may block it as a pop-up. If no tab opens,
// the PDF is downloaded instead. Browser printing of the app page itself is not offered (decision 8).
import { t } from '../i18n/t';
import { downloadBytes } from '../storage/download';

/** How long the PDF stays readable in its tab's address (reloading the tab needs it). */
const KEEP_MS = 30 * 60_000;

export interface PrintTab {
  /** Shows the PDF in the tab, or downloads it when there is no tab. */
  show(bytes: Uint8Array<ArrayBuffer>, fileName: string): 'opened' | 'downloaded';
  /** Closes the tab when the PDF could not be made. */
  cancel(): void;
}

/** Opens the tab for a print now (in the click), with a line of text until the PDF is there. */
export function startPrintTab(
  open: (url: string, target: string) => Window | null = (u, target) => window.open(u, target),
  download = downloadBytes,
): PrintTab {
  const tab = open('', '_blank');
  if (tab) {
    try {
      tab.document.title = t('print.making');
      tab.document.body.textContent = t('print.making');
    } catch {
      // Another browser's blank page may not be ours to write: it stays blank until the PDF is there.
    }
  }
  return {
    show(bytes, fileName) {
      if (tab && !tab.closed) {
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
        return 'opened';
      }
      download(bytes, fileName, 'application/pdf');
      return 'downloaded';
    },
    cancel() {
      if (tab && !tab.closed) tab.close();
    },
  };
}
