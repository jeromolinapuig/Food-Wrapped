package es.burgerwrapped.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

@CapacitorPlugin(name = "PhotoLocation", permissions = {
    @Permission(alias = "mediaLocation", strings = { Manifest.permission.ACCESS_MEDIA_LOCATION })
})
public class PhotoLocationPlugin extends Plugin {
    private static final long MAX_BYTES = 50L * 1024 * 1024;

    private boolean hasLocationAccess() {
        return Build.VERSION.SDK_INT < 29 || getPermissionState("mediaLocation") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void checkPhotoAccess(PluginCall call) {
        resolveAccess(call);
    }

    @PluginMethod
    public void requestPhotoAccess(PluginCall call) {
        if (hasLocationAccess()) {
            resolveAccess(call);
        } else {
            requestPermissionForAlias("mediaLocation", call, "accessResult");
        }
    }

    @PermissionCallback
    private void accessResult(PluginCall call) {
        if (call != null) resolveAccess(call);
    }

    private void resolveAccess(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasLocationAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void pickPhoto(PluginCall call) {
        // Only access the single image explicitly selected by the user. No library-wide read permission.
        boolean document = Boolean.TRUE.equals(call.getBoolean("document"));
        Intent intent = new Intent(document ? Intent.ACTION_OPEN_DOCUMENT : Intent.ACTION_GET_CONTENT);
        intent.setType(document ? "*/*" : "image/*");
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(call, intent, "photoPicked");
        } catch (RuntimeException error) {
            call.reject("Photo picker unavailable");
        }
    }

    @ActivityCallback
    private void photoPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        execute(() -> copySelectedPhoto(call, uri));
    }

    private File cacheFolder() {
        return new File(getContext().getCacheDir(), "selected-photo-location");
    }

    private void copySelectedPhoto(PluginCall call, Uri uri) {
        File temporary = null;
        try {
            ContentResolver resolver = getContext().getContentResolver();
            String mimeType = resolver.getType(uri);
            String name = "photo";
            try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0);
            } catch (RuntimeException ignored) {
                // Some providers do not expose the original file name.
            }
            if (mimeType != null && !mimeType.startsWith("image/") && !mimeType.equals("application/octet-stream")) {
                throw new IOException("Not an image");
            }
            File folder = cacheFolder();
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Cache unavailable");
            // Remove abandoned selections from previous app sessions.
            File[] oldFiles = folder.listFiles();
            if (oldFiles != null) {
                for (File old : oldFiles) {
                    if (old.isFile() && old.lastModified() < System.currentTimeMillis() - 3600000L) old.delete();
                }
            }
            temporary = File.createTempFile("photo-", ".tmp", folder);
            try (InputStream input = openSelectedImage(resolver, uri, Boolean.TRUE.equals(call.getBoolean("original")));
                 FileOutputStream output = new FileOutputStream(temporary)) {
                if (input == null) throw new IOException("Image unavailable");
                byte[] buffer = new byte[65536];
                long total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > MAX_BYTES) throw new IOException("Image too large");
                    output.write(buffer, 0, count);
                }
            }
            JSObject response = new JSObject();
            response.put("uri", Uri.fromFile(temporary).toString());
            response.put("cachePath", "selected-photo-location/" + temporary.getName());
            response.put("name", new File(name).getName());
            response.put("mimeType", mimeType == null ? "" : mimeType);
            call.resolve(response);
        } catch (IOException | RuntimeException error) {
            if (temporary != null) temporary.delete();
            call.reject("Could not read selected photo");
        }
    }

    private InputStream openSelectedImage(ContentResolver resolver, Uri uri, boolean original) throws IOException {
        if (original && Build.VERSION.SDK_INT >= 29 && hasLocationAccess()) {
            try {
                InputStream stream = resolver.openInputStream(MediaStore.setRequireOriginal(uri));
                if (stream != null) return stream;
            } catch (IOException | RuntimeException ignored) {
                // Not every picker/cloud provider supports requireOriginal. Try its normal stream.
            }
        }
        return resolver.openInputStream(uri);
    }
}
