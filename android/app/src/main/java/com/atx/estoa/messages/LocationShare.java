package com.atx.estoa.messages;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.ContextCompat;

import com.atx.estoa.CrashLog;

import org.briarproject.bramble.api.Cancellable;
import org.briarproject.bramble.api.system.TaskScheduler;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Compartilhar localização com contatos das Mensagens.
 *
 * Cada pessoa liga no próprio celular, contato por contato. A posição vai
 * como mensagem comum do Briar (mesma criptografia, pelo Tor ou Wi-Fi
 * local), sem servidor. Enquanto estiver ligado, a notificação fixa diz com
 * quem e tem o botão Parar. Nada liga sozinho nem pelo outro lado.
 */
final class LocationShare {

	static final String MARK = EstoaRules.LOC_MARK;
	static final String MARK_STOP = EstoaRules.LOC_STOP;

	private final Context app;
	private final MessagesEngine engine;
	private final TaskScheduler scheduler;
	private final SharedPreferences prefs;
	private final Executor io = Executors.newSingleThreadExecutor();
	private Cancellable next;

	LocationShare(Context app, MessagesEngine engine, TaskScheduler scheduler) {
		this.app = app;
		this.engine = engine;
		this.scheduler = scheduler;
		this.prefs = app.getSharedPreferences("estoa_location", Context.MODE_PRIVATE);
	}

	// ---------- quem eu compartilho ----------

	/** Com quem compartilho: cifrado (só os números dos contatos, separados por vírgula). */
	synchronized Set<String> sharing() {
		Set<String> out = new HashSet<>();
		String v = engine.open("sharing2", prefs.getString("sharing2", null));
		if (v != null) {
			for (String x : v.split(",")) if (!x.isEmpty()) out.add(x);
			return out;
		}
		// Versões até a 0.1.98: conjunto sem cifra
		return new HashSet<>(prefs.getStringSet("sharing", new HashSet<>()));
	}

	private synchronized void saveSharing(Set<String> s) {
		prefs.edit().putString("sharing2", engine.seal("sharing2", String.join(",", s))).remove("sharing").commit();
	}

	/** Uma vez, depois da senha: passa o conjunto antigo para o formato cifrado. */
	synchronized void migrateSharing() {
		if (prefs.contains("sharing")) saveSharing(sharing());
	}

	boolean isSharing(int contactId) {
		return sharing().contains(String.valueOf(contactId));
	}

	/** A cada 30 minutos (decisão dele). */
	int intervalMinutes() {
		return 30;
	}

	void rememberName(int contactId, String name) {
		prefs.edit().putString("name_" + contactId, engine.seal("name_" + contactId, name)).apply();
	}

