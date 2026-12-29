package com.atx.estoa;

import android.app.Application;
import android.util.Log;

import com.atx.estoa.messages.DaggerMessagesComponent;
import com.atx.estoa.messages.MessagesComponent;
import com.atx.estoa.messages.MessagesModule;

import org.briarproject.bramble.BrambleAndroidEagerSingletons;
import org.briarproject.bramble.BrambleAppComponent;
import org.briarproject.bramble.BrambleApplication;
import org.briarproject.bramble.BrambleCoreEagerSingletons;
import org.briarproject.briar.BriarCoreEagerSingletons;

/**
 * Aplicação do Estoa. Monta o núcleo do Briar (Mensagens) uma vez por
 * processo. Montar não liga nada: o Tor e o banco só abrem quando a
 * pessoa entra nas Mensagens com a senha.
 */
public class EstoaApp extends Application implements BrambleApplication {

    private MessagesComponent messages;
    private String messagesError;

    @Override
    public void onCreate() {
        super.onCreate();
        CrashLog.install(this);
        // O núcleo do Briar escreve no logcat (contatos, conexões). Só avisos e erros,
        // como no app Briar de verdade.
        java.util.logging.Logger.getLogger("").setLevel(java.util.logging.Level.WARNING);
        // Se o núcleo das Mensagens falhar, o launcher continua funcionando.
        try {
            MessagesComponent c = DaggerMessagesComponent.builder()
                    .messagesModule(new MessagesModule(this))
                    .build();
            // Como no Briar: os "eager singletons" logo depois de montar
            BrambleCoreEagerSingletons.Helper.injectEagerSingletons(c);
            BrambleAndroidEagerSingletons.Helper.injectEagerSingletons(c);
            BriarCoreEagerSingletons.Helper.injectEagerSingletons(c);
            messages = c;
        } catch (Throwable t) {
            messagesError = t.toString();
            CrashLog.saveCrash("Núcleo das Mensagens não montou\n" + CrashLog.stack(t));
            Log.e("Estoa", "Mensagens indisponíveis", t);
        }
    }

    public String getMessagesError() {
        return messagesError;
    }

    public MessagesComponent getMessagesComponent() {
        return messages;
    }

    @Override
    public BrambleAppComponent getBrambleAppComponent() {
        return messages;
    }
}
