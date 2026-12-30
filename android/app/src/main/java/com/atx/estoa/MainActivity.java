package com.atx.estoa;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.atx.estoa.launcher.LauncherPlugin;
import com.atx.estoa.sync.SyncPlugin;
import com.atx.estoa.library.LibraryPlugin;
import com.atx.estoa.maps.MapsPlugin;
import com.atx.estoa.messages.MessagesPlugin;
import com.atx.estoa.stock.StockPlugin;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LauncherPlugin.class);
        registerPlugin(SyncPlugin.class);
        registerPlugin(LibraryPlugin.class);
        registerPlugin(MapsPlugin.class);
        registerPlugin(MessagesPlugin.class);
        registerPlugin(StockPlugin.class);
        registerPlugin(com.atx.estoa.routing.RoutesPlugin.class);
        // Sem print, sem gravação de tela e sem miniatura nos Recentes, no Estoa inteiro.
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Se o motor da tela (WebView) cair, registra e recarrega em vez de ficar preto.
        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    CrashLog.saveCrash("A tela (WebView) caiu. crash=" + detail.didCrash()
                            + " prioridade=" + detail.rendererPriorityAtExit());
                    runOnUiThread(() -> recreate());
                    return true;
                }
            });
        }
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