	java.util.List<String> names() {
		java.util.List<String> out = new java.util.ArrayList<>();
		for (String id : sharing()) {
			String n = engine.open("name_" + id, prefs.getString("name_" + id, null));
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
		synchronized (this) {
			// ler, mudar e gravar juntos: um Parar ao mesmo tempo não se perde
			Set<String> s = sharing();
			s.add(String.valueOf(contactId));
			saveSharing(s);
		}
		CrashLog.log("Localização: ligada para o contato " + contactId);
		updateService();
		reschedule(0);
	}

	void stop(int contactId, boolean tell) {
		Set<String> s;
		synchronized (this) {
			s = sharing();
			if (!s.remove(String.valueOf(contactId))) return;
			saveSharing(s);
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

	/** Pânico: para tudo sem mandar aviso a ninguém. */
	void stopAllQuietly() {
		cancel();
		prefs.edit().clear().commit();
	}

	void stopAll() {
		for (String id : sharing()) stop(Integer.parseInt(id), true);
	}

	/** Contato removido: para sem avisar. */
	void forget(int contactId) {
		stop(contactId, false);
		prefs.edit().remove("loc_" + contactId).apply();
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

	/** Manda já (botão "Mandar agora"); o próximo envio volta a ser daqui a 30 min. */
	void now() {
		CrashLog.log("Localização: mandar agora");
		reschedule(0);
	}

	private void tick() {
		try {
			Set<String> s = sharing();
			if (s.isEmpty()) return;
			Location l = currentLocation();
			if (l == null) {
				CrashLog.log("Localização: sem posição agora");
				prefs.edit().putString("problem", "O celular não achou a posição agora (GPS e rede). Tenta de novo em 30 min.").apply();
			} else {
				CrashLog.log("Localização: posição de " + l.getProvider() + " ±" + Math.round(l.getAccuracy()) + " m, "
						+ ((System.currentTimeMillis() - l.getTime()) / 1000) + " s atrás");
				String text = format(l);
				boolean any = false;
				for (String id : s) {
					// Parou de compartilhar enquanto o GPS procurava: não manda
					if (!isSharing(Integer.parseInt(id))) continue;
					try {
						engine.sendLocationText(Integer.parseInt(id), text);
						CrashLog.log("Localização: guardada para sair ao contato " + id);
						any = true;
					} catch (Throwable t) {
						CrashLog.log("Localização: não foi para " + id + ": " + t);
					}
				}
				if (any) prefs.edit().putLong("sent_at", System.currentTimeMillis()).remove("problem").apply();
				else prefs.edit().putString("problem", "A posição não saiu. Tenta de novo em 30 min.").apply();
			}
		} catch (Throwable t) {
			CrashLog.log("Localização: " + CrashLog.stack(t));
			prefs.edit().putString("problem", "A posição não saiu. Tenta de novo em 30 min.").apply();
		} finally {
			reschedule(intervalMinutes() * 60_000L);
		}
	}

	static String format(Location l) {
		String lat = String.format(Locale.ROOT, "%.6f", l.getLatitude());
		String lon = String.format(Locale.ROOT, "%.6f", l.getLongitude());
		int acc = l.hasAccuracy() ? Math.round(l.getAccuracy()) : 0;
		return MARK + "\n" + lat + ", " + lon + (acc > 0 ? " ±" + acc + " m" : "")
				+ "\nhttps://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon + "#map=16/" + lat + "/" + lon;
	}

	/** Quando saiu a última posição (0 = ainda não saiu) e o problema da última tentativa. */
	long sentAt() {
		return prefs.getLong("sent_at", 0);
	}

	String problem() {
		return prefs.getString("problem", null);
	}

	private boolean fine() {
		return ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
	}

	/**
	 * Posição atual. Dentro de casa o GPS costuma não achar nada: tenta o GPS
	 * (até 45 s) e depois a rede (Wi-Fi e antenas, até 20 s). Com a localização
	 * "aproximada" o Android não deixa usar o GPS, então vai direto para a rede.
	 */
	@SuppressLint("MissingPermission")
	private Location currentLocation() throws InterruptedException {
		if (!hasPermission()) return null;
		LocationManager lm = (LocationManager) app.getSystemService(Context.LOCATION_SERVICE);
		if (lm == null) return null;
		java.util.List<String> providers = new java.util.ArrayList<>();
		if (fine()) providers.add(LocationManager.GPS_PROVIDER);
		providers.add(LocationManager.NETWORK_PROVIDER);
		Location last = null;
		for (String p : providers) {
			try {
				Location x = lm.getLastKnownLocation(p);
				if (x != null && (last == null || x.getTime() > last.getTime())) last = x;
			} catch (Exception ignored) {
			}
		}
		for (String p : providers) {
			boolean on;
			try {
				on = lm.isProviderEnabled(p);
			} catch (Exception e) {
				on = false;
			}
			if (!on) continue;
			Location l = single(lm, p, LocationManager.GPS_PROVIDER.equals(p) ? 45 : 20);
			if (l != null) return l;
			CrashLog.log("Localização: " + p + " não respondeu");
		}
		return fresh(last);
	}

	@SuppressLint("MissingPermission")
	private Location single(LocationManager lm, String provider, int seconds) throws InterruptedException {
		AtomicReference<Location> got = new AtomicReference<>();
		CountDownLatch done = new CountDownLatch(1);
		CancellationSignal cancel = new CancellationSignal();
		try {
			if (Build.VERSION.SDK_INT >= 30) {
				// A resposta vem na thread principal: o tick roda em `io`, que fica
				// parado esperando aqui; com `io` a resposta só chegava depois do prazo.
				lm.getCurrentLocation(provider, cancel, ContextCompat.getMainExecutor(app), loc -> {
					got.set(loc);
					done.countDown();
				});
			} else {
				Handler h = new Handler(Looper.getMainLooper());
				h.post(() -> {
					try {
						lm.requestSingleUpdate(provider, loc -> {
							got.set(loc);
							done.countDown();
						}, Looper.getMainLooper());
					} catch (Exception e) {
						done.countDown();
					}
				});
			}
		} catch (Exception e) {
			CrashLog.log("Localização: " + provider + ": " + e);
			return null;
		}
		if (!done.await(seconds, TimeUnit.SECONDS)) cancel.cancel();
		return got.get();
	}

	private Location fresh(Location l) {
		if (l == null) return null;
		long age = System.currentTimeMillis() - l.getTime();
		return age < intervalMinutes() * 60_000L * 2 ? l : null;
	}

	// ---------- o que os contatos mandam ----------

	static boolean isLocationText(String t) {
		return t != null && (t.startsWith(MARK) || t.startsWith(MARK_STOP));
	}

	/** Guarda a última posição recebida do contato. Devolve a posição nova, ou null se não mudou. */
	double[] received(int contactId, String text, long time) {
		if (text.startsWith(MARK_STOP)) {
			prefs.edit().remove("loc_" + contactId).remove("at_" + contactId).apply();
			return null;
		}
		double[] pos = EstoaRules.parseLocation(text);
		if (pos == null) return null;
		try {
			JSONObject o = new JSONObject();
			o.put("lat", pos[0]);
			o.put("lon", pos[1]);
			if (pos[2] >= 0) o.put("acc", (int) pos[2]);
			o.put("time", time);
			String k = "loc_" + contactId;
			String old = engine.open(k, prefs.getString(k, null));
			if (old != null && new JSONObject(old).optLong("time") > time) return null;
			// Posição cifrada com a chave do banco, como o resto das Mensagens
			prefs.edit().putString(k, engine.seal(k, o.toString())).apply();
			return pos;
		} catch (Exception e) {
			CrashLog.log("Localização recebida inválida: " + e);
			return null;
		}
	}

	// ---------- locais marcados (pedido dele em 31/12) ----------
	//
	// Casa, Trabalho, Casa da mãe... marcados no Mapa. Quando a posição que um
	// contato compartilha entra num desses locais, o Estoa avisa. A conta é feita
	// aqui no celular, com a posição que já chega pelo Chat Seguro: sem servidor e
	// sem internet além do que o compartilhamento já usa. Os locais ficam cifrados.

	// ---------- locais que os contatos compartilham comigo ----------
	//
	// Guardados cifrados em "shared_in": chave "contato:id" -> {from, fromName, id,
	// name, lat, lon, r, state (offer | accepted | declined)}. O Mapa lê a lista,
	// mostra as ofertas e atualiza os locais aceitos. Quem marcou pode renomear,
	// mudar ou apagar: a atualização chega aqui e vale nos aceitos.

	private JSONObject sharedIn() {
		try {
			String s = engine.open("shared_in", prefs.getString("shared_in", null));
			return s == null ? new JSONObject() : new JSONObject(s);
		} catch (Exception e) {
			return new JSONObject();
		}
	}

	private void saveSharedIn(JSONObject o) {
		prefs.edit().putString("shared_in", engine.seal("shared_in", o.toString())).commit();
	}

	/** Chegou um local (ou a remoção dele). Devolve true se é uma oferta nova (vale avisar). */
	synchronized boolean placeIncoming(int contactId, String fromName, JSONObject p) {
		try {
			JSONObject all = sharedIn();
			String key = contactId + ":" + p.getString("id");
			JSONObject old = all.optJSONObject(key);
			if (p.optBoolean("del")) {
				if (old == null) return false;
				if ("accepted".equals(old.optString("state"))) {
					old.put("del", true);
					all.put(key, old);
				} else all.remove(key);
				saveSharedIn(all);
				return false;
			}
			String state = old == null ? "offer" : old.optString("state", "offer");
			JSONObject n = new JSONObject(p.toString());
			n.put("key", key);
			n.put("from", contactId);
			n.put("fromName", fromName);
			n.put("state", state);
			all.put(key, n);
			saveSharedIn(all);
			return old == null;
		} catch (Exception e) {
			CrashLog.log("Local recebido inválido: " + e);
			return false;
		}
	}

	synchronized org.json.JSONArray sharedPlaces() {
		org.json.JSONArray out = new org.json.JSONArray();
		JSONObject all = sharedIn();
		for (java.util.Iterator<String> it = all.keys(); it.hasNext(); ) {
			JSONObject o = all.optJSONObject(it.next());
			if (o != null && !"declined".equals(o.optString("state"))) out.put(o);
		}
		return out;
	}

	/** accept: aceita a oferta. !accept: recusa (as atualizações dela são ignoradas). forget: tira da lista (apagado no Mapa). */
	synchronized void answerPlace(String key, boolean accept, boolean forget) {
		try {
			JSONObject all = sharedIn();
			JSONObject o = all.optJSONObject(key);
			if (o == null) return;
			if (forget) all.remove(key);
			else {
				o.put("state", accept ? "accepted" : "declined");
				all.put(key, o);
			}
			saveSharedIn(all);
		} catch (Exception e) {
			CrashLog.log("Local: resposta: " + e);
		}
	}

	synchronized void setPlaces(String json) {
		prefs.edit().putString("places", engine.seal("places", json)).commit();
	}

	private JSONArray places() {
		try {
			String s = engine.open("places", prefs.getString("places", null));
			return s == null ? new JSONArray() : new JSONArray(s);
		} catch (Exception e) {
			return new JSONArray();
		}
	}

	static double meters(double lat1, double lon1, double lat2, double lon2) {
		double r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
		double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
		return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
	}

	/**
	 * O contato entrou ou saiu de um local marcado? Devolve {nome do local, "in" ou "out"}
	 * ou null. Para sair precisa ficar 50 m além do raio (o GPS oscila na borda).
	 */
	synchronized String[] placeChange(int contactId, double[] pos) {
		JSONArray list = places();
		String key = "at_" + contactId;
		String cur = engine.open(key, prefs.getString(key, null));
		if (cur == null) cur = "";
		double acc = pos.length > 2 && pos[2] >= 0 ? Math.min(pos[2], 100) : 0;
		String inside = null, insideName = null, curName = null;
		double best = Double.MAX_VALUE;
		boolean stillCur = false;
		for (int i = 0; i < list.length(); i++) {
			JSONObject pl = list.optJSONObject(i);
			if (pl == null) continue;
			String id = pl.optString("id");
			double r = Math.max(50, pl.optDouble("r", 200));
			double d = meters(pos[0], pos[1], pl.optDouble("lat"), pl.optDouble("lon"));
			if (id.equals(cur)) {
				curName = pl.optString("name");
				if (d <= r + 50 + acc) stillCur = true;
			}
			if (d <= r + Math.min(acc, r) && d < best) {
				best = d;
				inside = id;
				insideName = pl.optString("name");
			}
		}
		if (stillCur) return null;
		if (inside != null && !inside.equals(cur)) {
			prefs.edit().putString(key, engine.seal(key, inside)).apply();
			return new String[]{insideName, "in"};
		}
		if (!cur.isEmpty()) {
			prefs.edit().remove(key).apply();
			return curName != null ? new String[]{curName, "out"} : null;
		}
		return null;
	}

	JSONObject lastFrom(int contactId) {
		String s = engine.open("loc_" + contactId, prefs.getString("loc_" + contactId, null));
		if (s == null) return null;
		try {
			JSONObject o = new JSONObject(s);
			// Mais de 1 dia sem notícia: considera parado
			if (System.currentTimeMillis() - o.optLong("time") > 24 * 3600_000L) return null;
			return o;
		} catch (Exception e) {
			return null;
		}
	}
}
