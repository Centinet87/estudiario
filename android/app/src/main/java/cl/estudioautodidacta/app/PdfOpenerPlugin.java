package cl.estudioautodidacta.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens a bundled PDF (www/biblioteca/<n>.pdf) in the phone's PDF reader. */
@CapacitorPlugin(name = "PdfOpener")
public class PdfOpenerPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String path = call.getString("path", "");
        if (!path.matches("^biblioteca/\\d+\\.pdf$")) {
            call.reject("Ese PDF no viene con la app.");
            return;
        }
        Uri uri = new Uri.Builder().scheme("content").authority(PdfAssetProvider.authority(getContext())).path(path)
            .appendQueryParameter("name", call.getString("name", "documento")).build();
        Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(Intent.createChooser(view, "Abrir PDF con"));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No hay una app para leer PDF en este teléfono.");
        }
    }
}
