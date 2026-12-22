package in.stewardmd.maikbook;

/**
 * The Rust MaiK book core (rust/maik-book, built with the "jni" feature into libmaik_book.so by
 * scripts/build-maik-book-android.sh). Plain Java with no Android imports, so test/maik-book-android-jni.test.mjs can
 * load the same class on a desktop JVM against a host build of the library.
 *
 * Every call takes the handle from {@link #open} and answers with the same JSON text as the iOS C ABI (mb_search,
 * mb_rows, mb_vec_search). Calls must not overlap on one handle: the plugin runs them all on one thread.
 */
public final class MaikBookNative {
    private MaikBookNative() {}

    private static Throwable loadError;
    static {
        try {
            System.loadLibrary("maik_book");
        } catch (Throwable t) {
            loadError = t;
        }
    }

    /** null when the library loaded, else why it did not (for example no build for this phone's CPU). */
    public static String loadError() {
        return loadError == null ? null : String.valueOf(loadError.getMessage());
    }

    /** Memory-maps the index (.mbx) and the book (.jsonl). Throws IOException with the reason. */
    public static native long open(String mbx, String book) throws java.io.IOException;

    /** {"hits":[[score,row],...]} or {"error":...} */
    public static native String search(long handle, String req);

    /** ids "[1,2]" -> {"rows":["<json line>",...]} or {"error":...} */
    public static native String rows(long handle, String ids);

    /** Maps the meaning-search vectors. null on success, else the error text. */
    public static native String openVec(long handle, String path, int dims);

    /** {"q":[...],"k":n,"scale":s} -> {"hits":[[cosine,row],...]} or {"error":...} */
    public static native String vecSearch(long handle, String req);

    public static native long openMulti(String pairsJson) throws java.io.IOException;
    public static native String searchMulti(long handle, String req);
    public static native void closeMulti(long handle);

    /** Unmaps everything. 0 is ignored. */
    public static native void close(long handle);
}
