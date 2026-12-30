package com.atx.estoa.messages;

import android.util.Base64;

import com.atx.estoa.CrashLog;

import org.briarproject.bramble.api.plugin.Plugin;
import org.briarproject.bramble.api.plugin.TorConstants;
import org.briarproject.onionwrapper.TorWrapper;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import javax.net.SocketFactory;

/**
 * Convite único: só um celular lê o QR.
 *
 * O Briar precisa que cada lado tenha o link do outro. O QR do convite leva o
 * meu link, um endereço .onion temporário e um código de uso único. Quem lê
 * adiciona o meu link e manda o dele de volta por esse endereço (pelo Tor,
 * cifrado até aqui). Se o código bate, eu adiciono o link dele sozinho.
 *
 * Regras: vale 15 minutos, serve uma vez só, 5 códigos errados fecham o
 * convite. Sem o código ninguém é adicionado. O conteúdo não vai para o log.
 */
final class OneInvite {

	static final String CODE = "estoa-convite:";
	private static final long TTL_MS = 15 * 60_000L;
	private static final long SEND_FOR_MS = 8 * 60_000L;
	private static final int MAX_LINE = 4096, MAX_FAILS = 5;
	private static final Pattern ONION = Pattern.compile("^[a-z2-7]{56}$");

	interface Host {
		/** Adiciona quem leu o meu QR (o código já conferiu). */
		void addFromInvite(String link, String name) throws Exception;

		String myLink() throws Exception;

		String myName();

		/** A tela precisa atualizar; used = nome de quem entrou pelo meu QR. */
		void inviteChanged(String used);
	}

	static final class Parsed {
		final String link, onion, code;

		Parsed(String link, String onion, String code) {
			this.link = link;
			this.onion = onion;
			this.code = code;
		}
	}

	private final MessagesComponent c;
	private final Host host;
	private final ExecutorService io = Executors.newCachedThreadPool();
	private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
	private final SecureRandom random = new SecureRandom();

	// Lado de quem mostra o QR
	private ServerSocket ss;
	private TorWrapper tor;
	private String onion, code, text;
	private long until;
	private int fails;

	// Lado de quem leu: chave pública pendente -> sending | sent | old | failed
	private final Map<String, String> sendState = new ConcurrentHashMap<>();

	OneInvite(MessagesComponent c, Host host) {
		this.c = c;
		this.host = host;
	}

	// ---------- Quem mostra o QR ----------

	/** O convite que vale agora; abre um novo se não tiver ou se estiver no fim. */
	synchronized JSONObject current() throws Exception {
		long now = System.currentTimeMillis();
		if (text != null && now < until - 60_000) return out();
		close();
		TorWrapper t = torWrapper();
		byte[] b = new byte[16];
		random.nextBytes(b);
		ServerSocket s = new ServerSocket();
		s.bind(new InetSocketAddress("127.0.0.1", 0), 8);
		TorWrapper.HiddenServiceProperties hs;
		try {
			hs = t.publishHiddenService(s.getLocalPort(), 80, null);
		} catch (IOException e) {
			try { s.close(); } catch (IOException ignored) { }
			throw new Exception("O Tor não abriu o convite. Tente de novo em instantes.");
		}
		ss = s;
		tor = t;
		onion = hs.onion;
		code = b64(b);
		until = now + TTL_MS;
		fails = 0;
		JSONObject j = new JSONObject();
		j.put("l", host.myLink());
		j.put("o", onion);
		j.put("c", code);
		text = CODE + b64(j.toString().getBytes(StandardCharsets.UTF_8));
		final ServerSocket mine = s;
		io.execute(() -> acceptLoop(mine));
		timer.schedule(() -> {
			synchronized (OneInvite.this) {
				if (ss == mine) close();
			}
		}, TTL_MS, TimeUnit.MILLISECONDS);
		CrashLog.log("Convite único: aberto por 15 min");
		return out();
	}

	private JSONObject out() throws Exception {
		JSONObject o = new JSONObject();
		o.put("code", text);
		o.put("until", until);
		return o;
	}

	/** Fecha o convite: o QR para de servir. */
	synchronized void close() {
		final ServerSocket s = ss;
		final TorWrapper t = tor;
		final String on = onion;
		ss = null;
		tor = null;
		onion = null;
		code = null;
		text = null;
		until = 0;
		if (s != null) {
			try { s.close(); } catch (IOException ignored) { }
		}
		if (t != null && on != null) {
			io.execute(() -> {
				try {
					t.removeHiddenService(on);
				} catch (Throwable e) {
					CrashLog.log("Convite único: não deu para tirar o endereço do Tor");
				}
			});
		}
	}

	private void acceptLoop(ServerSocket s) {
		try {
			//noinspection InfiniteLoopStatement
			while (true) {
				Socket so = s.accept();
				io.execute(() -> handle(so, s));
			}
		} catch (IOException e) {
			// fechado: normal
		}
	}

	private void handle(Socket so, ServerSocket from) {
		try (Socket s = so) {
			s.setSoTimeout(30_000);
			String reply = answer(readLine(s.getInputStream()), from);
			OutputStream out = s.getOutputStream();
			out.write((reply + "\n").getBytes(StandardCharsets.UTF_8));
			out.flush();
		} catch (Throwable t) {
			CrashLog.log("Convite único: conexão caiu");
		}
	}

