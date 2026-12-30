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
        // Sem print, gravação e miniatura nos Recentes: opção (ligada por padrão); o Chat Seguro sempre.
        Privacy.apply(this);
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

    /**
     * Bateria: com o Estoa fora da tela (tela apagada ou outro app na frente) a
     * interface não precisa rodar. O Capacitor não pausa o WebView sozinho, então
     * os relógios do JavaScript (consultas a cada 1 a 5 s) seguiam rodando com a
     * tela apagada. Tudo que precisa rodar em segundo plano (Syncthing, Tor e
     * Briar, notificações, localização compartilhada) é nativo e não para.
     */
    @Override
    public void onResume() {
        super.onResume();
        com.atx.estoa.energy.Energy.applyFrameRate(this);
    }

    @Override
    public void onStart() {
        super.onStart();
        // Voltou ao Estoa: se ficou fora mais de 1 min, o Bunker pede a senha de novo
        try {
            if (((EstoaApp) getApplication()).getMessagesComponent() != null)
                com.atx.estoa.messages.MessagesEngine.get(this).onBack();
        } catch (Throwable t) {
            CrashLog.log("Trava ao voltar: " + t);
        }
        WebView w = getBridge() != null ? getBridge().getWebView() : null;
        if (w != null) {
            w.onResume();
            w.resumeTimers();
        }
    }

    @Override
    public void onStop() {
        try {
            if (((EstoaApp) getApplication()).getMessagesComponent() != null)
                com.atx.estoa.messages.MessagesEngine.get(this).onLeave();
        } catch (Throwable t) {
            CrashLog.log("Trava ao sair: " + t);
        }
        WebView w = getBridge() != null ? getBridge().getWebView() : null;
        if (w != null) {
            w.pauseTimers();
            w.onPause();
        }
        super.onStop();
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
