package android.print;

import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;

import java.io.File;

/**
 * Writes a WebView's PrintDocumentAdapter straight to a PDF file, with no print dialog.
 * It lives in package android.print because PrintDocumentAdapter.LayoutResultCallback and WriteResultCallback
 * have no public constructor (the usual, long-standing way to drive an adapter from app code).
 * Used by VisionOcrPlugin.htmlToPdf (FASTUP 3.4: the phone's own print engine, the fallback when the Rust PDF
 * maker cannot make a document).
 */
public final class SmdPdfWriter {
    public interface Done {
        void ok(File file);
        void fail(String message);
    }

    private SmdPdfWriter() {}

    public static void write(final PrintDocumentAdapter adapter, final File out, final Done done) {
        // A4; page margins come from the document's own CSS (@page { margin: 12mm }), as on iOS.
        final PrintAttributes attrs = new PrintAttributes.Builder()
                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 600, 600))
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .build();
        adapter.onStart();
        adapter.onLayout(null, attrs, new CancellationSignal(), new PrintDocumentAdapter.LayoutResultCallback() {
            @Override
            public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
                final ParcelFileDescriptor fd;
                try {
                    fd = ParcelFileDescriptor.open(out, ParcelFileDescriptor.MODE_CREATE
                            | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_READ_WRITE);
                } catch (Exception e) {
                    adapter.onFinish();
                    done.fail("open: " + e.getMessage());
                    return;
                }
                adapter.onWrite(new PageRange[]{PageRange.ALL_PAGES}, fd, new CancellationSignal(),
                        new PrintDocumentAdapter.WriteResultCallback() {
                            @Override
                            public void onWriteFinished(PageRange[] pages) {
                                try { fd.close(); } catch (Exception ignored) {}
                                adapter.onFinish();
                                done.ok(out);
                            }

                            @Override
                            public void onWriteFailed(CharSequence error) {
                                try { fd.close(); } catch (Exception ignored) {}
                                adapter.onFinish();
                                done.fail("write: " + error);
                            }

                            @Override
                            public void onWriteCancelled() {
                                try { fd.close(); } catch (Exception ignored) {}
                                adapter.onFinish();
                                done.fail("write cancelled");
                            }
                        });
            }

            @Override
            public void onLayoutFailed(CharSequence error) {
                adapter.onFinish();
                done.fail("layout: " + error);
            }

            @Override
            public void onLayoutCancelled() {
                adapter.onFinish();
                done.fail("layout cancelled");
            }
        }, null);
    }
}
