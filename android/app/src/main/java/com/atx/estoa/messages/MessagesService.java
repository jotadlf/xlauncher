package com.atx.estoa.messages;

import android.app.Notification;
import android.app.PendingIntent;
import android.text.TextUtils;

import com.atx.estoa.CrashLog;

import java.util.List;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;


/**
 * Mantém o núcleo do Briar (banco + Tor) ligado com o Estoa em segundo
 * plano, como o BriarService do app Briar.
 */
public class MessagesService extends Service {

    private static final int ID = 77;
    static final String ACTION_UPDATE = "com.atx.estoa.messages.UPDATE";
    static final String ACTION_STOP_SHARING = "com.atx.estoa.messages.STOP_SHARING";
    private boolean started = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        MessagesEngine e = MessagesEngine.get(this);
        if (intent != null && ACTION_STOP_SHARING.equals(intent.getAction())) {
            e.stopAllSharing();
        }
        List<String> sharing = e.sharingNames();
        Notification n;
        if (sharing.isEmpty()) {
            n = new NotificationCompat.Builder(this, MessagesEngine.CHANNEL_SERVICE)
                    .setSmallIcon(android.R.drawable.stat_notify_chat)
                    .setContentTitle("Chat Seguro ligado")
                    .setContentText("Recebendo pelo Tor")
                    .setOngoing(true)
                    .setPriority(NotificationCompat.PRIORITY_MIN)
                    .setContentIntent(e.openApp())
                    .build();
        } else {
            // Aviso fixo enquanto a localização estiver indo para alguém
            PendingIntent stop = PendingIntent.getService(this, 1,
                    new Intent(this, MessagesService.class).setAction(ACTION_STOP_SHARING),
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            n = new NotificationCompat.Builder(this, MessagesEngine.CHANNEL_LOC)
                    .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                    .setContentTitle("Compartilhando sua localização")
                    // Sem nomes: o histórico de notificações do Android guarda o texto
                    .setContentText(sharing.size() == 1 ? "Com 1 contato · a cada 30 min"
                            : "Com " + sharing.size() + " contatos · a cada 30 min")
                    .setOngoing(true)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setContentIntent(e.openApp())
                    .addAction(0, "Parar", stop)
                    .build();
        }
        int type = 0;
        if (Build.VERSION.SDK_INT >= 34) type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
        if (!sharing.isEmpty() && Build.VERSION.SDK_INT >= 29 && e.locationPermission())
            type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
        try {
            if (Build.VERSION.SDK_INT >= 29 && type != 0) startForeground(ID, n, type);
            else startForeground(ID, n);
        } catch (Throwable t) {
            // O Android pode recusar o tipo localização (ex.: Estoa fora da tela)
            CrashLog.log("Serviço: tipo localização recusado: " + t);
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ID, n);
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
