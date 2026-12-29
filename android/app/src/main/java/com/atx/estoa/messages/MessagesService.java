package com.atx.estoa.messages;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

import com.atx.estoa.R;

/**
 * Mantém o núcleo do Briar (banco + Tor) ligado com o Estoa em segundo
 * plano, como o BriarService do app Briar.
 */
public class MessagesService extends Service {

    private static final int ID = 77;
    private boolean started = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        MessagesEngine e = MessagesEngine.get(this);
        Notification n = new NotificationCompat.Builder(this, MessagesEngine.CHANNEL_SERVICE)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Mensagens ligadas")
                .setContentText("Recebendo pelo Tor")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setContentIntent(e.openApp())
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(ID, n);
        }
        if (!started) {
            started = true;
            new Thread(e::runLifecycle, "estoa-briar-start").start();
        }
        // Depois de o sistema matar o processo, a senha é pedida de novo.
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