	private String answer(String line, ServerSocket from) {
		if (line == null) return "erro";
		String l, n, cd;
		try {
			JSONObject j = new JSONObject(line);
			l = j.optString("l");
			n = j.optString("n");
			cd = j.optString("c");
		} catch (Exception e) {
			return "erro";
		}
		synchronized (this) {
			if (ss != from || code == null || System.currentTimeMillis() > until) return "velho";
			if (!EstoaRules.same(code, cd)) {
				if (++fails >= MAX_FAILS) {
					CrashLog.log("Convite único: códigos errados demais, fechado");
					close();
				}
				return "nao";
			}
			close(); // uso único: fecha antes de adicionar
		}
		try {
			host.addFromInvite(l, n);
			CrashLog.log("Convite único: usado, contato adicionado sozinho");
			host.inviteChanged(EstoaRules.cleanName(n));
			return "ok";
		} catch (Exception e) {
			CrashLog.log("Convite único: link recebido não serviu");
			host.inviteChanged(null);
			return "erro";
		}
	}

	// ---------- Quem leu o QR ----------

	static boolean isInvite(String t) {
		return t != null && t.trim().startsWith(CODE);
	}

	static Parsed parse(String t) throws Exception {
		try {
			JSONObject j = new JSONObject(new String(unb64(t.trim().substring(CODE.length())), StandardCharsets.UTF_8));
			String l = j.optString("l"), o = j.optString("o"), cd = j.optString("c");
			if (!l.toLowerCase().startsWith("briar://") || !ONION.matcher(o).matches() || cd.length() < 16)
				throw new Exception();
			return new Parsed(l, o, cd);
		} catch (Exception e) {
			throw new Exception("Convite inválido");
		}
	}

	/** Manda o meu link de volta para quem mostrou o QR, tentando por alguns minutos. */
	void sendBack(Parsed p, String pendingKey) {
		sendState.put(pendingKey, "sending");
		host.inviteChanged(null);
		io.execute(() -> {
			long end = System.currentTimeMillis() + SEND_FOR_MS;
			String last = "failed";
			while (System.currentTimeMillis() < end) {
				try {
					String r = sendOnce(p);
					if ("ok".equals(r)) { last = "sent"; break; }
					if ("velho".equals(r) || "nao".equals(r)) { last = "old"; break; }
				} catch (Throwable e) {
					// o Tor leva um tempo para achar o endereço novo
				}
				try { Thread.sleep(15_000); } catch (InterruptedException e) { break; }
			}
			sendState.put(pendingKey, last);
			CrashLog.log("Convite único: volta " + last);
			host.inviteChanged(null);
		});
	}

	private String sendOnce(Parsed p) throws Exception {
		Plugin pl = c.pluginManager().getPlugin(TorConstants.ID);
		if (pl == null || pl.getState() != Plugin.State.ACTIVE) throw new IOException("tor");
		SocketFactory f = c.torSocketFactory();
		try (Socket s = f.createSocket(p.onion + ".onion", 80)) {
			s.setSoTimeout(60_000);
			JSONObject j = new JSONObject();
			j.put("c", p.code);
			j.put("l", host.myLink());
			j.put("n", host.myName());
			OutputStream out = s.getOutputStream();
			out.write((j.toString() + "\n").getBytes(StandardCharsets.UTF_8));
			out.flush();
			String r = readLine(s.getInputStream());
			return r == null ? "" : r.trim();
		}
	}

	String stateFor(String pendingKey) {
		return sendState.get(pendingKey);
	}

	void forget(String pendingKey) {
		sendState.remove(pendingKey);
	}

	void shutdown() {
		close();
		io.shutdownNow();
		timer.shutdownNow();
	}

	// ---------- Ajuda ----------

	private TorWrapper torWrapper() throws Exception {
		Plugin p = c.pluginManager().getPlugin(TorConstants.ID);
		if (p == null || p.getState() != Plugin.State.ACTIVE)
			throw new Exception("O Tor ainda está conectando. Espere um pouco.");
		for (Class<?> k = p.getClass(); k != null; k = k.getSuperclass())
			for (Field f : k.getDeclaredFields())
				if (TorWrapper.class.isAssignableFrom(f.getType())) {
					f.setAccessible(true);
					Object o = f.get(p);
					if (o != null) return (TorWrapper) o;
				}
		throw new Exception("Este Tor não abre convite único");
	}

	private static String readLine(InputStream in) throws IOException {
		ByteArrayOutputStream b = new ByteArrayOutputStream();
		int ch;
		while ((ch = in.read()) != -1) {
			if (ch == '\n') break;
			if (b.size() >= MAX_LINE) throw new IOException("grande demais");
			b.write(ch);
		}
		if (ch == -1 && b.size() == 0) return null;
		return new String(b.toByteArray(), StandardCharsets.UTF_8);
	}

	private static String b64(byte[] b) {
		return Base64.encodeToString(b, Base64.NO_WRAP | Base64.URL_SAFE);
	}

	private static byte[] unb64(String s) {
		return Base64.decode(s, Base64.NO_WRAP | Base64.URL_SAFE);
	}
}
