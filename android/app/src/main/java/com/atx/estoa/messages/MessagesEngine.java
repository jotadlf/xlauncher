package com.atx.estoa.messages;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.Intent;
import android.os.Build;
import android.util.Base64;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.atx.estoa.CrashLog;
import com.atx.estoa.EstoaApp;
import com.atx.estoa.MainActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.briarproject.bramble.api.Consumer;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;

import org.briarproject.bramble.api.FormatException;
import org.briarproject.bramble.api.db.DbException;
import org.briarproject.bramble.api.db.NoSuchMessageException;
import org.briarproject.briar.api.attachment.Attachment;
import org.briarproject.briar.api.attachment.AttachmentHeader;
import org.briarproject.briar.api.attachment.MediaConstants;
import org.briarproject.briar.api.messaging.event.AttachmentReceivedEvent;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import javax.annotation.Nullable;
import org.briarproject.bramble.api.UnsupportedVersionException;
import org.briarproject.bramble.api.contact.Contact;
import org.briarproject.bramble.api.contact.ContactId;
import org.briarproject.bramble.api.contact.PendingContact;
import org.briarproject.bramble.api.contact.PendingContactId;
import org.briarproject.bramble.api.contact.PendingContactState;
import org.briarproject.bramble.api.contact.event.ContactAddedEvent;
import org.briarproject.bramble.api.contact.event.ContactRemovedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactAddedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactRemovedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactStateChangedEvent;
import org.briarproject.bramble.api.crypto.DecryptionException;
import org.briarproject.bramble.api.crypto.DecryptionResult;
import org.briarproject.bramble.api.crypto.SecretKey;
import org.briarproject.bramble.api.db.ContactExistsException;
import org.briarproject.bramble.api.db.PendingContactExistsException;
import org.briarproject.bramble.api.event.Event;
import org.briarproject.bramble.api.event.EventListener;
import org.briarproject.bramble.api.lifecycle.LifecycleManager.LifecycleState;
import org.briarproject.bramble.api.lifecycle.LifecycleManager.StartResult;
import org.briarproject.bramble.api.mailbox.MailboxPairingState;
import org.briarproject.bramble.api.mailbox.MailboxPairingTask;
import org.briarproject.bramble.api.mailbox.MailboxStatus;
import org.briarproject.bramble.api.mailbox.event.OwnMailboxConnectionStatusEvent;
import org.briarproject.bramble.api.plugin.LanTcpConstants;
import org.briarproject.bramble.api.plugin.Plugin;
import org.briarproject.bramble.api.plugin.TorConstants;
import org.briarproject.bramble.api.settings.Settings;
import org.briarproject.bramble.api.plugin.event.ContactConnectedEvent;
import org.briarproject.bramble.api.plugin.event.ContactDisconnectedEvent;
import org.briarproject.bramble.api.plugin.event.TransportStateEvent;
import org.briarproject.bramble.api.sync.GroupId;
import org.briarproject.bramble.api.sync.MessageId;
import org.briarproject.bramble.api.sync.event.MessagesAckedEvent;
import org.briarproject.bramble.api.sync.event.MessagesSentEvent;
import org.briarproject.bramble.api.Pair;
import org.briarproject.briar.api.client.MessageTracker.GroupCount;
import org.briarproject.briar.api.conversation.ConversationMessageHeader;
import org.briarproject.briar.api.conversation.event.ConversationMessageReceivedEvent;
import org.briarproject.briar.api.messaging.PrivateMessage;
import org.briarproject.briar.api.messaging.PrivateMessageFormat;
import org.briarproject.briar.api.messaging.PrivateMessageHeader;

import org.briarproject.bramble.api.identity.Author;
import org.briarproject.bramble.api.identity.LocalAuthor;
import org.briarproject.bramble.api.sync.Group;
import org.briarproject.briar.api.avatar.event.AvatarUpdatedEvent;
import org.briarproject.briar.api.conversation.ConversationRequest;
import org.briarproject.briar.api.conversation.ConversationResponse;
import org.briarproject.briar.api.identity.AuthorInfo;
import org.briarproject.briar.api.privategroup.GroupMember;
import org.briarproject.briar.api.privategroup.GroupMessage;
import org.briarproject.briar.api.privategroup.GroupMessageHeader;
import org.briarproject.briar.api.privategroup.JoinMessageHeader;
import org.briarproject.briar.api.privategroup.PrivateGroup;
import org.briarproject.briar.api.privategroup.event.GroupDissolvedEvent;
import org.briarproject.briar.api.privategroup.event.GroupInvitationRequestReceivedEvent;
import org.briarproject.briar.api.privategroup.event.GroupInvitationResponseReceivedEvent;
import org.briarproject.briar.api.privategroup.event.GroupMessageAddedEvent;
import org.briarproject.briar.api.privategroup.event.ContactRelationshipRevealedEvent;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationItem;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationRequest;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationResponse;
import org.briarproject.bramble.api.sync.ClientId;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static java.util.Collections.emptyList;
import static org.briarproject.briar.api.messaging.PrivateMessageFormat.TEXT_IMAGES;
import static org.briarproject.briar.api.messaging.PrivateMessageFormat.TEXT_ONLY;

/**
 * Ponte entre a tela do Estoa e o núcleo do Briar. Tudo que mexe no banco
 * roda numa thread própria. Nada sai do aparelho além do que o próprio
 * protocolo do Briar manda (pelo Tor ou pelo Wi-Fi local).
 */
public final class MessagesEngine implements EventListener {

	public interface Listener {
		void onChanged(String what, JSObject data);
	}

	public interface Result<T> {
		T run() throws Exception;
	}

	public interface Callback<T> {
		void done(T value, String error);
	}

	static final String CHANNEL_MSG = "estoa_messages";
	static final String CHANNEL_SERVICE = "estoa_messages_service";
	static final String CHANNEL_LOC = "estoa_location";
	static final String CHANNEL_PLACE = "estoa_locais";

	private static MessagesEngine instance;

	public static synchronized MessagesEngine get(Context ctx) {
		if (instance == null) instance = new MessagesEngine(ctx.getApplicationContext());
		return instance;
	}

	private final Context app;
	private final MessagesComponent c;
	// Mais de uma thread: uma leitura lenta não segura o envio
	private final ExecutorService worker = Executors.newFixedThreadPool(3);
	private volatile Listener listener;
	private volatile boolean starting = false;
	private volatile String error = null;
	/** Conversa aberta na tela: não notifica mensagens dela. */
	private volatile int openContact = -1;
	private volatile String openGroup = null;
	private MailboxPairingTask pairing;
	private final Consumer<MailboxPairingState> pairingObserver = this::onPairing;

	final LocationShare location;
	final OneInvite oneInvite;

	private MessagesEngine(Context app) {
		this.app = app;
		this.c = ((EstoaApp) app).getMessagesComponent();
		this.location = new LocationShare(app, this, c.taskScheduler());
		this.oneInvite = new OneInvite(c, new OneInvite.Host() {
			@Override
			public void addFromInvite(String link, String name) throws Exception {
				addInvited(link, name);
			}

			@Override
			public String myLink() throws Exception {
				return c.contactManager().getHandshakeLink();
			}

			@Override
			public String myName() {
				try {
					return c.identityManager().getLocalAuthor().getName();
				} catch (Throwable t) {
					return "";
				}
			}

			@Override
			public void inviteChanged(@Nullable String used) {
				JSObject d = new JSObject();
				if (used != null) d.put("used", used);
				changed("invite", d);
				changed("contacts");
			}
		});
		c.eventBus().addListener(this);
		createChannels();
	}

	public void setListener(Listener l) {
		listener = l;
	}

	public void setOpenGroup(@Nullable String g) {
		openGroup = g;
	}

	public void setOpenContact(int id) {
		openContact = id;
		if (id >= 0) {
			NotificationManager nm = app.getSystemService(NotificationManager.class);
			if (nm != null) nm.cancel(1000 + id);
		}
	}

	public <T> void async(Result<T> r, Callback<T> cb) {
		worker.execute(() -> {
			T v;
			try {
				v = r.run();
			} catch (Throwable e) {
				// Throwable, não só Exception: um Error aqui derrubava o app inteiro
				CrashLog.log("Mensagens: " + CrashLog.stack(e));
				cb.done(null, e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
				return;
			}
			try {
				cb.done(v, null);
			} catch (Throwable e) {
				CrashLog.log("Mensagens (resposta): " + CrashLog.stack(e));
			}
		});
	}

	// ---------- Conta e ligar ----------

	/** no_account | locked | starting | running | error */
	public String state() {
		LifecycleState s = c.lifecycleManager().getLifecycleState();
		if (s == LifecycleState.RUNNING) return uiLocked ? "locked" : "running";
		if (error != null) return "error";
		if (starting || s.isAfter(LifecycleState.CREATED)) return "starting";
		return c.accountManager().accountExists() ? "locked" : "no_account";
	}

	public JSObject status() {
		checkRelock();
		JSObject o = new JSObject();
		long w = waitMs();
		if (w > 0) o.put("waitMs", w);
		o.put("state", state());
		o.put("error", error);
		o.put("lifecycle", c.lifecycleManager().getLifecycleState().name());
		if ("running".equals(state())) {
			o.put("tor", pluginState(TorConstants.ID));
			Plugin tp = c.pluginManager().getPlugin(TorConstants.ID);
			if (tp != null && tp.getState() == Plugin.State.DISABLED) o.put("torReasons", tp.getReasonsDisabled());
			o.put("wifi", pluginState(LanTcpConstants.ID));
		}
		return o;
	}

	private String pluginState(org.briarproject.bramble.api.plugin.TransportId id) {
		Plugin p = c.pluginManager().getPlugin(id);
		return p == null ? "NONE" : p.getState().name();
	}

	public void createAccount(String name, String password) throws Exception {
		if (c.accountManager().accountExists()) throw new Exception("Perfil já existe");
		String bad = EstoaRules.passwordProblem(password);
		if (bad != null) throw new Exception(bad);
		String n = EstoaRules.cleanName(name);
		if (n.isEmpty()) throw new Exception("Escreva um nome");
		if (!c.accountManager().createAccount(n, password))
			throw new Exception("Não deu para criar o perfil");
		startService();
	}

	private android.content.SharedPreferences lockPrefs() {
		return app.getSharedPreferences("estoa_lock", Context.MODE_PRIVATE);
	}

	/** Quanto falta (ms) para poder tentar a senha de novo. */
	public long waitMs() {
		android.content.SharedPreferences p = lockPrefs();
		long until = p.getLong("fail_at", 0) + EstoaRules.lockoutMs(p.getInt("fails", 0));
		long now = System.currentTimeMillis();
		// Relógio voltado para trás não encurta a espera
		if (now < p.getLong("fail_at", 0)) return EstoaRules.lockoutMs(p.getInt("fails", 0));
		return Math.max(0, until - now);
	}

	public synchronized void signIn(String password) throws Exception {
		long wait = waitMs();
		if (wait > 0) throw new Exception("Muitas tentativas. Espere " + waitText(wait) + " e tente de novo.");
		try {
			c.accountManager().signIn(password);
		} catch (DecryptionException e) {
			if (e.getDecryptionResult() == DecryptionResult.INVALID_PASSWORD) {
				android.content.SharedPreferences p = lockPrefs();
				int fails = p.getInt("fails", 0) + 1;
				p.edit().putInt("fails", fails).putLong("fail_at", System.currentTimeMillis()).commit();
				long next = EstoaRules.lockoutMs(fails);
				throw new Exception(next > 0 ? "Senha errada. Próxima tentativa em " + waitText(next) + "." : "Senha errada");
			}
			throw new Exception("Não deu para abrir: " + e.getDecryptionResult());
		}
		lockPrefs().edit().remove("fails").remove("fail_at").commit();
		if (c.lifecycleManager().getLifecycleState() == LifecycleState.RUNNING) {
			// Bunker trancado ao voltar: a senha conferiu, as Mensagens já estavam ligadas
			uiLocked = false;
			changed("state");
			return;
		}
		startService();
	}

	// ---------- Trava ao sair do Estoa (opcional, desligada) ----------
	//
	// A regra dele é a senha a cada 24 h e a cada reinício do celular (31/12: "a
	// senha do app está sendo solicitada toda hora"). Pedir de novo depois de 1 min
	// fora do Estoa fica só como opção nos Ajustes, desligada. A chave nova
	// (relock_leave2) ignora o "ligado" que a 0.2.0 deixava por padrão.

	static final long LEAVE_MS = 60_000L;
	private volatile boolean uiLocked = false;
	private volatile long leftAt = 0;

	public boolean relockOnLeave() {
		return lockPrefs().getBoolean("relock_leave2", false);
	}

	public void setRelockOnLeave(boolean v) {
		lockPrefs().edit().putBoolean("relock_leave2", v).remove("relock_leave").commit();
	}

	public void onLeave() {
		leftAt = android.os.SystemClock.elapsedRealtime();
	}

	public void onBack() {
		long t = leftAt;
		leftAt = 0;
		if (t == 0 || !relockOnLeave()) return;
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) return;
		if (android.os.SystemClock.elapsedRealtime() - t < LEAVE_MS) return;
		uiLocked = true;
		lockedRevealed = false;
		CrashLog.log("Bunker trancado ao voltar ao Estoa");
		changed("state");
	}

