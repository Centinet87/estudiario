package cl.estudioautodidacta.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.regex.Pattern;

/**
 * Serves the PDFs bundled in www/biblioteca straight from the APK, so the phone's PDF reader can open them without a copy.
 * They are stored uncompressed (noCompress 'pdf' in build.gradle), which openFd needs.
 */
public class PdfAssetProvider extends ContentProvider {
    /** Matches android:authorities="${applicationId}.biblioteca" in AndroidManifest.xml. */
    static String authority(Context context) {
        return context.getPackageName() + ".biblioteca";
    }
    private static final Pattern SAFE_PATH = Pattern.compile("^biblioteca/\\d+\\.pdf$");
    private static final String ASSET_ROOT = "public/";

    /** content://<authority>/biblioteca/12.pdf → biblioteca/12.pdf, or an error for anything else. */
    private static String assetPath(Uri uri) throws FileNotFoundException {
        String path = uri.getPath() == null ? "" : uri.getPath().replaceFirst("^/", "");
        if (!SAFE_PATH.matcher(path).matches()) throw new FileNotFoundException("Not a bundled PDF: " + path);
        return path;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public AssetFileDescriptor openAssetFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read only");
        try {
            return getContext().getAssets().openFd(ASSET_ROOT + assetPath(uri));
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
    }

    @Override
    public String getType(Uri uri) {
        return "application/pdf";
    }

    /** Name and size, which most PDF readers ask for before opening. */
    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        String name = uri.getQueryParameter("name");
        long size = -1;
        try (AssetFileDescriptor fd = getContext().getAssets().openFd(ASSET_ROOT + assetPath(uri))) {
            size = fd.getLength();
        } catch (IOException e) {
            return null;
        }
        MatrixCursor cursor = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        cursor.addRow(new Object[] { (name == null || name.isEmpty() ? "documento" : name) + ".pdf", size });
        return cursor;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("Read only");
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read only");
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read only");
    }
}
