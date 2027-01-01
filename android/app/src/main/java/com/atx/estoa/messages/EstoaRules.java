package com.atx.estoa.messages;

import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Regras das Mensagens do Estoa que não dependem do Android, para poderem ser
 * testadas no laboratório de ataque (JVM, dois perfis do núcleo do Briar).
 */
public final class EstoaRules {

	private EstoaRules() {}

	// ---------- Senha do Estoa ----------

	/** Regra dele: pelo menos 6, com 2 números, 2 letras e 2 caracteres especiais. null = ok. */
	public static String passwordProblem(String pw) {
		if (pw == null || pw.codePointCount(0, pw.length()) < 6) return "A senha precisa de 6 caracteres ou mais";
		int digits = 0, letters = 0, special = 0;
		for (int i = 0; i < pw.length(); ) {
			int c = pw.codePointAt(i);
			i += Character.charCount(c);
			if (Character.isDigit(c)) digits++;
			else if (Character.isLetter(c)) letters++;
			else if (!Character.isWhitespace(c) && !Character.isISOControl(c)) special++;
		}
		if (digits < 2 || letters < 2 || special < 2)
			return "A senha precisa de pelo menos 2 números, 2 letras e 2 caracteres especiais (como ! @ # $)";
		return null;
	}

	/** Espera depois de errar a senha: 3 erros livres, depois 30 s dobrando até 1 h. */
	public static long lockoutMs(int fails) {
		if (fails < 3) return 0;
		long ms = 30_000L << Math.min(fails - 3, 7);
		return Math.min(ms, 3_600_000L);
	}

	// ---------- Nomes vindos de fora ----------

	/** Tira caracteres de controle e de direção (RTL) e corta em 50 bytes UTF-8, como o Briar. */
	public static String cleanName(String s) {
		if (s == null) return "";
		StringBuilder b = new StringBuilder();
		for (int i = 0; i < s.length(); ) {
			int c = s.codePointAt(i);
			i += Character.charCount(c);
			int t = Character.getType(c);
			if (t == Character.CONTROL || t == Character.FORMAT || t == Character.LINE_SEPARATOR
					|| t == Character.PARAGRAPH_SEPARATOR || t == Character.UNASSIGNED || t == Character.PRIVATE_USE
					|| t == Character.SURROGATE) {
				b.append(' ');
				continue;
			}
			String add = new String(Character.toChars(c));
			if ((b.toString() + add).getBytes(StandardCharsets.UTF_8).length > 50) break;
			b.append(add);
		}
		return b.toString().replaceAll("\\s+", " ").trim();
	}

	// ---------- Mensagens de controle (apagar, editar, grupo) ----------

	public static final String DEL_MARK = "🗑️ Estoa · apagar mensagem";
	public static final String EDIT_MARK = "✏️ Estoa · editar mensagem";
	public static final String JOIN_MARK = "👥 Estoa · pedido para entrar no grupo";
	public static final String LOC_MARK = "📍 Estoa · localização";
	public static final String LOC_STOP = "📍 Estoa · parou de compartilhar a localização";
	/** Local marcado compartilhado (Casa, Casa da mãe...): quem marcou manda, o contato aceita (31/12). */
	public static final String PLACE_MARK = "📌 Estoa · local marcado";

	/** Pendências de apagar/editar guardadas por contato (mensagem que ainda não chegou). */
	public static final int MAX_PENDING_PER_CONTACT = 50;
	/** Texto editado: no máximo isso (o resto é cortado). */
	public static final int MAX_EDIT_CHARS = 4000;

	public static boolean isLocationText(String t) {
		return t != null && (t.startsWith(LOC_MARK) || t.startsWith(LOC_STOP));
	}

	public static boolean isControlText(String t) {
		return t != null && (t.startsWith(DEL_MARK) || t.startsWith(EDIT_MARK) || t.startsWith(JOIN_MARK)
				|| isLocationText(t) || isPlaceText(t));
	}

	public static boolean isPlaceText(String t) {
		return t != null && t.startsWith(PLACE_MARK);
	}

	private static final Pattern PLACE_ID = Pattern.compile("[A-Za-z0-9]{1,24}");

	/**
	 * Local recebido, conferido: {id, name, lat, lon, r, del}. null = inválido.
	 * Nome limpo (sem controles, até 40), raio de 50 a 1000 m, posição no mundo.
	 */
	public static org.json.JSONObject parsePlace(String text) {
		if (!isPlaceText(text) || text.length() > 1000) return null;
		int nl = text.indexOf('\n');
		if (nl < 0) return null;
		try {
			org.json.JSONObject in = new org.json.JSONObject(text.substring(nl + 1));
			String id = in.optString("id");
			if (!PLACE_ID.matcher(id).matches()) return null;
			org.json.JSONObject o = new org.json.JSONObject();
			o.put("id", id);
			if (in.optBoolean("del")) {
				o.put("del", true);
				return o;
			}
			String name = cleanName(in.optString("name"));
			if (name.length() > 40) name = name.substring(0, 40);
			if (name.isEmpty()) name = "Local";
			double lat = in.optDouble("lat", Double.NaN), lon = in.optDouble("lon", Double.NaN), r = in.optDouble("r", 250);
			if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
			if (!(r >= 50 && r <= 1000)) r = 250;
			o.put("name", name);
			o.put("lat", lat);
			o.put("lon", lon);
			o.put("r", Math.round(r));
			return o;
		} catch (Exception e) {
			return null;
		}
	}

