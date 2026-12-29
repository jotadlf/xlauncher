package com.atx.estoa.messages;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.location.LocationListener;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

import com.atx.estoa.CrashLog;

import org.briarproject.bramble.api.Cancellable;
import org.briarproject.bramble.api.system.TaskScheduler;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Compartilhar localização com contatos das Mensagens.
 *
 * Cada pessoa liga no próprio celular, contato por contato. A posição vai
 * como mensagem comum do Briar (mesma criptografia, pelo Tor ou Wi-Fi
 * local), sem servidor. Enquanto estiver ligado, a notificação do serviço
 * (silenciosa) diz com quem e tem o botão Parar. Nada liga sozinho nem pelo
 * outro lado: um pedido de posição só é respondido a quem a pessoa autorizou.
 */
final class LocationShare {

	static final String MARK = "📍 Estoa · localização";
	static final String MARK_STOP = "📍 Estoa · parou de compartilhar a localização";
	/** Pedido de posição (app Família aberto do outro lado). Versões antigas ignoram. */
	static final String MARK_ASK = MARK + " · pedido";
	/** Não deu para ler a posição; a segunda linha diz o motivo. */
	static final String MARK_PROBLEM = MARK + " · sem posição";
	/** Pedidos seguidos do mesmo contato, ou para ele, valem um só. */
	private static final long ASK_GAP_MS = 60_000L;
	private static final Pattern BATTERY = Pattern.compile("(?m)^bateria (\\d{1,3})%$");
	private static final Pattern FIX_TIME = Pattern.compile("(?m)^t=(\\d{9,11})$");
	private static final Pattern POS = Pattern.compile("(-?\\d+\\.\\d+),\\s*(-?\\d+\\.\\d+)(?:\\s*±(\\d+)\\s*m)?");

	private final Context app;
	private final MessagesEngine engine;
	private final TaskScheduler scheduler;
	private final SharedPreferences prefs;
	private final Executor io = Executors.newSingleThreadExecutor();
	private Cancellable next;
	private final SecurePrefs safe;
	private final Map<Integer, Long> asked = new ConcurrentHashMap<>();
	private final Map<Integer, Long> answered = new ConcurrentHashMap<>();
	/** Última leitura do GPS, só na memória (usada na thread io). */
	private Location lastFix;
	private String problem;

	LocationShare(Context app, MessagesEngine engine, TaskScheduler scheduler) {
		this.app = app;
		this.engine = engine;
		this.scheduler = scheduler;
		this.prefs = app.getSharedPreferences("estoa_location", Context.MODE_PRIVATE);
		this.safe = new SecurePrefs(prefs);
	}

	// ---------- quem eu compartilho ----------

	synchronized Set<String> sharing() {
		return new HashSet<>(prefs.getStringSet("sharing", new HashSet<>()));
	}

	boolean isSharing(int contactId) {
		return sharing().contains(String.valueOf(contactId));
	}

	/** A cada 30 minutos (decisão dele). */
	int intervalMinutes() {
		return 30;
	}

	void rememberName(int contactId, String name) {
		safe.put("name_" + contactId, name);
	}

	java.util.List<String> names() {
		java.util.List<String> out = new java.util.ArrayList<>();
		for (String id : sharing()) {
			String n = safe.get("name_" + id);
			out.add(n == null ? "contato" : n);
		}
		return out;
	}

	boolean hasPermission() {
		return ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
				|| ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
	}

	/** Só pela tela, com o Estoa aberto: o Android exige isso para a localização em segundo plano. */
	void start(int contactId) throws Exception {
		if (!hasPermission()) throw new Exception("Permita a localização e toque de novo");
		Set<String> s = sharing();
		s.add(String.valueOf(contactId));
		synchronized (this) {
			prefs.edit().putStringSet("sharing", s).apply();
		}
		CrashLog.log("Localização: ligada para o contato " + contactId);
		updateService();
		reschedule(0);
	}