	private static String waitText(long ms) {
		long s = (ms + 999) / 1000;
		if (s < 60) return s + " s";
		long m = (s + 59) / 60;
		return m < 60 ? m + " min" : "1 h";
	}

	/** Pedido dele: a senha é pedida de novo a cada 24 h (e sempre que o celular reinicia). */
	static final long RELOCK_MS = 24L * 3600_000L;
	private volatile long unlockedAt = 0;

	private void scheduleRelock() {
		unlockedAt = android.os.SystemClock.elapsedRealtime();
		c.taskScheduler().schedule(this::checkRelock, worker, RELOCK_MS + 1000, java.util.concurrent.TimeUnit.MILLISECONDS);
	}

	/** Passou de 24 h desde a senha: tranca (o processo reinicia e pede a senha). */
	void checkRelock() {
		long t = unlockedAt;
		if (t == 0 || android.os.SystemClock.elapsedRealtime() - t < RELOCK_MS) return;
		CrashLog.log("Mensagens: 24 h desde a senha, trancando");
		NotificationManager nm = app.getSystemService(NotificationManager.class);
		try {
			if (nm != null) nm.notify(4, new NotificationCompat.Builder(app, CHANNEL_SERVICE)
					.setSmallIcon(android.R.drawable.ic_lock_lock)
					.setContentTitle("Estoa trancado")
					.setContentText("Digite a senha para abrir de novo")
					.setContentIntent(openApp())
					.setAutoCancel(true)
					.build());
		} catch (Throwable ignored) {
		}
		shutdown();
	}

	/**
	 * Botão de pânico. Destrói primeiro a chave (o que estiver no banco fica
	 * ilegível na hora, mesmo se alguém recuperar os blocos apagados), depois
	 * apaga o perfil e o que as Mensagens guardam fora do banco.
	 * everything = apaga todos os dados do Estoa (mapas, livros, arquivos, Estoque).
	 */
	public void panic(boolean everything) {
		CrashLog.log("Pânico");
		try { oneInvite.shutdown(); } catch (Throwable ignored) { }
		try {
			location.stopAllQuietly();
		} catch (Throwable ignored) {
		}
		// 1. a chave presa ao chip do celular: sem ela o arquivo da chave do banco não abre
		EstoaKeyStrengthener.destroy();
		// papel de parede do Chat Seguro tirado da galeria
		deleteTree(new java.io.File(new java.io.File(app.getFilesDir(), "papel"), "chat.jpg"));
		deleteTree(new java.io.File(new java.io.File(app.getFilesDir(), "papel"), "chat-vidro.jpg"));
		// 2. o arquivo com a chave do banco e o banco
		try {
			c.accountManager().deleteAccount();
		} catch (Throwable t) {
			CrashLog.log("Pânico: perfil: " + t);
		}
		// 3. o que fica fora do banco
		for (String name : new String[]{"estoa_edits", "estoa_location", "estoa_groups", "estoa_meta", "estoa_lock"}) {
			app.getSharedPreferences(name, Context.MODE_PRIVATE).edit().clear().commit();
			app.deleteSharedPreferences(name);
		}
		lockedCache = null;
		lockedRevealed = false;
		deleteTree(new java.io.File(app.getCacheDir(), "estoa-fotos"));
		deleteTree(app.getDir("briar_mailbox", Context.MODE_PRIVATE));
		NotificationManager nm = app.getSystemService(NotificationManager.class);
		if (nm != null) nm.cancelAll();
		CrashLog.clearAll();
		// Pedido dele: no fim, a tela de desinstalar do Android (um toque em OK)
		openUninstall(app);
		if (everything) {
			android.app.ActivityManager am = app.getSystemService(android.app.ActivityManager.class);
			if (am != null && am.clearApplicationUserData()) return; // o Android fecha o app
		}
		android.os.Process.killProcess(android.os.Process.myPid());
	}