	/** Texto do local para mandar pelo Chat Seguro. */
	public static String placeText(org.json.JSONObject p) {
		return PLACE_MARK + "\n" + p.toString();
	}

	/** Pedido de apagar/editar já lido. kind: "del" ou "edit". */
	public static final class Control {
		public final String kind, msgId, text;

		Control(String kind, String msgId, String text) {
			this.kind = kind;
			this.msgId = msgId;
			this.text = text;
		}
	}

	private static final Pattern MSG_ID = Pattern.compile("[A-Za-z0-9_-]{43}=?");

	/** null = controle inválido (ignora). O id tem que ser um MessageId do Briar em base64. */
	public static Control parseControl(String text) {
		if (text == null) return null;
		boolean del = text.startsWith(DEL_MARK), edit = text.startsWith(EDIT_MARK);
		if (!del && !edit) return null;
		String[] l = text.split("\n", 3);
		if (l.length < 2) return null;
		String id = l[1].trim();
		if (!MSG_ID.matcher(id).matches()) return null;
		if (del) return new Control("del", id, null);
		if (l.length < 3) return null;
		String t = l[2].trim();
		if (t.isEmpty()) return null;
		if (t.length() > MAX_EDIT_CHARS) t = t.substring(0, MAX_EDIT_CHARS);
		return new Control("edit", id, t);
	}

	/** O que fazer com um pedido de apagar/editar de um contato. */
	public enum Action { DELETE_NOW, REMEMBER_DELETE, SAVE_EDIT, IGNORE }

	/**
	 * found: a mensagem existe na conversa com quem pediu; theirs: foi essa pessoa que mandou.
	 * Nunca mexe em mensagem minha nem em mensagem de outra conversa.
	 */
	public static Action decide(Control c, boolean found, boolean theirs, int pendingFromContact) {
		if (c == null) return Action.IGNORE;
		if (found && !theirs) return Action.IGNORE;
		boolean roomForPending = pendingFromContact < MAX_PENDING_PER_CONTACT;
		if ("del".equals(c.kind)) return found ? Action.DELETE_NOW : (roomForPending ? Action.REMEMBER_DELETE : Action.IGNORE);
		if (!found && !roomForPending) return Action.IGNORE;
		return Action.SAVE_EDIT;
	}

	/** Pedido de entrada no grupo: [gid, segredo] ou null. */
	public static String[] parseJoin(String text) {
		if (text == null || !text.startsWith(JOIN_MARK)) return null;
		String[] lines = text.split("\n");
		String v = lines.length > 1 ? lines[1].trim() : "";
		int dot = v.indexOf('.');
		if (dot <= 0 || dot == v.length() - 1 || v.length() > 200) return null;
		return new String[]{v.substring(0, dot), v.substring(dot + 1)};
	}

	/** Comparação em tempo constante. */
	public static boolean same(String a, String b) {
		if (a == null || b == null) return false;
		return java.security.MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
	}

	// ---------- Localização recebida ----------

	private static final Pattern POS = Pattern.compile("(-?\\d{1,3}\\.\\d{1,10}),\\s*(-?\\d{1,3}\\.\\d{1,10})(?:\\s*±(\\d{1,7})\\s*m)?");

	/** [lat, lon, precisão(-1 = sem)] ou null se não for uma posição válida. */
	public static double[] parseLocation(String text) {
		if (text == null || !text.startsWith(LOC_MARK) || text.length() > 2000) return null;
		Matcher m = POS.matcher(text);
		if (!m.find()) return null;
		double lat, lon;
		try {
			lat = Double.parseDouble(m.group(1));
			lon = Double.parseDouble(m.group(2));
		} catch (NumberFormatException e) {
			return null;
		}
		if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
		double acc = m.group(3) == null ? -1 : Integer.parseInt(m.group(3));
		return new double[]{lat, lon, acc};
	}

	// ---------- Imagens recebidas ----------

	/** Tipo pela assinatura do arquivo; null se não for uma imagem aceita. */
	public static String imageType(byte[] d) {
		if (d == null) return null;
		if (d.length >= 3 && (d[0] & 0xff) == 0xff && (d[1] & 0xff) == 0xd8 && (d[2] & 0xff) == 0xff) return "image/jpeg";
		if (d.length >= 8 && (d[0] & 0xff) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return "image/png";
		if (d.length >= 6 && d[0] == 'G' && d[1] == 'I' && d[2] == 'F' && d[3] == '8') return "image/gif";
		if (d.length >= 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F'
				&& d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') return "image/webp";
		return null;
	}

	/** Dimensões aceitas para mostrar (evita imagem de 32 KB com 20000×20000 px). */
	public static boolean sizeOk(int w, int h) {
		return w > 0 && h > 0 && w <= 8192 && h <= 8192 && (long) w * h <= 16_000_000L;
	}
}