	void stop(int contactId, boolean tell) {
		Set<String> s = sharing();
		if (!s.remove(String.valueOf(contactId))) return;
		synchronized (this) {
			prefs.edit().putStringSet("sharing", s).apply();
		}
		CrashLog.log("Localização: desligada para o contato " + contactId);
		if (tell) io.execute(() -> {
			try {
				engine.sendLocationText(contactId, MARK_STOP);
			} catch (Throwable t) {
				CrashLog.log("Localização: aviso de parada não saiu: " + t);
			}
		});
		updateService();
		if (s.isEmpty()) cancel();
	}

	void stopAll() {
		for (String id : sharing()) stop(Integer.parseInt(id), true);
	}

	/** Contato removido: para sem avisar. */
	void forget(int contactId) {
		stop(contactId, false);
		prefs.edit().remove("loc_" + contactId).remove("name_" + contactId)
				.remove("problem_" + contactId).remove("stopped_" + contactId).apply();
		asked.remove(contactId);
		answered.remove(contactId);
	}

	private void updateService() {
		Intent i = new Intent(app, MessagesService.class).setAction(MessagesService.ACTION_UPDATE);
		try {
			ContextCompat.startForegroundService(app, i);
		} catch (Throwable t) {
			CrashLog.log("Localização: serviço não atualizou: " + t);
		}
	}

	/** Chamado quando as Mensagens ligam (depois da senha): retoma o que estava ligado. */
	void resume() {
		if (!sharing().isEmpty()) {
			updateService();
			reschedule(0);
		}
	}

	private synchronized void cancel() {
		if (next != null) next.cancel();
		next = null;
	}

	private synchronized void reschedule(long delayMs) {
		cancel();
		if (sharing().isEmpty()) return;
		next = scheduler.schedule(this::tick, io, delayMs, TimeUnit.MILLISECONDS);
	}

	private void tick() {
		try {
			sendTo(sharing());
		} catch (Throwable t) {
			CrashLog.log("Localização: " + CrashLog.stack(t));
		} finally {
			reschedule(intervalMinutes() * 60_000L);
		}
	}

