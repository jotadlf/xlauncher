package com.atx.estoa;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.atx.estoa.launcher.LauncherPlugin;
import com.atx.estoa.sync.SyncPlugin;
import com.atx.estoa.library.LibraryPlugin;
import com.atx.estoa.maps.MapsPlugin;
import com.atx.estoa.messages.MessagesPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LauncherPlugin.class);
        registerPlugin(SyncPlugin.class);
        registerPlugin(LibraryPlugin.class);
        registerPlugin(MapsPlugin.class);
        registerPlugin(MessagesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Botão Início apertado com o Estoa já aberto: avisa a interface para voltar ao começo. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.hasCategory(Intent.CATEGORY_HOME) && getBridge() != null) {
            getBridge().triggerWindowJSEvent("estoahome");
        }
    }
}
