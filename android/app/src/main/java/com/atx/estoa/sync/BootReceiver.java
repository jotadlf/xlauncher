package com.atx.estoa.sync;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Liga a sincronização quando o celular liga (ou o app atualiza), se ela estava ligada. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        if (SyncEngine.enabled(c) && SyncEngine.binary(c).exists()) {
            try {
                SyncService.start(c);
            } catch (Exception ignored) {
                // Android pode recusar em casos raros; abre ao abrir o Estoa.
            }
        }
    }
}