	/** Abre a confirmação de desinstalar o Estoa e dá um tempo para ela subir antes de fechar o app. */
	static void openUninstall(Context ctx) {
		try {
			Intent del = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + ctx.getPackageName()))
					.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
			ctx.startActivity(del);
			Thread.sleep(1200);
		} catch (Throwable t) {
			CrashLog.log("Pânico: tela de desinstalar: " + t);
		}
	}

	static void deleteTree(java.io.File f) {
		if (f == null || !f.exists()) return;
		java.io.File[] kids = f.listFiles();
		if (kids != null) for (java.io.File k : kids) deleteTree(k);
		//noinspection ResultOfMethodCallIgnored
		f.delete();
	}

	private void startService() {
		error = null;
		starting = true;
		changed("state");
		ContextCompat.startForegroundService(app, new Intent(app, MessagesService.class));
	}

	/** Chamado pelo serviço, numa thread própria. */
	void runLifecycle() {
		SecretKey key = c.accountManager().getDatabaseKey();
		if (key == null) {
			starting = false;
			changed("state");
			return;
		}
		StartResult r = c.lifecycleManager().startServices(key);
		if (r == StartResult.SUCCESS || r == StartResult.ALREADY_RUNNING) {
			try {
				c.lifecycleManager().waitForStartup();
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
			if (c.lifecycleManager().getLifecycleState() == LifecycleState.RUNNING) {
				scheduleRelock();
				sealOldPrefs();
				applyTorPower();
				location.resume();
			}
		} else {
			error = "Falha ao ligar: " + r.name();
		}
		starting = false;
		changed("state");
	}

	// ---------- Bateria: quando o Tor fica de pé ----------
	//
	// Enquanto o Tor está ligado, o núcleo do Briar segura o celular acordado
	// (trava de energia parcial), para ninguém ficar sem receber. É o maior gasto
	// de bateria do Estoa. As duas opções são as mesmas do app Briar
	// (Configurações > Conexões): com o Tor em pausa, o Wi-Fi local segue, e o
	// que os contatos mandarem pela internet espera no celular deles até o Tor voltar.

	private SharedPreferences powerPrefs() {
		return app.getSharedPreferences("estoa.energia", Context.MODE_PRIVATE);
	}

	/** { mobile: usar dados móveis, onlyCharging: só na tomada, charging: está na tomada agora } */
	public JSObject torPower() {
		SharedPreferences p = powerPrefs();
		JSObject o = new JSObject();
		o.put("mobile", p.getBoolean("torMobile", TorConstants.DEFAULT_PREF_TOR_MOBILE));
		o.put("onlyCharging", p.getBoolean("torOnlyCharging", TorConstants.DEFAULT_PREF_TOR_ONLY_WHEN_CHARGING));
		Intent b = app.registerReceiver(null, new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED));
		o.put("charging", b != null && b.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0);
		return o;
	}

	public void setTorPower(@Nullable Boolean mobile, @Nullable Boolean onlyCharging) {
		SharedPreferences.Editor e = powerPrefs().edit();
		if (mobile != null) e.putBoolean("torMobile", mobile);
		if (onlyCharging != null) e.putBoolean("torOnlyCharging", onlyCharging);
		e.apply();
		worker.execute(this::applyTorPower);
	}

	/** Grava nas configurações do Briar; o Tor se ajusta sozinho (SettingsUpdatedEvent). */
	private void applyTorPower() {
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) return;
		SharedPreferences p = powerPrefs();
		Settings s = new Settings();
		s.putBoolean(TorConstants.PREF_TOR_MOBILE, p.getBoolean("torMobile", TorConstants.DEFAULT_PREF_TOR_MOBILE));
		s.putBoolean(TorConstants.PREF_TOR_ONLY_WHEN_CHARGING,
				p.getBoolean("torOnlyCharging", TorConstants.DEFAULT_PREF_TOR_ONLY_WHEN_CHARGING));
		try {
			c.settingsManager().mergeSettings(s, TorConstants.ID.getString());
		} catch (Throwable t) {
			CrashLog.log("Bateria: não gravei a opção do Tor: " + t);
		}
		changed("state");
	}

	/** Desliga tudo. O Briar não religa no mesmo processo, então o Estoa reinicia. */
	public void shutdown() {
		lockedRevealed = false;
		try { oneInvite.shutdown(); } catch (Throwable ignored) { }
		worker.execute(() -> {
			app.stopService(new Intent(app, MessagesService.class));
			c.lifecycleManager().stopServices();
			try {
				c.lifecycleManager().waitForShutdown();
			} catch (InterruptedException ignored) {
			}
			android.os.Process.killProcess(android.os.Process.myPid());
		});
	}

	// ---------- Perfil e contatos ----------

	public JSObject profile() throws Exception {
		JSObject o = new JSObject();
		o.put("name", c.identityManager().getLocalAuthor().getName());
		o.put("link", c.contactManager().getHandshakeLink());
		AttachmentHeader a = c.transactionManager().transactionWithResult(true,
				txn -> c.avatarManager().getMyAvatarHeader(txn));
		if (a != null) o.put("avatar", att(a));
		return o;
	}

	public JSObject contacts() throws Exception {
		JSArray list = new JSArray();
		List<Contact> all = new ArrayList<>(c.contactManager().getContacts());
		List<JSObject> rows = new ArrayList<>();
		for (Contact ct : all) {
			// Conversa trancada só sai daqui depois do código secreto na busca
			if (!lockedRevealed && isLockedChat("c:" + ct.getId().getInt())) continue;
			GroupCount gc = c.conversationManager().getGroupCount(ct.getId());
			JSObject o = new JSObject();
			o.put("id", ct.getId().getInt());
			o.put("name", ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName());
			o.put("realName", ct.getAuthor().getName());
			o.put("connected", c.connectionRegistry().isConnected(ct.getId()));
			o.put("unread", gc.getUnreadCount());
			o.put("count", gc.getMsgCount());
			o.put("last", gc.getLatestMsgTime());
			o.put("sharing", location.isSharing(ct.getId().getInt()));
			if (isLockedChat("c:" + ct.getId().getInt())) o.put("locked", true);
			if (location.isSharing(ct.getId().getInt())) {
				if (location.sentAt() > 0) o.put("sentAt", location.sentAt());
				if (location.problem() != null) o.put("shareProblem", location.problem());
			}
			try {
				AttachmentHeader av = c.transactionManager().transactionWithResult(true,
						txn -> c.avatarManager().getAvatarHeader(txn, ct));
				if (av != null) o.put("avatar", att(av));
			} catch (Throwable t) {
				CrashLog.log("Foto do contato: " + t);
			}
			org.json.JSONObject loc = location.lastFrom(ct.getId().getInt());
			if (loc != null) o.put("loc", JSObject.fromJSONObject(loc));
			rows.add(o);
		}
		Collections.sort(rows, (a, b) -> Long.compare(b.optLong("last"), a.optLong("last")));
		for (JSObject o : rows) list.put(o);

		JSArray pending = new JSArray();
		Collection<Pair<PendingContact, PendingContactState>> ps = c.contactManager().getPendingContacts();
		for (Pair<PendingContact, PendingContactState> p : ps) {
			JSObject o = new JSObject();
			o.put("id", Base64.encodeToString(p.getFirst().getId().getBytes(), Base64.NO_WRAP | Base64.URL_SAFE));
			o.put("alias", p.getFirst().getAlias());
			o.put("state", p.getSecond().name());
			o.put("time", p.getFirst().getTimestamp());
			String inv = oneInvite.stateFor(o.getString("id"));
			if (inv != null) o.put("invite", inv);
			pending.put(o);
		}
		JSObject r = new JSObject();
		r.put("contacts", list);
		r.put("pending", pending);
		return r;
	}

	/** O QR do convite único que vale agora (o meu). */
	public JSObject invite() throws Exception {
		return JSObject.fromJSONObject(oneInvite.current());
	}

	/** Quem leu o meu convite único: o código já conferiu. Se já é contato, tudo bem. */
	private void addInvited(String link, String name) throws Exception {
		String a = EstoaRules.cleanName(name);
		if (a.length() > 50) a = a.substring(0, 50);
		if (a.isEmpty()) a = "Contato";
		if (link == null || !link.trim().toLowerCase().startsWith("briar://")) throw new Exception("Link inválido");
		try {
			addContact(link, a);
		} catch (Exception e) {
			String m = e.getMessage();
			if ("Essa pessoa já é contato".equals(m) || "Esse link já está esperando".equals(m)) return;
			throw e;
		}
		changed("contacts");
	}

	public void addContact(String link, String alias) throws Exception {
		String own = c.contactManager().getHandshakeLink();
		OneInvite.Parsed inv = null;
		if (OneInvite.isInvite(link)) {
			inv = OneInvite.parse(link);
			link = inv.link;
		}
		if (link.trim().equals(own)) throw new Exception("Esse é o seu próprio link");
		try {
			String a = EstoaRules.cleanName(alias);
			if (a.isEmpty()) throw new Exception("Dê um nome");
			PendingContact pc;
			try {
				pc = c.contactManager().addPendingContact(link.trim(), a);
			} catch (PendingContactExistsException e) {
				if (inv == null) throw e;
				pc = e.getPendingContact(); // leu de novo: manda de volta de novo
			}
			if (inv != null) {
				String key = Base64.encodeToString(pc.getId().getBytes(), Base64.NO_WRAP | Base64.URL_SAFE);
				oneInvite.sendBack(inv, key);
			}
		} catch (UnsupportedVersionException e) {
			throw new Exception("Link de uma versão que o Estoa não conhece");
		} catch (FormatException e) {
			throw new Exception("Link inválido");
		} catch (GeneralSecurityException e) {
			throw new Exception("Link inválido (chave)");
		} catch (ContactExistsException e) {
			throw new Exception("Essa pessoa já é contato");
		} catch (PendingContactExistsException e) {
			throw new Exception("Esse link já está esperando");
		}
	}

	public void removePending(String id) throws Exception {
		oneInvite.forget(id);
		byte[] b = Base64.decode(id, Base64.NO_WRAP | Base64.URL_SAFE);
		c.contactManager().removePendingContact(new PendingContactId(b));
	}

	/** Apaga o histórico da conversa só neste celular; o contato continua. */
	public JSObject clearChat(int id) throws Exception {
		ContactId cid = new ContactId(id);
		org.briarproject.briar.api.conversation.DeletionResult r = c.conversationManager().deleteAllMessages(cid);
		android.content.SharedPreferences p = app.getSharedPreferences("estoa_location", Context.MODE_PRIVATE);
		p.edit().remove("msg_in_" + id).remove("msg_out_" + id).apply();
		forgetEdits(id);
		CrashLog.log("Mensagens: conversa apagada, tudo=" + r.allDeleted());
		JSObject o = new JSObject();
		o.put("all", r.allDeleted());
		changed("contacts");
		return o;
	}

	public void removeContact(int id) throws Exception {
		location.forget(id);
		forgetEdits(id);
		c.contactManager().removeContact(new ContactId(id));
	}

	public void renameContact(int id, String alias) throws Exception {
		String a = alias == null ? null : EstoaRules.cleanName(alias);
		if (a != null && a.isEmpty()) a = null;
		c.contactManager().setContactAlias(new ContactId(id), a);
	}

	// ---------- Conversa ----------

	public JSObject messages(int id) throws Exception {
		ContactId cid = new ContactId(id);
		List<ConversationMessageHeader> hs = new ArrayList<>(c.conversationManager().getMessageHeaders(cid));
		Collections.sort(hs, (a, b) -> Long.compare(a.getTimestamp(), b.getTimestamp()));
		JSArray list = new JSArray();
		android.content.SharedPreferences ed = editPrefs();
		List<MessageId> gone = new ArrayList<>();
		for (ConversationMessageHeader h : hs) {
			try {
				JSObject o = header(h);
				// Localização, pedidos de grupo e de apagar/editar não aparecem na conversa
				if (EstoaRules.isControlText(o.optString("text", null))) continue;
				String mid = o.getString("id");
				if (!h.isLocal() && ed.getBoolean("d_" + id + "_" + mid, false)) {
					gone.add(h.getId());
					ed.edit().remove("d_" + id + "_" + mid).apply();
					continue;
				}
				// Edição minha só vale em mensagem minha; a do contato, só na dele
				String edited;
				if (h.isLocal()) edited = open("o_" + id + "_" + mid, ed.getString("o_" + id + "_" + mid, null));
				else {
					edited = open("e_" + id + "_" + mid, ed.getString("e_" + id + "_" + mid, null));
					if (edited == null) edited = open("pe_" + id + "_" + mid, ed.getString("pe_" + id + "_" + mid, null));
				}
				if (edited != null && o.optString("kind").equals("text")) {
					o.put("text", edited);
					o.put("edited", true);
				}
				list.put(o);
			} catch (Throwable t) {
				CrashLog.log("Mensagem que não abriu: " + CrashLog.stack(t));
				JSObject o = new JSObject();
				o.put("id", Base64.encodeToString(h.getId().getBytes(), Base64.NO_WRAP | Base64.URL_SAFE));
				o.put("time", h.getTimestamp());
				o.put("local", h.isLocal());
				o.put("sent", h.isSent());
				o.put("seen", h.isSeen());
				o.put("kind", "other");
				list.put(o);
			}
		}
		if (!gone.isEmpty()) {
			try {
				c.conversationManager().deleteMessages(cid, gone);
			} catch (Throwable t) {
				CrashLog.log("Mensagens: apagar pendente: " + t);
			}
		}
		JSObject r = new JSObject();
		r.put("messages", list);
		return r;
	}

	private JSObject header(ConversationMessageHeader h) throws Exception {
		{
			JSObject o = new JSObject();
			o.put("id", Base64.encodeToString(h.getId().getBytes(), Base64.NO_WRAP | Base64.URL_SAFE));
			o.put("time", h.getTimestamp());
			o.put("local", h.isLocal());
			o.put("sent", h.isSent());
			o.put("seen", h.isSeen());
			if (h instanceof PrivateMessageHeader) {
				PrivateMessageHeader p = (PrivateMessageHeader) h;
				o.put("kind", "text");
				o.put("text", p.hasText() ? c.messagingManager().getMessageText(h.getId()) : null);
				o.put("attachments", p.getAttachmentHeaders().size());
				JSArray imgs = new JSArray();
				for (AttachmentHeader a : p.getAttachmentHeaders()) {
					JSObject x = new JSObject();
					x.put("g", b64(a.getGroupId().getBytes()));
					x.put("id", b64(a.getMessageId().getBytes()));
					x.put("type", a.getContentType());
					imgs.put(x);
				}
				o.put("images", imgs);
			} else if (h instanceof GroupInvitationRequest) {
				GroupInvitationRequest r = (GroupInvitationRequest) h;
				o.put("kind", "groupInvite");
				o.put("groupName", r.getName());
				o.put("group", b64(r.getNameable().getId().getBytes()));
				o.put("session", b64(r.getSessionId().getBytes()));
				o.put("answered", r.wasAnswered());
				o.put("text", r.getText());
			} else if (h instanceof GroupInvitationResponse) {
				o.put("kind", "groupAnswer");
				o.put("accepted", ((ConversationResponse) h).wasAccepted());
			} else {
				o.put("kind", "other");
			}
			if (!h.isLocal() && !h.isRead())
				c.conversationManager().setReadFlag(h.getGroupId(), h.getId(), true);
			return o;
		}
	}

	public void send(int id, String text) throws Exception {
		sendWith(id, text, emptyList());
	}

	private MessageId sendWith(int id, @Nullable String text, List<AttachmentHeader> headers) throws Exception {
		// Imagem sem texto chega com text == null: nada de text.length() aqui
		CrashLog.log("Mensagens: enviando para o contato " + id + " (" + (text == null ? 0 : text.length())
				+ " letras, " + headers.size() + " imagem(ns))");
		ContactId cid = new ContactId(id);
		Contact ct = c.contactManager().getContact(cid);
		GroupId g = c.messagingManager().getContactGroup(ct).getId();
		return c.transactionManager().transactionWithResult(false, txn -> {
			PrivateMessageFormat f = c.messagingManager().getContactMessageFormat(txn, cid);
			long ts = c.conversationManager().getTimestampForOutgoingMessage(txn, cid);
			PrivateMessage m;
			try {
				if (f == TEXT_ONLY) {
					if (!headers.isEmpty() || text == null)
						throw new DbException(new FormatException());
					m = c.privateMessageFactory().createLegacyPrivateMessage(g, ts, text);
				} else if (f == TEXT_IMAGES) {
					m = c.privateMessageFactory().createPrivateMessage(g, ts, text, headers);
				} else {
					long timer = c.autoDeleteManager().getAutoDeleteTimer(txn, cid, ts);
					m = c.privateMessageFactory().createPrivateMessage(g, ts, text, headers, timer);
				}
			} catch (FormatException e) {
				throw new AssertionError(e);
			}
			c.messagingManager().addLocalMessage(txn, m);
			return m.getMessage().getId();
		});
	}

	// ---------- Localização ----------

	/** Manda a posição (ou o aviso de parada) como mensagem do Briar e apaga a anterior. */
	void sendLocationText(int id, String text) throws Exception {
		MessageId m = sendWith(id, text, emptyList());
		keepOnlyLatestLocation(new ContactId(id), "out", m);
	}

	private final Object locLock = new Object();

	/** Só a última posição de cada lado fica no banco; as antigas são apagadas. */
	private void keepOnlyLatestLocation(ContactId cid, String side, MessageId latest) {
		android.content.SharedPreferences p = app.getSharedPreferences("estoa_location", Context.MODE_PRIVATE);
		String key = "msg_" + side + "_" + cid.getInt();
		synchronized (locLock) {
			String old = open(key, p.getString(key, null));
			p.edit().putString(key, seal(key, b64(latest.getBytes()))).apply();
			if (old == null) return;
			try {
				c.conversationManager().deleteMessages(cid, Collections.singletonList(new MessageId(unb64(old))));
			} catch (Throwable t) {
				CrashLog.log("Localização: não apagou a anterior: " + t);
			}
		}
	}

	public void startSharing(int id) throws Exception {
		Contact ct = c.contactManager().getContact(new ContactId(id));
		location.rememberName(id, ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName());
		location.start(id);
		changed("contacts");
	}

	/** Para o teste: busca a posição e manda agora, sem esperar os 30 min. */
	public void sendLocationNow() {
		location.now();
	}

	public void stopSharing(int id) {
		location.stop(id, true);
		changed("contacts");
	}

	public void stopAllSharing() {
		location.stopAll();
		changed("contacts");
	}

	/** Nomes de com quem estou compartilhando, para a notificação (sem ler o banco). */
	public List<String> sharingNames() {
		return location.names();
	}

	public boolean locationPermission() {
		return location.hasPermission();
	}

	// ---------- Imagens (anexos do próprio Briar) ----------

	/**
	 * Manda uma foto como o app Briar: reduz até caber no limite (~32 KB), gira pela
	 * orientação da câmera e grava de novo em JPEG. Gravar de novo tira os
	 * metadados da foto (local GPS, aparelho, data).
	 */
	public void sendImage(int id, Uri uri, @Nullable String text) throws Exception {
		ContactId cid = new ContactId(id);
		Contact ct = c.contactManager().getContact(cid);
		PrivateMessageFormat f = c.transactionManager().transactionWithResult(true,
				txn -> c.messagingManager().getContactMessageFormat(txn, cid));
		if (f == TEXT_ONLY) throw new Exception("Esse contato usa uma versão do Briar sem imagens");
		byte[] jpeg = compress(uri);
		CrashLog.log("Mensagens: imagem de " + (jpeg.length / 1024) + " KB para o contato " + id);
		GroupId g = c.messagingManager().getContactGroup(ct).getId();
		AttachmentHeader h = c.messagingManager().addLocalAttachment(g,
				c.clock().currentTimeMillis(), "image/jpeg", new ByteArrayInputStream(jpeg));
		String t = text == null || text.trim().isEmpty() ? null : text.trim();
		try {
			sendWith(id, t, Collections.singletonList(h));
		} catch (Exception e) {
			c.messagingManager().removeAttachment(h);
			throw e;
		}
	}

	private byte[] compress(Uri uri) throws Exception {
		return compress(uri, false, new int[]{1000, 800, 640, 480, 360, 240});
	}

	/** square = recorta o centro em quadrado (foto de perfil). */
	private byte[] compress(Uri uri, boolean square, int[] dims) throws Exception {
		BitmapFactory.Options bounds = new BitmapFactory.Options();
		bounds.inJustDecodeBounds = true;
		try (InputStream in = app.getContentResolver().openInputStream(uri)) {
			BitmapFactory.decodeStream(in, null, bounds);
		}
		if (bounds.outWidth <= 0) throw new Exception("Não é uma imagem");
		// O Briar aceita no máximo ~32 KB por imagem (igual ao app Briar):
		// começa em 1000 px e vai baixando qualidade e tamanho até caber.
		int first = 1000, sample = 1;
		while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= first) sample *= 2;
		BitmapFactory.Options o = new BitmapFactory.Options();
		o.inSampleSize = sample;
		Bitmap b;
		try (InputStream in = app.getContentResolver().openInputStream(uri)) {
			b = BitmapFactory.decodeStream(in, null, o);
		}
		if (b == null) throw new Exception("Não deu para abrir a imagem");
		int rot = 0;
		try (InputStream in = app.getContentResolver().openInputStream(uri)) {
			int or = new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
			rot = or == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : or == ExifInterface.ORIENTATION_ROTATE_180 ? 180
					: or == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
		} catch (Exception ignored) {
		}
		int limit = MediaConstants.MAX_IMAGE_SIZE;
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		int sx = 0, sy = 0, sw = b.getWidth(), sh = b.getHeight();
		if (square) {
			int side = Math.min(sw, sh);
			sx = (sw - side) / 2;
			sy = (sh - side) / 2;
			sw = side;
			sh = side;
		}
		for (int dim : dims) {
			float scale = Math.min(1f, (float) dim / Math.max(sw, sh));
			Matrix m = new Matrix();
			m.postScale(scale, scale);
			if (rot != 0) m.postRotate(rot);
			Bitmap out = Bitmap.createBitmap(b, sx, sy, sw, sh, m, true);
			for (int q = 80; q >= 10; q -= 10) {
				bytes.reset();
				out.compress(Bitmap.CompressFormat.JPEG, q, bytes);
				if (bytes.size() <= limit) {
					CrashLog.log("Imagem: " + out.getWidth() + "x" + out.getHeight() + " q" + q + " " + bytes.size() + " bytes");
					if (out != b) out.recycle();
					b.recycle();
					return bytes.toByteArray();
				}
			}
			if (out != b) out.recycle();
		}
		b.recycle();
		throw new Exception("Não deu para reduzir a imagem");
	}

	private static JSObject att(AttachmentHeader a) {
		JSObject x = new JSObject();
		x.put("g", b64(a.getGroupId().getBytes()));
		x.put("id", b64(a.getMessageId().getBytes()));
		x.put("type", a.getContentType());
		return x;
	}

	// ---------- Foto de perfil (avatar do próprio Briar) ----------

	/** Recorta em quadrado, reduz e manda para todos os contatos pelo Briar. */
	public JSObject setAvatar(Uri uri) throws Exception {
		byte[] jpeg = compress(uri, true, new int[]{512, 400, 320, 256, 192, 128});
		CrashLog.log("Foto de perfil: " + (jpeg.length / 1024) + " KB");
		AttachmentHeader a = c.avatarManager().addAvatar("image/jpeg", new ByteArrayInputStream(jpeg));
		changed("profile");
		JSObject o = new JSObject();
		o.put("avatar", att(a));
		return o;
	}

	// ---------- Grupos (grupos privados do Briar) ----------

	private String authorName(Author a, @Nullable AuthorInfo info) {
		if (info != null && info.getAlias() != null) return info.getAlias();
		return a.getName();
	}

	public JSObject groups() throws Exception {
		worker.execute(this::processPendingJoins);
		JSArray list = new JSArray();
		List<JSObject> rows = new ArrayList<>();
		LocalAuthor me = c.identityManager().getLocalAuthor();
		for (PrivateGroup g : c.privateGroupManager().getPrivateGroups()) {
			if (!lockedRevealed && isLockedChat("g:" + b64(g.getId().getBytes()))) continue;
			GroupCount gc = c.privateGroupManager().getGroupCount(g.getId());
			JSObject o = new JSObject();
			o.put("id", b64(g.getId().getBytes()));
			o.put("name", g.getName());
			o.put("creator", g.getCreator().getName());
			o.put("mine", g.getCreator().getId().equals(me.getId()));
			o.put("dissolved", c.privateGroupManager().isDissolved(g.getId()));
			if (isLockedChat("g:" + b64(g.getId().getBytes()))) o.put("locked", true);
			o.put("unread", gc.getUnreadCount());
			o.put("count", gc.getMsgCount());
			o.put("last", gc.getLatestMsgTime());
			rows.add(o);
		}
		Collections.sort(rows, (a, b) -> Long.compare(b.optLong("last"), a.optLong("last")));
		for (JSObject o : rows) list.put(o);
		JSArray inv = new JSArray();
		for (GroupInvitationItem i : c.groupInvitationManager().getInvitations()) {
			JSObject o = new JSObject();
			o.put("group", b64(i.getId().getBytes()));
			o.put("name", i.getName());
			o.put("contactId", i.getCreator().getId().getInt());
			o.put("from", i.getCreator().getAlias() != null ? i.getCreator().getAlias()
					: i.getCreator().getAuthor().getName());
			inv.put(o);
		}
		JSObject r = new JSObject();
		r.put("groups", list);
		r.put("invitations", inv);
		return r;
	}

	/** Cria o grupo (eu sou o criador) e já convida os contatos escolhidos. */
	public JSObject createGroup(String name, List<Integer> contacts) throws Exception {
		String n = name == null ? "" : name.trim();
		if (n.isEmpty()) throw new Exception("Dê um nome ao grupo");
		if (n.length() > 100) n = n.substring(0, 100);
		LocalAuthor me = c.identityManager().getLocalAuthor();
		PrivateGroup g = c.privateGroupFactory().createPrivateGroup(n, me);
		GroupMessage join = c.groupMessageFactory().createJoinMessage(g.getId(), c.clock().currentTimeMillis(), me);
		c.privateGroupManager().addPrivateGroup(g, join, true);
		CrashLog.log("Grupo criado (" + contacts.size() + " convite(s))");
		changed("groups");
		if (!contacts.isEmpty()) invite(b64(g.getId().getBytes()), contacts);
		JSObject o = new JSObject();
		o.put("id", b64(g.getId().getBytes()));
		return o;
	}

	/** Só quem criou o grupo convida (regra do Briar). */
	public void invite(String groupId, List<Integer> contacts) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		LocalAuthor me = c.identityManager().getLocalAuthor();
		int ok = 0;
		String lastErr = null;
		for (Integer id : contacts) {
			ContactId cid = new ContactId(id);
			try {
				Contact ct = c.contactManager().getContact(cid);
				long[] ts = new long[2];
				// Transação de escrita: o timer de apagar sozinho grava no banco.
				// (Na 0.1.88-0.1.93 era só leitura, o Briar recusava e o convite nunca saía.)
				c.transactionManager().transaction(false, txn -> {
					ts[0] = c.conversationManager().getTimestampForOutgoingMessage(txn, cid);
					ts[1] = c.autoDeleteManager().getAutoDeleteTimer(txn, cid, ts[0]);
				});
				CrashLog.log("Convite de grupo: assinando para o contato " + id);
				byte[] sig = c.groupInvitationFactory().signInvitation(ct, g, ts[0], me.getPrivateKey());
				c.groupInvitationManager().sendInvitation(g, cid, null, ts[0], sig, ts[1]);
				CrashLog.log("Convite de grupo: guardado para sair ao contato " + id);
				ok++;
			} catch (Throwable e) {
				lastErr = e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage());
				CrashLog.log("Convite de grupo para o contato " + id + " não saiu: " + CrashLog.stack(e));
			}
		}
		changed("contacts");
		if (ok == 0 && lastErr != null) throw new Exception("O convite não saiu (" + lastErr + ")");
	}

	/** Contatos que ainda podem ser convidados para o grupo. */
	public JSObject invitable(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		JSArray list = new JSArray();
		for (Contact ct : c.contactManager().getContacts()) {
			org.briarproject.briar.api.sharing.SharingManager.SharingStatus st =
					c.groupInvitationManager().getSharingStatus(ct, g);
			JSObject o = new JSObject();
			o.put("id", ct.getId().getInt());
			o.put("name", ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName());
			o.put("status", st.name());
			list.put(o);
		}
		JSObject r = new JSObject();
		r.put("contacts", list);
		return r;
	}

	public void answerInvite(int contactId, String groupId, boolean accept) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = null;
		for (GroupInvitationItem i : c.groupInvitationManager().getInvitations())
			if (i.getId().equals(g)) pg = i.getShareable();
		if (pg == null) throw new Exception("Esse convite não está mais valendo");
		c.groupInvitationManager().respondToInvitation(new ContactId(contactId), pg, accept);
		changed("groups");
		changed("contacts");
	}

	public JSObject groupMessages(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = c.privateGroupManager().getPrivateGroup(g);
		List<GroupMessageHeader> hs = new ArrayList<>(c.privateGroupManager().getHeaders(g));
		Collections.sort(hs, (a, b) -> Long.compare(a.getTimestamp(), b.getTimestamp()));
		JSArray list = new JSArray();
		for (GroupMessageHeader h : hs) {
			JSObject o = new JSObject();
			o.put("id", b64(h.getId().getBytes()));
			o.put("time", h.getTimestamp());
			boolean mine = h.getAuthorInfo().getStatus() == AuthorInfo.Status.OURSELVES;
			o.put("local", mine);
			o.put("author", authorName(h.getAuthor(), h.getAuthorInfo()));
			o.put("authorId", b64(h.getAuthor().getId().getBytes()));
			if (h.getAuthorInfo().getAvatarHeader() != null) o.put("avatar", att(h.getAuthorInfo().getAvatarHeader()));
			if (h instanceof JoinMessageHeader) {
				o.put("kind", "join");
				o.put("initial", ((JoinMessageHeader) h).isInitial());
			} else {
				o.put("kind", "text");
				try {
					o.put("text", c.privateGroupManager().getMessageText(h.getId()));
				} catch (Throwable t) {
					o.put("text", "");
				}
			}
			if (!h.isRead()) c.privateGroupManager().setReadFlag(g, h.getId(), true);
			list.put(o);
		}
		JSArray members = new JSArray();
		for (GroupMember m : c.privateGroupManager().getMembers(g)) {
			JSObject o = new JSObject();
			o.put("name", authorName(m.getAuthor(), m.getAuthorInfo()));
			o.put("creator", m.isCreator());
			o.put("me", m.getAuthorInfo().getStatus() == AuthorInfo.Status.OURSELVES);
			o.put("contact", m.getAuthorInfo().getStatus().isContact());
			if (m.getAuthorInfo().getAvatarHeader() != null) o.put("avatar", att(m.getAuthorInfo().getAvatarHeader()));
			members.put(o);
		}
		LocalAuthor me = c.identityManager().getLocalAuthor();
		JSObject r = new JSObject();
		r.put("messages", list);
		r.put("members", members);
		r.put("name", pg.getName());
		r.put("mine", pg.getCreator().getId().equals(me.getId()));
		r.put("dissolved", c.privateGroupManager().isDissolved(g));
		return r;
	}

	public void sendGroup(String groupId, String text) throws Exception {
		String t = text == null ? "" : text.trim();
		if (t.isEmpty()) return;
		GroupId g = new GroupId(unb64(groupId));
		if (c.privateGroupManager().isDissolved(g)) throw new Exception("O grupo foi encerrado por quem criou");
		LocalAuthor me = c.identityManager().getLocalAuthor();
		MessageId prev = c.privateGroupManager().getPreviousMsgId(g);
		GroupCount gc = c.privateGroupManager().getGroupCount(g);
		long ts = Math.max(c.clock().currentTimeMillis(), gc.getLatestMsgTime() + 1);
		GroupMessage m = c.groupMessageFactory().createGroupMessage(g, ts, null, me, t, prev);
		c.privateGroupManager().addLocalMessage(m);
	}

	/** Sai do grupo. Se eu criei, o grupo se encerra para todos (regra do Briar). */
	public void leaveGroup(String groupId) throws Exception {
		c.privateGroupManager().removePrivateGroup(new GroupId(unb64(groupId)));
		changed("groups");
	}


	// ---------- Entrar em grupo por QR ou link (como os contatos) ----------

	/** Marca da mensagem escondida que pede a entrada no grupo. */
	static final String JOIN_MARK = EstoaRules.JOIN_MARK;
	static final String GROUP_CODE = "estoa-grupo:";

	static boolean isJoinText(@Nullable String t) {
		return t != null && t.startsWith(JOIN_MARK);
	}

	private android.content.SharedPreferences groupPrefs() {
		return app.getSharedPreferences("estoa_groups", Context.MODE_PRIVATE);
	}

	/**
	 * O código do QR/link do grupo: meu link de contato + o grupo + um segredo.
	 * Só quem tem o segredo consegue o convite automático.
	 */
	public JSObject groupLink(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = c.privateGroupManager().getPrivateGroup(g);
		LocalAuthor me = c.identityManager().getLocalAuthor();
		if (!pg.getCreator().getId().equals(me.getId())) throw new Exception("Só quem criou o grupo pode convidar");
		android.content.SharedPreferences p = groupPrefs();
		String secret = open("secret_" + groupId, p.getString("secret_" + groupId, null));
		if (secret == null) {
			byte[] b = new byte[16];
			new java.security.SecureRandom().nextBytes(b);
			secret = b64(b);
			p.edit().putString("secret_" + groupId, seal("secret_" + groupId, secret)).apply();
		}
		org.json.JSONObject j = new org.json.JSONObject();
		j.put("l", c.contactManager().getHandshakeLink());
		j.put("g", groupId);
		j.put("s", secret);
		j.put("n", pg.getName());
		JSObject o = new JSObject();
		o.put("code", GROUP_CODE + b64(j.toString().getBytes("UTF-8")));
		o.put("name", pg.getName());
		return o;
	}

	/** Troca o segredo: o QR/link antigo para de funcionar. */
	public void resetGroupLink(String groupId) {
		groupPrefs().edit().remove("secret_" + groupId).apply();
	}

	/**
	 * Quem leu o QR do grupo. Se já é contato de quem criou, pede a entrada na hora.
	 * Se não é, vira contato pendente (quem criou lê o QR de volta) e o pedido sai
	 * sozinho quando a conexão fechar. O convite que vier desse grupo é aceito sozinho.
	 */
	public JSObject joinGroup(String code) throws Exception {
		String t = code == null ? "" : code.trim();
		if (!t.startsWith(GROUP_CODE)) throw new Exception("Esse QR não é de um grupo do Chat Seguro");
		org.json.JSONObject j;
		try {
			j = new org.json.JSONObject(new String(unb64(t.substring(GROUP_CODE.length())), "UTF-8"));
		} catch (Exception e) {
			throw new Exception("Link de grupo inválido");
		}
		String link = j.optString("l"), gid = j.optString("g"), secret = j.optString("s");
		String name = EstoaRules.cleanName(j.optString("n", "grupo"));
		if (name.length() > 40) name = name.substring(0, 40);
		if (name.isEmpty()) name = "grupo";
		if (link.isEmpty() || gid.isEmpty() || secret.isEmpty()) throw new Exception("Link de grupo inválido");
		if (link.equals(c.contactManager().getHandshakeLink())) throw new Exception("Esse grupo é seu");
		GroupId g = new GroupId(unb64(gid));
		for (PrivateGroup pg : c.privateGroupManager().getPrivateGroups())
			if (pg.getId().equals(g)) throw new Exception("Você já está nesse grupo");
		JSObject o = new JSObject();
		o.put("name", name);
		try {
			org.briarproject.bramble.api.contact.PendingContact pc =
					c.contactManager().addPendingContact(link, EstoaRules.cleanName("Grupo " + name));
			saveAuto(gid, name, pc.getPublicKey().getEncoded());
			savePendingJoin(pc, gid, secret);
			o.put("state", "pending");
			CrashLog.log("Grupo por QR: contato pendente, pedido sai quando conectar");
		} catch (PendingContactExistsException e) {
			saveAuto(gid, name, e.getPendingContact().getPublicKey().getEncoded());
			savePendingJoin(e.getPendingContact(), gid, secret);
			o.put("state", "pending");
		} catch (ContactExistsException e) {
			Contact ct = c.contactManager().getContact(e.getRemoteAuthor().getId(), e.getLocalAuthorId());
			saveAuto(gid, name, ct.getHandshakePublicKey().getEncoded());
			sendJoinRequest(ct.getId(), gid, secret);
			o.put("state", "sent");
			o.put("contactId", ct.getId().getInt());
		} catch (FormatException | GeneralSecurityException e) {
			throw new Exception("Link de grupo inválido");
		}
		changed("contacts");
		return o;
	}

	private void savePendingJoin(org.briarproject.bramble.api.contact.PendingContact pc, String gid, String secret) {
		String k = "join_" + b64(pc.getPublicKey().getEncoded());
		groupPrefs().edit().putString(k, seal(k, gid + "." + secret)).apply();
	}

	/** Entrada sozinha só para o convite desse grupo vindo de quem é dono do QR, por 7 dias. */
	private void saveAuto(String gid, String name, byte[] ownerKey) {
		String k = "auto_" + gid;
		String v = name + "\n" + b64(ownerKey) + "\n" + System.currentTimeMillis();
		groupPrefs().edit().putString(k, seal(k, v)).apply();
	}

	private void sendJoinRequest(ContactId cid, String gid, String secret) throws Exception {
		sendWith(cid.getInt(), JOIN_MARK + "\n" + gid + "." + secret, emptyList());
		CrashLog.log("Grupo por QR: pedido de entrada mandado ao contato " + cid.getInt());
	}

	/** Contato novo: se veio de um QR de grupo, manda o pedido de entrada. */
	private void processPendingJoins() {
		android.content.SharedPreferences p = groupPrefs();
		List<String> keys = new ArrayList<>();
		for (String k : p.getAll().keySet()) if (k.startsWith("join_")) keys.add(k);
		if (keys.isEmpty()) return;
		try {
			for (Contact ct : c.contactManager().getContacts()) {
				String k = "join_" + b64(ct.getHandshakePublicKey().getEncoded());
				if (!keys.contains(k)) continue;
				String v = open(k, p.getString(k, null));
				if (v == null) continue;
				int dot = v.indexOf('.');
				if (dot < 0) continue;
				sendJoinRequest(ct.getId(), v.substring(0, dot), v.substring(dot + 1));
				p.edit().remove(k).apply();
			}
		} catch (Throwable t) {
			CrashLog.log("Grupo por QR: pedido pendente: " + t);
		}
	}

	/** Quem criou recebeu o pedido: confere o segredo e convida. */
	private void onJoinRequest(ContactId from, String text) {
		try {
			String[] js = EstoaRules.parseJoin(text);
			if (js == null) return;
			String gid = js[0], secret = js[1];
			String mine = open("secret_" + gid, groupPrefs().getString("secret_" + gid, null));
			if (mine == null || !EstoaRules.same(mine, secret)) {
				CrashLog.log("Grupo por QR: pedido com link velho ou errado, ignorado");
				return;
			}
			GroupId g = new GroupId(unb64(gid));
			if (c.privateGroupManager().isDissolved(g)) return;
			Contact ct = c.contactManager().getContact(from);
			org.briarproject.briar.api.sharing.SharingManager.SharingStatus st =
					c.groupInvitationManager().getSharingStatus(ct, g);
			if (st != org.briarproject.briar.api.sharing.SharingManager.SharingStatus.SHAREABLE) {
				CrashLog.log("Grupo por QR: contato " + from.getInt() + " já está/foi convidado (" + st + ")");
				return;
			}
			invite(gid, Collections.singletonList(from.getInt()));
			CrashLog.log("Grupo por QR: convite automático para o contato " + from.getInt());
		} catch (Throwable t) {
			CrashLog.log("Grupo por QR: " + t);
		}
	}

	/** Convite que chegou de um grupo cujo QR eu li: aceita sozinho. */
	private boolean autoAccept(ContactId from, GroupInvitationRequest r) {
		String gid = b64(r.getNameable().getId().getBytes());
		android.content.SharedPreferences p = groupPrefs();
		String k = "auto_" + gid;
		String v = open(k, p.getString(k, null));
		if (v == null) return false;
		try {
			String[] f = v.split("\n");
			Contact ct = c.contactManager().getContact(from);
			boolean owner = f.length >= 3 && f[1].equals(b64(ct.getHandshakePublicKey().getEncoded()));
			boolean fresh = f.length >= 3 && System.currentTimeMillis() - Long.parseLong(f[2]) < 7L * 24 * 3600_000L;
			if (!owner || !fresh) {
				CrashLog.log("Grupo por QR: convite de outra pessoa ou vencido, fica para a pessoa aceitar");
				if (!fresh) p.edit().remove(k).apply();
				return false;
			}
			c.groupInvitationManager().respondToInvitation(from, r.getSessionId(), true);
			p.edit().remove("auto_" + gid).apply();
			CrashLog.log("Grupo por QR: entrou sozinho no grupo");
			changed("groups");
			return true;
		} catch (Throwable t) {
			CrashLog.log("Grupo por QR: aceitar sozinho falhou: " + t);
			return false;
		}
	}


	// ---------- Apagar e editar uma mensagem (controle do próprio Estoa) ----------

	static final String DEL_MARK = EstoaRules.DEL_MARK;
	static final String EDIT_MARK = EstoaRules.EDIT_MARK;

	static boolean isControlText(@Nullable String t) {
		return EstoaRules.isControlText(t);
	}

	/** Contato removido ou conversa apagada: some tudo de edição/pendência dele. */
	private void forgetEdits(int id) {
		android.content.SharedPreferences p = editPrefs();
		android.content.SharedPreferences.Editor e = p.edit();
		for (String k : p.getAll().keySet())
			for (String pre : new String[]{"e_", "o_", "pe_", "d_"})
				if (k.startsWith(pre + id + "_")) e.remove(k);
		e.apply();
	}

	private int pendingFrom(int id) {
		int n = 0;
		for (String k : editPrefs().getAll().keySet())
			if (k.startsWith("d_" + id + "_") || k.startsWith("pe_" + id + "_")) n++;
		return n;
	}

	// ---------- Preferências cifradas (fora do banco do Briar) ----------

	/** Cifra com a chave do banco (senha + chip do celular). Com o Estoa trancado não grava nada. */
	String seal(String name, String plain) {
		SecretKey k = c.accountManager().getDatabaseKey();
		if (k == null) throw new IllegalStateException("Mensagens trancadas");
		try {
			return PrefsCrypt.seal(k.getBytes(), name, plain);
		} catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

	@Nullable
	String open(String name, @Nullable String v) {
		if (v == null) return null;
		SecretKey k = c.accountManager().getDatabaseKey();
		if (k == null) return null;
		return PrefsCrypt.open(k.getBytes(), name, v, !migrated());
	}

	private boolean migrated() {
		return app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE).getBoolean("sealed_v2", false);
	}

	/**
	 * Versões antigas gravavam sem cifra (ou na cifra v1): regrava tudo na v2, uma vez.
	 * Depois disso, valor sem cifra é ignorado (ninguém consegue plantar um).
	 */
	private void sealOldPrefs() {
		if (migrated()) return;
		try {
			sealAll(editPrefs(), "e_", "o_", "pe_");
			sealAll(groupPrefs(), "secret_", "auto_", "join_");
			sealAll(app.getSharedPreferences("estoa_location", Context.MODE_PRIVATE), "loc_", "name_", "msg_in_", "msg_out_");
			location.migrateSharing();
			app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE).edit().putBoolean("sealed_v2", true).commit();
		} catch (Throwable t) {
			CrashLog.log("Mensagens: cifrar preferências antigas: " + t);
		}
	}

	private void sealAll(android.content.SharedPreferences p, String... prefixes) {
		SecretKey key = c.accountManager().getDatabaseKey();
		if (key == null) return;
		android.content.SharedPreferences.Editor e = null;
		for (java.util.Map.Entry<String, ?> x : p.getAll().entrySet()) {
			if (!(x.getValue() instanceof String)) continue;
			String v = (String) x.getValue();
			if (PrefsCrypt.isCurrent(v)) continue;
			for (String pre : prefixes) {
				if (x.getKey().startsWith(pre)) {
					if (e == null) e = p.edit();
					String plain = PrefsCrypt.open(key.getBytes(), x.getKey(), v, true);
					// Edição minha antiga (v0.1.92-0.1.98) ficava em e_: some, sem risco
					if (plain == null) e.remove(x.getKey());
					else e.putString(x.getKey(), seal(x.getKey(), plain));
					break;
				}
			}
		}
		if (e != null) e.commit();
	}

	private android.content.SharedPreferences editPrefs() {
		return app.getSharedPreferences("estoa_edits", Context.MODE_PRIVATE);
	}

	/** Apaga só neste celular. */
	public void deleteForMe(int id, String msgId) throws Exception {
		c.conversationManager().deleteMessages(new ContactId(id), Collections.singletonList(messageId(msgId)));
		editPrefs().edit().remove("e_" + id + "_" + msgId).remove("o_" + id + "_" + msgId)
				.remove("pe_" + id + "_" + msgId).apply();
	}

	/** Apaga aqui e pede para o Estoa da outra pessoa apagar também. */
	public void deleteForAll(int id, String msgId) throws Exception {
		requireMine(id, msgId);
		sendWith(id, DEL_MARK + "\n" + msgId, emptyList());
		deleteForMe(id, msgId);
	}

	/** Troca o texto aqui e manda a troca para o Estoa da outra pessoa. */
	public void editMessage(int id, String msgId, String text) throws Exception {
		String t = text == null ? "" : text.trim();
		if (t.isEmpty()) throw new Exception("A mensagem não pode ficar vazia");
		requireMine(id, msgId);
		if (t.length() > EstoaRules.MAX_EDIT_CHARS) t = t.substring(0, EstoaRules.MAX_EDIT_CHARS);
		sendWith(id, EDIT_MARK + "\n" + msgId + "\n" + t, emptyList());
		String k = "o_" + id + "_" + msgId;
		editPrefs().edit().putString(k, seal(k, t)).apply();
	}

	private void requireMine(int id, String msgId) throws Exception {
		MessageId m = messageId(msgId);
		for (ConversationMessageHeader h : c.conversationManager().getMessageHeaders(new ContactId(id)))
			if (h.getId().equals(m)) {
				if (!h.isLocal()) throw new Exception("Só dá para fazer isso com mensagens suas");
				return;
			}
		throw new Exception("Essa mensagem não existe mais");
	}

	/** Chegou um pedido de apagar ou editar: vale só para mensagens que essa pessoa mandou. */
	private void onControl(ContactId from, String text) {
		EstoaRules.Control ctl = EstoaRules.parseControl(text);
		if (ctl == null) {
			CrashLog.log("Mensagens: pedido de apagar/editar inválido, ignorado");
			return;
		}
		String msgId = ctl.msgId;
		int id = from.getInt();
		try {
			MessageId target = messageId(msgId);
			boolean theirs = false, found = false;
			for (ConversationMessageHeader h : c.conversationManager().getMessageHeaders(from))
				if (h.getId().equals(target)) {
					found = true;
					theirs = !h.isLocal();
				}
			android.content.SharedPreferences.Editor ed = editPrefs().edit();
			switch (EstoaRules.decide(ctl, found, theirs, found ? 0 : pendingFrom(id))) {
				case DELETE_NOW:
					c.conversationManager().deleteMessages(from, Collections.singletonList(target));
					ed.remove("e_" + id + "_" + msgId).remove("pe_" + id + "_" + msgId);
					CrashLog.log("Mensagens: um contato apagou uma mensagem para todos");
					break;
				case REMEMBER_DELETE:
					// Ainda não chegou: some assim que chegar
					ed.putBoolean("d_" + id + "_" + msgId, true).remove("pe_" + id + "_" + msgId);
					break;
				case SAVE_EDIT: {
					String k = (found ? "e_" : "pe_") + id + "_" + msgId;
					ed.putString(k, seal(k, ctl.text));
					break;
				}
				default:
					CrashLog.log("Mensagens: pedido de apagar/editar recusado");
			}
			ed.apply();
		} catch (Throwable t) {
			CrashLog.log("Mensagens: controle de apagar/editar: " + t);
		}
	}

	/** A imagem guardada no banco criptografado, como data URL para a tela. */
	public JSObject image(String g, String id, String type) throws Exception {
		AttachmentHeader h = new AttachmentHeader(new GroupId(unb64(g)), new MessageId(unb64(id)),
				type == null ? "image/jpeg" : type);
		JSObject o = new JSObject();
		try {
			Attachment a = c.attachmentReader().getAttachment(h);
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			try (InputStream in = a.getStream()) {
				byte[] buf = new byte[16384];
				int n;
				while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
			}
			byte[] data = out.toByteArray();
			// O tipo vem de quem mandou: não confia nele. Só JPEG, PNG, GIF e WebP
			// de verdade (pelos primeiros bytes) e de tamanho razoável vão para a tela.
			String safe = EstoaRules.imageType(data);
			BitmapFactory.Options b = new BitmapFactory.Options();
			b.inJustDecodeBounds = true;
			if (safe != null) BitmapFactory.decodeByteArray(data, 0, data.length, b);
			if (safe == null || !EstoaRules.sizeOk(b.outWidth, b.outHeight)) {
				CrashLog.log("Imagem recusada (tipo ou tamanho estranho)");
				o.put("ready", false);
				o.put("blocked", true);
				return o;
			}
			o.put("ready", true);
			o.put("dataUrl", "data:" + safe + ";base64," + Base64.encodeToString(data, Base64.NO_WRAP));
		} catch (NoSuchMessageException e) {
			// A imagem ainda não chegou (vem separada do texto)
			o.put("ready", false);
		}
		return o;
	}

	private static String b64(byte[] b) {
		return Base64.encodeToString(b, Base64.NO_WRAP | Base64.URL_SAFE);
	}

	private static byte[] unb64(String s) {
		return Base64.decode(s, Base64.NO_WRAP | Base64.URL_SAFE);
	}

	// ---------- Caixa postal (Briar Mailbox) ----------

	public JSObject mailbox() throws Exception {
		JSObject o = new JSObject();
		boolean paired = c.transactionManager().transactionWithResult(true, txn -> c.mailboxManager().isPaired(txn));
		o.put("paired", paired);
		if (paired) {
			MailboxStatus s = c.transactionManager().transactionWithResult(true, txn -> c.mailboxManager().getMailboxStatus(txn));
			o.put("lastSuccess", s.getTimeOfLastSuccess());
			o.put("lastAttempt", s.getTimeOfLastAttempt());
			o.put("failures", s.getAttemptsSinceSuccess());
			o.put("problem", s.hasProblem(c.clock().currentTimeMillis()));
		}
		return o;
	}

	/** Aceita o texto do QR do Briar Mailbox ou o link briar-mailbox:// que ele mostra. */
	public void pairMailbox(String text) throws Exception {
		String t = text.trim();
		String payload = t.toLowerCase().startsWith("briar-mailbox://")
				? c.mailboxManager().convertBase32Payload(t) : t;
		MailboxPairingTask task = c.mailboxManager().startPairingTask(payload);
		synchronized (this) {
			pairing = task;
		}
		task.addObserver(pairingObserver);
	}

	private void onPairing(MailboxPairingState s) {
		JSObject o = new JSObject();
		o.put("state", s.getClass().getSimpleName());
		changed("mailboxPairing", o);
		if (!(s instanceof MailboxPairingState.Pending)) {
			synchronized (this) {
				if (pairing != null) pairing.removeObserver(pairingObserver);
				pairing = null;
			}
			changed("mailbox");
		}
	}

	public void unpairMailbox() throws Exception {
		c.mailboxManager().unPair();
	}

	// ---------- Eventos ----------

	@Override
	public void eventOccurred(Event e) {
		// Roda na thread da tela: nenhum erro aqui pode escapar
		try {
			onEvent(e);
		} catch (Throwable t) {
			CrashLog.log("Mensagens (evento " + e.getClass().getSimpleName() + "): " + CrashLog.stack(t));
		}
	}

	private void onEvent(Event e) {
		if (e instanceof ConversationMessageReceivedEvent) {
			ConversationMessageReceivedEvent<?> m = (ConversationMessageReceivedEvent<?>) e;
			JSObject o = new JSObject();
			o.put("contactId", m.getContactId().getInt());
			ConversationMessageHeader mh = m.getMessageHeader();
			ContactId from = m.getContactId();
			worker.execute(() -> {
				try {
					if (mh instanceof GroupInvitationRequest)
						CrashLog.log("Convite de grupo: chegou do contato " + from.getInt());
					if (mh instanceof GroupInvitationRequest && autoAccept(from, (GroupInvitationRequest) mh)) {
						changed("message", o);
						return;
					}
					if (mh instanceof PrivateMessageHeader && ((PrivateMessageHeader) mh).hasText()) {
						String text = c.messagingManager().getMessageText(mh.getId());
						if (text != null && (text.startsWith(DEL_MARK) || text.startsWith(EDIT_MARK))) {
							// Pedido de apagar/editar: tratado e apagado, nunca vira notificação
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							onControl(from, text);
							try {
								c.conversationManager().deleteMessages(from, Collections.singletonList(mh.getId()));
							} catch (Throwable t) {
								CrashLog.log("Mensagens: não apagou o controle: " + t);
							}
							changed("message", o);
							return;
						}
						if (isJoinText(text)) {
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							onJoinRequest(from, text);
							try {
								c.conversationManager().deleteMessages(from, Collections.singletonList(mh.getId()));
							} catch (Throwable t) {
								CrashLog.log("Grupo por QR: não apagou o pedido: " + t);
							}
							return;
						}
						if (EstoaRules.isPlaceText(text)) {
							// Local marcado que o contato compartilhou: vai para o Mapa, não para a conversa
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							org.json.JSONObject pl = PlaceRules.parsePlace(text);
							if (pl != null) {
								String who;
								try {
									Contact ct = c.contactManager().getContact(from);
									who = ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName();
								} catch (Exception ex) {
									who = "Um contato";
								}
								CrashLog.log("Local marcado: chegou de um contato");
								if (location.placeIncoming(from.getInt(), who, pl) && !isLockedChat("c:" + from.getInt())) notifyPlaceOffer(who);
								changed("places");
							}
							try {
								c.conversationManager().deleteMessages(from, Collections.singletonList(mh.getId()));
							} catch (Throwable t) {
								CrashLog.log("Local marcado: não apagou a mensagem: " + t);
							}
							return;
						}
						if (LocationShare.isLocationText(text)) {
							CrashLog.log("Localização: chegou de um contato");
							double[] pos = location.received(from.getInt(), text, mh.getTimestamp());
							if (pos != null) notifyPlace(from, location.placeChange(from.getInt(), pos));
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							keepOnlyLatestLocation(from, "in", mh.getId());
							changed("contacts");
							return;
						}
					}
				} catch (Throwable t) {
					CrashLog.log("Mensagens: leitura da recebida: " + t);
				}
				CrashLog.log("Mensagens: chegou mensagem");
				changed("message", o);
				if (from.getInt() != openContact) notifyMessage(from);
			});
		} else if (e instanceof ContactAddedEvent) {
			worker.execute(this::processPendingJoins);
			changed("contacts");
		} else if (e instanceof ContactRemovedEvent
				|| e instanceof PendingContactAddedEvent || e instanceof PendingContactRemovedEvent
				|| e instanceof PendingContactStateChangedEvent
				|| e instanceof ContactConnectedEvent || e instanceof ContactDisconnectedEvent) {
			changed("contacts");
		} else if (e instanceof GroupMessageAddedEvent) {
			GroupMessageAddedEvent gm = (GroupMessageAddedEvent) e;
			JSObject o = new JSObject();
			o.put("group", b64(gm.getGroupId().getBytes()));
			changed("group", o);
			changed("groups");
			if (!gm.isLocal() && !b64(gm.getGroupId().getBytes()).equals(openGroup)) notifyGroup(gm.getGroupId());
		} else if (e instanceof GroupInvitationRequestReceivedEvent || e instanceof GroupInvitationResponseReceivedEvent
				|| e instanceof GroupDissolvedEvent || e instanceof ContactRelationshipRevealedEvent) {
			changed("groups");
			changed("message");
		} else if (e instanceof AvatarUpdatedEvent) {
			changed("contacts");
		} else if (e instanceof AttachmentReceivedEvent) {
			changed("message");
		} else if (e instanceof MessagesSentEvent || e instanceof MessagesAckedEvent) {
			changed("sent");
		} else if (e instanceof TransportStateEvent) {
			changed("state");
		} else if (e instanceof OwnMailboxConnectionStatusEvent) {
			changed("mailbox");
		}
	}

	private void changed(String what) {
		changed(what, new JSObject());
	}

	private void changed(String what, JSObject data) {
		Listener l = listener;
		try {
			if (l != null) l.onChanged(what, data);
		} catch (Throwable t) {
			CrashLog.log("Mensagens (aviso à tela): " + t);
		}
	}

	// ---------- Notificações ----------

	private void createChannels() {
		if (Build.VERSION.SDK_INT < 26) return;
		NotificationManager nm = app.getSystemService(NotificationManager.class);
		if (nm == null) return;
		nm.createNotificationChannel(new NotificationChannel(CHANNEL_MSG, "Chat Seguro: mensagens novas",
				NotificationManager.IMPORTANCE_HIGH));
		NotificationChannel svc = new NotificationChannel(CHANNEL_SERVICE, "Chat Seguro ligado",
				NotificationManager.IMPORTANCE_MIN);
		svc.setShowBadge(false);
		nm.createNotificationChannel(svc);
		NotificationChannel loc = new NotificationChannel(CHANNEL_LOC, "Compartilhando localização",
				NotificationManager.IMPORTANCE_LOW);
		loc.setShowBadge(false);
		nm.createNotificationChannel(loc);
		nm.createNotificationChannel(new NotificationChannel(CHANNEL_PLACE, "Locais marcados: quem chegou e saiu",
				NotificationManager.IMPORTANCE_DEFAULT));
	}

	/** Locais marcados no Mapa (Casa, Trabalho...), cifrados. */
	public void setPlaces(String json) throws Exception {
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) throw new Exception("Abra o Bunker com a senha");
		new org.json.JSONArray(json); // confere o formato
		location.setPlaces(json);
	}

	// ---------- Conversas trancadas (pedido dele em 1/1, como no WhatsApp) ----------
	//
	// A conversa some da lista, não avisa quando chega mensagem e só abre com a
	// senha do Estoa de novo. A lista de trancadas fica cifrada ("c:<contato>" e
	// "g:<grupo>"). O Pânico apaga junto (estoa_meta).

	private final Object lockedLock = new Object();
	private volatile java.util.Set<String> lockedCache = null;

	private java.util.Set<String> lockedChats() {
		java.util.Set<String> s = lockedCache;
		if (s != null) return s;
		synchronized (lockedLock) {
			java.util.Set<String> out = new java.util.HashSet<>();
			android.content.SharedPreferences p = app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE);
			String v = open("locked_chats", p.getString("locked_chats", null));
			if (v != null) for (String x : v.split(",")) if (!x.isEmpty()) out.add(x);
			// Só guarda na memória com o banco aberto (antes disso a lista cifrada não abre)
			if (c.lifecycleManager().getLifecycleState() == LifecycleState.RUNNING) lockedCache = out;
			return out;
		}
	}

	// Código secreto das trancadas (pedido dele em 1/1): próprio, separado da senha do
	// Estoa, porque ele é digitado na busca e aparece na tela. Guardado só o resumo
	// (PBKDF2 com sal), cifrado. Código errado não dá erro: a busca só não acha.
	private volatile boolean lockedRevealed = false;

	public boolean hasLockCode() {
		android.content.SharedPreferences p = app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE);
		return open("locked_code", p.getString("locked_code", null)) != null;
	}

	private static byte[] codeHash(String code, byte[] salt) throws Exception {
		javax.crypto.SecretKeyFactory f = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
		return f.generateSecret(new javax.crypto.spec.PBEKeySpec(code.toCharArray(), salt, 60000, 256)).getEncoded();
	}

	private boolean codeMatches(String code) {
		try {
			android.content.SharedPreferences p = app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE);
			String v = open("locked_code", p.getString("locked_code", null));
			if (v == null || code == null) return false;
			String[] f = v.split(":");
			byte[] want = unb64(f[1]);
			return java.security.MessageDigest.isEqual(want, codeHash(code, unb64(f[0])));
		} catch (Exception e) {
			return false;
		}
	}

	/** Cria ou troca o código (para trocar, o atual). Mínimo 4 caracteres. */
	public void setLockCode(String code, @Nullable String old) throws Exception {
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) throw new Exception("Abra o Bunker com a senha");
		if (code == null || code.trim().length() < 4) throw new Exception("O código precisa ter pelo menos 4 caracteres");
		if (hasLockCode() && !codeMatches(old)) throw new Exception("O código atual não confere");
		byte[] salt = new byte[16];
		new java.security.SecureRandom().nextBytes(salt);
		String v = b64(salt) + ":" + b64(codeHash(code.trim(), salt));
		app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE).edit().putString("locked_code", seal("locked_code", v)).commit();
	}

	/** Busca com o código certo: as trancadas aparecem até hideLocked (sair do Chat). */
	public boolean revealLocked(String code) {
		if (code == null || code.trim().length() < 4 || !codeMatches(code.trim())) {
			try { Thread.sleep(250); } catch (InterruptedException ignored) { }
			return false;
		}
		lockedRevealed = true;
		changed("contacts");
		return true;
	}

	public void hideLocked() {
		if (!lockedRevealed) return;
		lockedRevealed = false;
		changed("contacts");
	}

	boolean isLockedChat(String key) {
		try {
			return lockedChats().contains(key);
		} catch (Throwable t) {
			return false;
		}
	}

	public void setChatLocked(String key, boolean on) throws Exception {
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) throw new Exception("Abra o Bunker com a senha");
		if (!key.matches("(c:[0-9]{1,9}|g:[A-Za-z0-9_=-]{1,64})")) throw new Exception("Conversa inválida");
		synchronized (lockedLock) {
			java.util.Set<String> s = new java.util.HashSet<>(lockedChats());
			if (on) s.add(key);
			else s.remove(key);
			app.getSharedPreferences("estoa_meta", Context.MODE_PRIVATE).edit()
					.putString("locked_chats", seal("locked_chats", String.join(",", s))).commit();
			lockedCache = s;
		}
		if (on) {
			// tira da gaveta de notificações o que já estava lá
			NotificationManager nm = app.getSystemService(NotificationManager.class);
			if (nm != null && key.startsWith("c:")) nm.cancel(1000 + Integer.parseInt(key.substring(2)));
		}
		changed("contacts");
	}

	/** Manda um local marcado (ou a remoção) para um contato, pelo Chat Seguro. */
	public void sendPlace(int contactId, String json) throws Exception {
		if (c.lifecycleManager().getLifecycleState() != LifecycleState.RUNNING) throw new Exception("Abra o Bunker com a senha");
		org.json.JSONObject in = new org.json.JSONObject(json);
		String text = PlaceRules.placeText(in);
		org.json.JSONObject ok = PlaceRules.parsePlace(text);
		if (ok == null) throw new Exception("Local inválido");
		sendWith(contactId, PlaceRules.placeText(ok), emptyList());
	}

	public org.json.JSONArray sharedPlaces() {
		return location.sharedPlaces();
	}

	public void answerPlace(String key, boolean accept, boolean forget) {
		location.answerPlace(key, accept, forget);
		changed("places");
	}

	private void notifyPlaceOffer(String who) {
		NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_PLACE)
				.setSmallIcon(android.R.drawable.ic_dialog_map)
				.setContentTitle(who + " compartilhou um local")
				.setContentText("Abra o Mapa para aceitar")
				.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
				.setPublicVersion(new NotificationCompat.Builder(app, CHANNEL_PLACE)
						.setSmallIcon(android.R.drawable.ic_dialog_map)
						.setContentTitle("Aviso de local").build())
				.setAutoCancel(true)
				.setContentIntent(openApp());
		NotificationManager nm = app.getSystemService(NotificationManager.class);
		try {
			if (nm != null) nm.notify(7000, b.build());
		} catch (Throwable t) {
			CrashLog.log("Notificação recusada: " + t);
		}
	}

	/** "Ana chegou em Casa da mãe". Na tela de bloqueio, só "Aviso de local" (como as mensagens). */
	private void notifyPlace(ContactId cid, String[] ch) {
		if (ch == null || isLockedChat("c:" + cid.getInt())) return;
		worker.execute(() -> notifyPlaceNow(cid, ch));
	}

	private void notifyPlaceNow(ContactId cid, String[] ch) {
		String name;
		try {
			Contact ct = c.contactManager().getContact(cid);
			name = ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName();
		} catch (Exception ex) {
			name = "Um contato";
		}
		String text = "in".equals(ch[1]) ? name + " chegou em " + ch[0] : name + " saiu de " + ch[0];
		CrashLog.log("Local marcado: aviso de " + ("in".equals(ch[1]) ? "chegada" : "saída"));
		NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_PLACE)
				.setSmallIcon(android.R.drawable.ic_dialog_map)
				.setContentTitle(text)
				.setContentText("Toque para ver no mapa")
				.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
				.setPublicVersion(new NotificationCompat.Builder(app, CHANNEL_PLACE)
						.setSmallIcon(android.R.drawable.ic_dialog_map)
						.setContentTitle("Aviso de local").build())
				.setAutoCancel(true)
				.setContentIntent(openApp());
		NotificationManager nm = app.getSystemService(NotificationManager.class);
		try {
			if (nm != null) nm.notify(6000 + cid.getInt(), b.build());
		} catch (Throwable t) {
			CrashLog.log("Notificação recusada: " + t);
		}
	}

	PendingIntent openApp() {
		Intent i = new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
		return PendingIntent.getActivity(app, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
	}

	/** Na tela de bloqueio: sem nome de contato nem de grupo. */
	private android.app.Notification lockScreenVersion() {
		return new NotificationCompat.Builder(app, CHANNEL_MSG)
				.setSmallIcon(android.R.drawable.stat_notify_chat)
				.setContentTitle("Mensagem nova")
				.build();
	}

	/** Como o Briar: só o nome, sem o texto da mensagem na tela de bloqueio. */
	private void notifyMessage(ContactId cid) {
		if (isLockedChat("c:" + cid.getInt())) return; // conversa trancada: não avisa
		worker.execute(() -> {
			String name;
			try {
				Contact ct = c.contactManager().getContact(cid);
				name = ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName();
			} catch (Exception ex) {
				name = "contato";
			}
			NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_MSG)
					.setSmallIcon(android.R.drawable.stat_notify_chat)
					.setContentTitle("Mensagem nova")
					.setContentText("Toque para abrir")
					.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
					.setPublicVersion(lockScreenVersion())
					.setAutoCancel(true)
					.setContentIntent(openApp());
			NotificationManager nm = app.getSystemService(NotificationManager.class);
			try {
				if (nm != null) nm.notify(1000 + cid.getInt(), b.build());
			} catch (Throwable t) {
				// sem permissão de notificação, ou o sistema recusou
				CrashLog.log("Notificação recusada: " + t);
			}
		});
	}

	private void notifyGroup(GroupId g) {
		if (isLockedChat("g:" + b64(g.getBytes()))) return; // conversa trancada: não avisa
		worker.execute(() -> {
			String name;
			try {
				name = c.privateGroupManager().getPrivateGroup(g).getName();
			} catch (Exception ex) {
				name = "grupo";
			}
			NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_MSG)
					.setSmallIcon(android.R.drawable.stat_notify_chat)
					.setContentTitle("Mensagem nova")
					.setContentText("Num grupo")
					.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
					.setPublicVersion(lockScreenVersion())
					.setAutoCancel(true)
					.setContentIntent(openApp());
			NotificationManager nm = app.getSystemService(NotificationManager.class);
			try {
				if (nm != null) nm.notify(5000 + (g.hashCode() & 0xfff), b.build());
			} catch (Throwable t) {
				CrashLog.log("Notificação recusada: " + t);
			}
		});
	}

	static MessageId messageId(String b64) {
		return new MessageId(Base64.decode(b64, Base64.NO_WRAP | Base64.URL_SAFE));
	}
}
