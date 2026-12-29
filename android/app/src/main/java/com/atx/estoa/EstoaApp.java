package com.atx.estoa;

import android.app.Application;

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

    @Override
    public void onCreate() {
        super.onCreate();
        messages = DaggerMessagesComponent.builder()
                .messagesModule(new MessagesModule(this))
                .build();
        // Como no Briar: os "eager singletons" logo depois de montar
        BrambleCoreEagerSingletons.Helper.injectEagerSingletons(messages);
        BrambleAndroidEagerSingletons.Helper.injectEagerSingletons(messages);
        BriarCoreEagerSingletons.Helper.injectEagerSingletons(messages);
    }

    public MessagesComponent getMessagesComponent() {
        return messages;
    }

    @Override
    public BrambleAppComponent getBrambleAppComponent() {
        return messages;
    }
}