	/** Lê a posição e manda para esses contatos. Só na thread io. */
	private void sendTo(Set<String> ids) throws Exception {
		if (ids.isEmpty()) return;
		PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
		// Com a tela apagada o celular dormiria no meio da leitura do GPS
		PowerManager.WakeLock wl = pm == null ? null : pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "estoa:localizacao");
		if (wl != null) wl.acquire(90_000L);
		try {
			Location l = lastFix != null && System.currentTimeMillis() - lastFix.getTime() < ASK_GAP_MS
					? lastFix : currentLocation();
			String text;
			if (l == null) {
				CrashLog.log("Localização: sem posição agora (" + problem + ")");
				text = MARK_PROBLEM + "\n" + problem;
			} else {
				lastFix = l;
				text = format(l, battery());
			}
			for (String id : ids) {
				// Pode ter sido desligado durante a leitura
				if (!sharing().contains(id)) continue;
				try {
					engine.sendLocationText(Integer.parseInt(id), text);
				} catch (Throwable t) {
					CrashLog.log("Localização: não foi para " + id + ": " + t);
				}
			}
		} finally {
			if (wl != null && wl.isHeld()) wl.release();
		}
	}

	/** Um contato abriu o Família e pediu a posição. Só responde a quem eu autorizei. */
	private void onAsk(int contactId) {
		if (!isSharing(contactId)) return;
		long now = System.currentTimeMillis();
		Long last = answered.get(contactId);
		if (last != null && now - last >= 0 && now - last < ASK_GAP_MS) return;
		answered.put(contactId, now);
		io.execute(() -> {
			try {
				sendTo(Collections.singleton(String.valueOf(contactId)));
			} catch (Throwable t) {
				CrashLog.log("Localização: pedido não respondido: " + t);
			}
		});
	}

	/** Pede a posição a um contato que compartilha comigo. */
	void ask(int contactId) throws Exception {
		if (lastAny(contactId) == null && prefs.getString("problem_" + contactId, null) == null) return;
		long now = System.currentTimeMillis();
		Long last = asked.get(contactId);
		if (last != null && now - last >= 0 && now - last < ASK_GAP_MS) return;
		asked.put(contactId, now);
		engine.sendLocationText(contactId, MARK_ASK);
	}

	private int battery() {
		BatteryManager bm = (BatteryManager) app.getSystemService(Context.BATTERY_SERVICE);
		int v = bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
		return v >= 0 && v <= 100 ? v : -1;
	}

	static String format(Location l, int battery) {
		String lat = String.format(Locale.ROOT, "%.6f", l.getLatitude());
		String lon = String.format(Locale.ROOT, "%.6f", l.getLongitude());
		int acc = l.hasAccuracy() ? Math.round(l.getAccuracy()) : 0;
		return MARK + "\n" + lat + ", " + lon + (acc > 0 ? " ±" + acc + " m" : "")
				+ (battery >= 0 ? "\nbateria " + battery + "%" : "")
				// Hora em que o GPS leu, não a do envio: ponto velho não pode parecer novo
				+ "\nt=" + l.getTime() / 1000
				+ "\nhttps://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon + "#map=16/" + lat + "/" + lon;
	}

	/**
	 * Lê GPS e rede ao mesmo tempo: o GPS costuma falhar dentro de casa. As
	 * respostas chegam em outra thread, porque esta fica parada esperando.
	 */
	@SuppressLint("MissingPermission")
	private Location currentLocation() throws InterruptedException {
		if (!hasPermission()) {
			problem = "Sem permissão de localização";
			return null;
		}
		LocationManager lm = (LocationManager) app.getSystemService(Context.LOCATION_SERVICE);
		if (lm == null) {
			problem = "Celular sem localização";
			return null;
		}
		List<String> on = new ArrayList<>();
		for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
			try {
				if (lm.isProviderEnabled(p)) on.add(p);
			} catch (Exception ignored) {
			}
		}
		if (on.isEmpty()) {
			problem = "Localização desligada no celular";
			return null;
		}
		problem = "GPS sem sinal";

		List<Location> got = Collections.synchronizedList(new ArrayList<>());
		CountDownLatch gps = new CountDownLatch(1);
		CountDownLatch all = new CountDownLatch(on.size());
		CancellationSignal cancel = new CancellationSignal();
		List<LocationListener> old = new ArrayList<>();
		for (String p : on) {
			java.util.function.Consumer<Location> sink = loc -> {
				if (loc != null) got.add(loc);
				if (loc != null && LocationManager.GPS_PROVIDER.equals(p)) gps.countDown();
				all.countDown();
				if (all.getCount() == 0) gps.countDown();
			};
			try {
				if (Build.VERSION.SDK_INT >= 30) {
					lm.getCurrentLocation(p, cancel, Runnable::run, sink);
				} else {
					LocationListener li = new OneShot(sink);
					old.add(li);
					lm.requestSingleUpdate(p, li, Looper.getMainLooper());
				}
			} catch (Exception e) {
				CrashLog.log("Localização: " + p + " recusou: " + e.getClass().getSimpleName());
				sink.accept(null);
			}
		}
		// No máximo 45 s por vez, para poupar bateria
		gps.await(45, TimeUnit.SECONDS);
		cancel.cancel();
		for (LocationListener li : old) lm.removeUpdates(li);

		Location best = null;
		synchronized (got) {
			for (Location x : got)
				if (best == null || accuracy(x) < accuracy(best)) best = x;
		}
		if (best != null) return best;
		// Nada novo: a última conhecida, com a hora dela
		for (String p : on) {
			try {
				Location x = lm.getLastKnownLocation(p);
				if (x != null && (best == null || x.getTime() > best.getTime())) best = x;
			} catch (Exception ignored) {
			}
		}
		return best;
	}

	private static float accuracy(Location l) {
		return l.hasAccuracy() ? l.getAccuracy() : Float.MAX_VALUE;
	}

	/** Android 8 a 10: todos os métodos precisam existir, senão o sistema derruba o app. */
	private static final class OneShot implements LocationListener {
		private final java.util.function.Consumer<Location> sink;

		OneShot(java.util.function.Consumer<Location> sink) {
			this.sink = sink;
		}

		@Override
		public void onLocationChanged(Location l) {
			sink.accept(l);
		}

		@Override
		public void onStatusChanged(String p, int status, Bundle extras) {
		}

		@Override
		public void onProviderEnabled(String p) {
		}

		@Override
		public void onProviderDisabled(String p) {
		}
	}

	// ---------- o que os contatos mandam ----------

	static boolean isLocationText(String t) {
		return t != null && (t.startsWith(MARK) || t.startsWith(MARK_STOP));
	}

	/** Que tipo de aviso é: de cada tipo, só o mais novo fica no banco. */
	static String slot(String text) {
		return text.startsWith(MARK_ASK) ? "-ask" : text.startsWith(MARK_PROBLEM) ? "-problem" : "";
	}

	/** Trata o que o contato mandou; de posição, guarda só a última (cifrada). */
	void received(int contactId, String text, long sent) {
		if (text.startsWith(MARK_ASK)) {
			onAsk(contactId);
			return;
		}
		if (text.startsWith(MARK_STOP)) {
			prefs.edit().remove("loc_" + contactId).remove("problem_" + contactId)
					.putLong("stopped_" + contactId, sent).apply();
			return;
		}
		// Chegou fora de ordem, de antes de a pessoa parar
		if (sent < prefs.getLong("stopped_" + contactId, 0)) return;
		try {
			if (text.startsWith(MARK_PROBLEM)) {
				String why = text.substring(MARK_PROBLEM.length()).trim();
				if (why.length() > 80) why = why.substring(0, 80);
				JSONObject old = open("loc_" + contactId);
				if (old != null && old.optLong("at") > sent) return;
				safe.put("problem_" + contactId, new JSONObject().put("text", why).put("time", sent).toString());
				prefs.edit().remove("stopped_" + contactId).apply();
				return;
			}
			Matcher m = POS.matcher(text);
			if (!m.find()) return;
			double lat = Double.parseDouble(m.group(1)), lon = Double.parseDouble(m.group(2));
			if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
			long fix = sent;
			Matcher t = FIX_TIME.matcher(text);
			if (t.find()) fix = Math.min(sent, Long.parseLong(t.group(1)) * 1000);
			JSONObject o = new JSONObject().put("lat", lat).put("lon", lon).put("time", fix).put("at", sent);
			if (m.group(3) != null) o.put("acc", Integer.parseInt(m.group(3)));
			Matcher b = BATTERY.matcher(text);
			if (b.find()) o.put("battery", Math.min(100, Integer.parseInt(b.group(1))));
			JSONObject old = open("loc_" + contactId);
			if (old != null && old.optLong("at", old.optLong("time")) > sent) return;
			safe.put("loc_" + contactId, o.toString());
			prefs.edit().remove("stopped_" + contactId).apply();
			JSONObject pr = open("problem_" + contactId);
			if (pr != null && pr.optLong("time") <= sent) prefs.edit().remove("problem_" + contactId).apply();
		} catch (Exception e) {
			CrashLog.log("Localização recebida inválida: " + e.getClass().getSimpleName());
		}
	}

	private JSONObject open(String name) {
		String s = safe.get(name);
		if (s == null) return null;
		try {
			return new JSONObject(s);
		} catch (Exception e) {
			return null;
		}
	}

	/** Última posição, de qualquer idade: quem mostra tem que dizer a hora. */
	JSONObject lastAny(int contactId) {
		return open("loc_" + contactId);
	}

	/** Por que a pessoa não conseguiu mandar a posição, se for o caso. */
	JSONObject problemOf(int contactId) {
		return open("problem_" + contactId);
	}

	/** Quando a pessoa parou de compartilhar comigo, ou 0. */
	long stoppedAt(int contactId) {
		return prefs.getLong("stopped_" + contactId, 0);
	}

	/** Para a conversa e o Mapas: some depois de 1 dia sem notícia. */
	JSONObject lastFrom(int contactId) {
		JSONObject o = lastAny(contactId);
		return o == null || System.currentTimeMillis() - o.optLong("time") > 24 * 3600_000L ? null : o;
	}
}
