package org.briarproject.briar.messaging;

import com.atx.estoa.messages.EstoaRules;
import com.atx.estoa.messages.PrefsCrypt;

import org.briarproject.bramble.api.contact.ContactId;
import org.briarproject.bramble.api.crypto.CryptoComponent;
import org.briarproject.bramble.api.crypto.DecryptionException;
import org.briarproject.bramble.api.crypto.KeyStrengthener;
import org.briarproject.bramble.api.crypto.SecretKey;
import org.briarproject.bramble.api.sync.GroupId;
import org.briarproject.bramble.api.sync.MessageId;
import org.briarproject.bramble.test.BrambleIntegrationTest;
import org.briarproject.bramble.test.TestDatabaseConfigModule;
import org.briarproject.bramble.test.TestTransportConnectionReader;
import org.briarproject.bramble.test.TestTransportConnectionWriter;
import org.briarproject.briar.api.attachment.AttachmentHeader;
import org.briarproject.briar.api.avatar.AvatarManager;
import org.briarproject.briar.api.conversation.ConversationMessageHeader;
import org.briarproject.briar.api.messaging.MessagingConstants;
import org.briarproject.briar.api.messaging.PrivateMessage;
import org.briarproject.briar.api.messaging.PrivateMessageHeader;
import org.briarproject.briar.test.BriarIntegrationTest;
import org.briarproject.briar.test.BriarIntegrationTestComponent;
import org.briarproject.briar.test.DaggerBriarIntegrationTestComponent;
import org.junit.AfterClass;
import org.junit.Before;
import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileWriter;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import static java.util.Collections.emptyList;
import static java.util.concurrent.TimeUnit.MILLISECONDS;
import static org.briarproject.bramble.test.TestPluginConfigModule.SIMPLEX_TRANSPORT_ID;
import static org.briarproject.briar.api.autodelete.AutoDeleteConstants.NO_AUTO_DELETE_TIMER;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * Laboratório de ataque do Estoa: três perfis reais do núcleo do Briar
 * (c0 = vítima, c1 = atacante, c2 = amigo da vítima), mensagens indo de
 * verdade pelo protocolo (stream cifrado do Bramble). As regras do Estoa
 * (EstoaRules, PrefsCrypt) são as mesmas classes do app.
 */
public class EstoaAtaqueTest extends BriarIntegrationTest<BriarIntegrationTestComponent> {

	private static final List<String> EVIDENCIA = new ArrayList<>();
	private static final SecureRandom RND = new SecureRandom();

	private static void ev(String s) {
		System.out.println("[ATAQUE] " + s);
		synchronized (EVIDENCIA) {
			EVIDENCIA.add(s);
		}
	}

	@AfterClass
	public static void salvar() throws Exception {
		File f = new File("build/estoa-ataque.txt");
		f.getParentFile().mkdirs();
		try (FileWriter w = new FileWriter(f, true)) {
			for (String s : EVIDENCIA) w.write(s + "\n");
		}
	}

	@Override
	protected void createComponents() {
		BriarIntegrationTestComponent component = DaggerBriarIntegrationTestComponent.builder().build();
		BriarIntegrationTestComponent.Helper.injectEagerSingletons(component);
		component.inject(this);
		c0 = DaggerBriarIntegrationTestComponent.builder()
				.testDatabaseConfigModule(new TestDatabaseConfigModule(t0Dir)).build();
		BriarIntegrationTestComponent.Helper.injectEagerSingletons(c0);
		c1 = DaggerBriarIntegrationTestComponent.builder()
				.testDatabaseConfigModule(new TestDatabaseConfigModule(t1Dir)).build();
		BriarIntegrationTestComponent.Helper.injectEagerSingletons(c1);
		c2 = DaggerBriarIntegrationTestComponent.builder()
				.testDatabaseConfigModule(new TestDatabaseConfigModule(t2Dir)).build();
		BriarIntegrationTestComponent.Helper.injectEagerSingletons(c2);
	}

	@Before
	@Override
	public void setUp() throws Exception {
		super.setUp();
	}

	// ---------- ajudantes ----------

	private PrivateMessage send(BriarIntegrationTestComponent from, ContactId to, String text) throws Exception {
		GroupId g = from.getMessagingManager().getConversationId(to);
		PrivateMessage m = from.getPrivateMessageFactory().createPrivateMessage(g,
				from.getClock().currentTimeMillis(), text, emptyList(), NO_AUTO_DELETE_TIMER);
		from.getMessagingManager().addLocalMessage(m);
		return m;
	}

	private List<ConversationMessageHeader> headers(BriarIntegrationTestComponent c, ContactId id) throws Exception {
		return new ArrayList<>(c.getConversationManager().getMessageHeaders(id));
	}

	private static String rep(String x, int n) {
		StringBuilder b = new StringBuilder();
		for (int i = 0; i < n; i++) b.append(x);
		return b.toString();
	}

	private static String b64(byte[] b) {
		return Base64.getUrlEncoder().encodeToString(b);
	}

	/** Igual ao MessagesEngine.onControl (mesmas regras do EstoaRules), com as preferências num Map. */
	private static final class Vitima {
		final BriarIntegrationTestComponent c;
		final Map<String, Object> prefs = new HashMap<>();

		Vitima(BriarIntegrationTestComponent c) {
			this.c = c;
		}

		int pendingFrom(int id) {
			int n = 0;
			for (String k : prefs.keySet())
				if (k.startsWith("d_" + id + "_") || k.startsWith("pe_" + id + "_")) n++;
			return n;
		}

		EstoaRules.Action onControl(ContactId from, String text) throws Exception {
			EstoaRules.Control ctl = EstoaRules.parseControl(text);
			if (ctl == null) return EstoaRules.Action.IGNORE;
			MessageId target = new MessageId(Base64.getUrlDecoder().decode(ctl.msgId));
			boolean found = false, theirs = false;
			for (ConversationMessageHeader h : c.getConversationManager().getMessageHeaders(from))
				if (h.getId().equals(target)) {
					found = true;
					theirs = !h.isLocal();
				}
			int id = from.getInt();
			EstoaRules.Action a = EstoaRules.decide(ctl, found, theirs, found ? 0 : pendingFrom(id));
			switch (a) {
				case DELETE_NOW:
					c.getConversationManager().deleteMessages(from, Collections.singletonList(target));
					break;
				case REMEMBER_DELETE:
					prefs.put("d_" + id + "_" + ctl.msgId, true);
					break;
				case SAVE_EDIT:
					prefs.put((found ? "e_" : "pe_") + id + "_" + ctl.msgId, ctl.text);
					break;
				default:
			}
			return a;
		}

		/** O texto que a tela mostraria (igual ao MessagesEngine.messages()). */
		String shown(ContactId conv, ConversationMessageHeader h) throws Exception {
			String mid = b64(h.getId().getBytes());
			int id = conv.getInt();
			String t = c.getMessagingManager().getMessageText(h.getId());
			if (h.isLocal()) {
				Object o = prefs.get("o_" + id + "_" + mid);
				return o != null ? (String) o : t;
			}
			if (prefs.containsKey("d_" + id + "_" + mid)) return null;
			Object e = prefs.get("e_" + id + "_" + mid);
			if (e == null) e = prefs.get("pe_" + id + "_" + mid);
			return e != null ? (String) e : t;
		}
	}

	// ---------- 1. Controles de apagar/editar ----------

	@Test
	public void controlesForjados() throws Exception {
		Vitima v = new Vitima(c0);
		ContactId atacante = contactId1From0, amigo = contactId2From0;

		PrivateMessage minha = send(c0, contactId1From0, "mensagem da vítima");
		syncMessage(c0, c1, contactId1From0, 1, true);
		PrivateMessage doAmigo = send(c2, contactId0From2, "mensagem do amigo");
		syncMessage(c2, c0, contactId0From2, 1, true);
		PrivateMessage doAtacante = send(c1, contactId0From1, "mensagem do atacante");
		syncMessage(c1, c0, contactId0From1, 1, true);

		String idMinha = b64(minha.getMessage().getId().getBytes());
		String idAmigo = b64(doAmigo.getMessage().getId().getBytes());
		String idAtacante = b64(doAtacante.getMessage().getId().getBytes());

		String[] payloads = {
				EstoaRules.DEL_MARK + "\n" + idMinha,                         // apagar mensagem da vítima
				EstoaRules.EDIT_MARK + "\n" + idMinha + "\nTEXTO FORJADO",    // editar mensagem da vítima
				EstoaRules.DEL_MARK + "\n" + idAmigo,                         // apagar mensagem de outra conversa
				EstoaRules.EDIT_MARK + "\n" + idAmigo + "\nFORJADO NO AMIGO", // editar em outra conversa
				EstoaRules.DEL_MARK,                                          // sem id
				EstoaRules.EDIT_MARK + "\n" + idMinha,                        // editar sem texto
				EstoaRules.DEL_MARK + "\n../../etc",                          // id lixo
				EstoaRules.DEL_MARK + "\n" + idMinha.substring(0, 20),        // id curto
				EstoaRules.EDIT_MARK + "\n\u202e" + idMinha + "\nX",          // unicode antes do id
				EstoaRules.EDIT_MARK + "\n" + idMinha + "\n\u0000\u202e" + rep("A", 20000),
		};
		for (String p : payloads) {
			send(c1, contactId0From1, p);
			syncMessage(c1, c0, contactId0From1, 1, true);
			EstoaRules.Action a = v.onControl(atacante, p);
			ev("Controle forjado [" + p.substring(0, Math.min(p.length(), 50)).replace("\n", "\\n") + "…] → " + a);
		}

		// A mensagem da vítima continua, com o texto original
		boolean achou = false;
		for (ConversationMessageHeader h : headers(c0, atacante))
			if (h.getId().equals(minha.getMessage().getId())) {
				achou = true;
				assertEquals("mensagem da vítima", v.shown(atacante, h));
			}
		assertTrue("mensagem da vítima sumiu", achou);
		// A mensagem do amigo continua, sem edição, na conversa do amigo
		achou = false;
		for (ConversationMessageHeader h : headers(c0, amigo))
			if (h.getId().equals(doAmigo.getMessage().getId())) {
				achou = true;
				assertEquals("mensagem do amigo", v.shown(amigo, h));
			}
		assertTrue("mensagem do amigo sumiu", achou);
		ev("RESULTADO: mensagens da vítima e do amigo intactas depois de " + payloads.length + " controles forjados");

		// Controle legítimo: o atacante apaga a própria mensagem (deve funcionar)
		EstoaRules.Action a = v.onControl(atacante, EstoaRules.DEL_MARK + "\n" + idAtacante);
		assertEquals(EstoaRules.Action.DELETE_NOW, a);
		for (ConversationMessageHeader h : headers(c0, atacante))
			assertFalse(h.getId().equals(doAtacante.getMessage().getId()));
		ev("Controle legítimo (apagar a própria mensagem) → apagou, como esperado");

		// Replay do mesmo apagar: nada quebra
		assertEquals(EstoaRules.Action.REMEMBER_DELETE, v.onControl(atacante, EstoaRules.DEL_MARK + "\n" + idAtacante));
		ev("Replay do apagar: vira pendência inofensiva (só vale para mensagem do próprio atacante)");
	}

	@Test
	public void apagarAntesDeChegar() throws Exception {
		Vitima v = new Vitima(c0);
		// O atacante calcula o id da própria mensagem futura e manda o apagar antes
		GroupId g = c1.getMessagingManager().getConversationId(contactId0From1);
		PrivateMessage futura = c1.getPrivateMessageFactory().createPrivateMessage(g,
				c1.getClock().currentTimeMillis() + 5000, "vai sumir", emptyList(), NO_AUTO_DELETE_TIMER);
		String id = b64(futura.getMessage().getId().getBytes());
		send(c1, contactId0From1, EstoaRules.DEL_MARK + "\n" + id);
		syncMessage(c1, c0, contactId0From1, 1, true);
		assertEquals(EstoaRules.Action.REMEMBER_DELETE, v.onControl(contactId1From0, EstoaRules.DEL_MARK + "\n" + id));
		c1.getMessagingManager().addLocalMessage(futura);
		syncMessage(c1, c0, contactId0From1, 1, true);
		for (ConversationMessageHeader h : headers(c0, contactId1From0))
			if (h.getId().equals(futura.getMessage().getId())) assertNull(v.shown(contactId1From0, h));
		ev("Reordenação (apagar antes da mensagem): a mensagem do atacante some ao chegar; só vale para mensagem dele");
	}

	@Test
	public void floodDePendencias() throws Exception {
		Vitima v = new Vitima(c0);
		int aceitos = 0;
		long t0 = System.nanoTime();
		for (int i = 0; i < 2000; i++) {
			byte[] r = new byte[32];
			RND.nextBytes(r);
			String p = (i % 2 == 0 ? EstoaRules.DEL_MARK + "\n" + b64(r) : EstoaRules.EDIT_MARK + "\n" + b64(r) + "\n" + rep("X", 30000));
			EstoaRules.Action a = v.onControl(contactId1From0, p);
			if (a != EstoaRules.Action.IGNORE) aceitos++;
		}
		long ms = (System.nanoTime() - t0) / 1_000_000;
		long bytes = 0;
		for (Object o : v.prefs.values()) if (o instanceof String) bytes += ((String) o).length();
		ev("Flood: 2000 controles com ids aleatórios (metade com 30 KB de texto) → " + aceitos + " guardados, "
				+ bytes / 1024 + " KB de texto, " + ms + " ms");
		assertTrue(aceitos <= EstoaRules.MAX_PENDING_PER_CONTACT);
		assertTrue(bytes <= (long) EstoaRules.MAX_PENDING_PER_CONTACT * EstoaRules.MAX_EDIT_CHARS);
		ev("Antes da 2ª rodada não havia teto: seriam 2000 entradas e ~29 MB de texto nas preferências");
	}

	@Test
	public void floodDeMensagensNoNucleo() throws Exception {
		long t0 = System.nanoTime();
		int n = 300;
		for (int i = 0; i < n; i++) send(c1, contactId0From1, "flood " + i + " " + rep("Y", 1000));
		syncMessage(c1, c0, contactId0From1, n, true);
		long ms = (System.nanoTime() - t0) / 1_000_000;
		assertEquals(n, headers(c0, contactId1From0).size());
		ev("Flood de " + n + " mensagens de 1 KB: núcleo entregou todas em " + ms + " ms (sem travar; só enche a conversa)");
	}

	@Test
	public void textoGiganteBarrado() throws Exception {
		GroupId g = c1.getMessagingManager().getConversationId(contactId0From1);
		String enorme = rep("Z", MessagingConstants.MAX_PRIVATE_MESSAGE_TEXT_LENGTH + 1);
		boolean barrou = false;
		try {
			c1.getPrivateMessageFactory().createPrivateMessage(g, c1.getClock().currentTimeMillis(), enorme,
					emptyList(), NO_AUTO_DELETE_TIMER);
		} catch (IllegalArgumentException e) {
			barrou = true;
		}
		assertTrue(barrou);
		ev("Texto acima de " + MessagingConstants.MAX_PRIVATE_MESSAGE_TEXT_LENGTH + " letras: o núcleo recusa (o validador da vítima também recusa mensagem crua maior que 32 KiB)");
	}

	// ---------- 2. Imagens e fotos de perfil ----------

	@Test
	public void fotoDePerfilComTipoMalicioso() throws Exception {
		String tipo = "image/jpeg), url(https://atacante.invalid/ip";
		byte[] png = new byte[64];
		png[0] = (byte) 0x89; png[1] = 'P'; png[2] = 'N'; png[3] = 'G';
		AvatarManager am = c1.getAvatarManager();
		am.addAvatar(tipo, new ByteArrayInputStream(png));
		syncMessage(c1, c0, contactId0From1, 1, true);
		AttachmentHeader h = c0.getDatabaseComponent().transactionWithResult(true,
				txn -> c0.getAvatarManager().getAvatarHeader(txn, contact1From0));
		assertNotNull(h);
		ev("Foto de perfil com tipo '" + tipo + "': o núcleo do Briar ACEITA e entrega (tipo chega igual: "
				+ tipo.equals(h.getContentType()) + ")");
		String seguro = EstoaRules.imageType(png);
		assertEquals("image/png", seguro);
		ev("Estoa 0.1.98+: o tipo vem dos bytes (" + seguro + "); o texto do atacante nunca entra na tela");
		byte[] lixo = "<svg onload=alert(1)>".getBytes(StandardCharsets.UTF_8);
		assertNull(EstoaRules.imageType(lixo));
		ev("SVG/HTML disfarçado de imagem: recusado");
		assertFalse(EstoaRules.sizeOk(20000, 20000));
		assertTrue(EstoaRules.sizeOk(1000, 1000));
		ev("Imagem de 20000×20000 px (cabe em 32 KB): recusada antes de ir para a tela");
	}

	// ---------- 3. Grupo por QR ----------

	@Test
	public void pedidoDeEntradaForjado() {
		String segredo = b64(new byte[16]).substring(0, 22);
		String[] ruins = {
				EstoaRules.JOIN_MARK,
				EstoaRules.JOIN_MARK + "\n",
				EstoaRules.JOIN_MARK + "\ngrupo.",
				EstoaRules.JOIN_MARK + "\n.segredo",
				EstoaRules.JOIN_MARK + "\ngrupo." + rep("x", 5000),
				EstoaRules.JOIN_MARK + "\ngrupo.errado",
		};
		int convidou = 0;
		for (String r : ruins) {
			String[] j = EstoaRules.parseJoin(r);
			if (j != null && EstoaRules.same(segredo, j[1])) convidou++;
		}
		assertEquals(0, convidou);
		String[] ok = EstoaRules.parseJoin(EstoaRules.JOIN_MARK + "\ngrupo." + segredo);
		assertTrue(ok != null && EstoaRules.same(segredo, ok[1]));
		ev("Pedido de entrada em grupo: " + ruins.length + " pedidos forjados/malformados → 0 convites; com o segredo certo → convite");
	}

	// ---------- 4. Localização ----------

	@Test
	public void localizacaoMalformada() {
		String m = EstoaRules.LOC_MARK + "\n";
		String[] ruins = {m + "999.0, 1.0", m + "NaN, NaN", m + "Infinity, 1.0", m + "-90.1, 0.0", m + "1.0, 180.5",
				m + "١٢.٣٤, ١٢.٣٤", m + rep("9", 400) + ".0, 1.0", m + "1.0, 1.0 ±99999999999 m", m + rep("1.0,", 1000),
				"texto comum -16.7, -51.9"};
		for (String r : ruins) {
			double[] p;
			try {
				p = EstoaRules.parseLocation(r);
			} catch (Throwable t) {
				throw new AssertionError("quebrou com " + r.substring(0, 30) + ": " + t);
			}
			if (p != null) assertTrue(p[0] >= -90 && p[0] <= 90 && p[1] >= -180 && p[1] <= 180);
		}
		assertNotNull(EstoaRules.parseLocation(m + "-16.678901, -51.123456 ±12 m"));
		ev("Localização: " + ruins.length + " posições malformadas → nenhuma quebra e nenhuma fora do planeta");
	}

	// ---------- 5. Nomes ----------

	@Test
	public void nomesMaliciosos() {
		String[] ruins = {"\u202eaçnaib", rep("A", 5000), "linha\nquebrada\r\n", "\u0000\u0007bip", rep("👨‍👩‍👧‍👦", 40), "<img src=x onerror=alert(1)>"};
		for (String r : ruins) {
			String c = EstoaRules.cleanName(r);
			assertTrue(c.getBytes(StandardCharsets.UTF_8).length <= 50);
			assertFalse(c.contains("\u202e") || c.contains("\n") || c.contains("\u0000"));
		}
		ev("Nomes: RTL, 5000 letras, quebra de linha e controle → limpos e cortados em 50 bytes (HTML é texto, o React não executa)");
	}

	// ---------- 6. Rede: MITM, adulteração e replay no transporte ----------

	private byte[] stream(String text) throws Exception {
		send(c1, contactId0From1, text);
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		BrambleIntegrationTest.waitForEvents(c1);
		TestTransportConnectionWriter w = new TestTransportConnectionWriter(out, false);
		c1.getConnectionManager().manageOutgoingConnection(contactId0From1, SIMPLEX_TRANSPORT_ID, w);
		w.getDisposedLatch().await(TIMEOUT, MILLISECONDS);
		return out.toByteArray();
	}

	private int count(String text) throws Exception {
		int n = 0;
		for (ConversationMessageHeader h : headers(c0, contactId1From0)) {
			String t = c0.getMessagingManager().getMessageText(h.getId());
			if (text.equals(t)) n++;
		}
		return n;
	}

	private void feed(byte[] b, long waitMs) throws Exception {
		c0.getConnectionManager().manageIncomingConnection(SIMPLEX_TRANSPORT_ID,
				new TestTransportConnectionReader(new ByteArrayInputStream(b)));
		Thread.sleep(waitMs);
		BrambleIntegrationTest.waitForEvents(c0);
	}

	@Test
	public void adulteracaoNoTransporte() throws Exception {
		byte[] s1 = stream("primeira, passa pelo intruso");
		String texto = new String(s1, StandardCharsets.ISO_8859_1);
		assertFalse(texto.contains("intruso"));
		ev("Intruso na rede lê " + s1.length + " bytes do stream: o texto não aparece (cifrado pelo Bramble)");

		byte[] mexido = s1.clone();
		mexido[mexido.length / 2] ^= 0x40;
		feed(mexido, 2500);
		int a = count("primeira, passa pelo intruso");
		ev("Stream com 1 bit trocado no meio: a vítima entregou " + a + " mensagem(ns)");
		assertEquals(0, a);

		byte[] s2 = stream("segunda, cortada");
		feed(java.util.Arrays.copyOf(s2, Math.min(40, s2.length)), 1500);
		int b = count("segunda, cortada");
		ev("Stream cortado (40 bytes): entregou " + b);
		assertEquals(0, b);

		byte[] s3 = stream("terceira, inteira");
		feed(s3, 2500);
		int c = count("terceira, inteira");
		feed(s3, 2500);
		int d = count("terceira, inteira");
		ev("Stream inteiro: entregou " + c + "; o mesmo stream repetido (replay): continua " + d);
		assertEquals(1, c);
		assertEquals(1, d);
	}

	// ---------- Forense: o que fica no disco ----------

	private static int hits(File f, byte[] needle) throws Exception {
		if (f.isDirectory()) {
			int n = 0;
			File[] kids = f.listFiles();
			if (kids != null) for (File k : kids) n += hits(k, needle);
			return n;
		}
		byte[] data = java.nio.file.Files.readAllBytes(f.toPath());
		int n = 0;
		outer:
		for (int i = 0; i + needle.length <= data.length; i++) {
			for (int j = 0; j < needle.length; j++) if (data[i + j] != needle[j]) continue outer;
			n++;
		}
		return n;
	}

	@Test
	public void forenseNoBanco() throws Exception {
		String marca = "MARCADOR-FORENSE-7Q9X";
		PrivateMessage m = send(c1, contactId0From1, marca + " mensagem secreta");
		syncMessage(c1, c0, contactId0From1, 1, true);
		// Controle: o scanner acha a marca num arquivo sem cifra
		File controle = new File(t0Dir.getParentFile(), "controle.txt");
		java.nio.file.Files.write(controle.toPath(), (marca + " em texto puro").getBytes(StandardCharsets.UTF_8));
		assertEquals(1, hits(controle, marca.getBytes(StandardCharsets.UTF_8)));
		byte[] u8 = marca.getBytes(StandardCharsets.UTF_8);
		byte[] u16 = marca.getBytes(StandardCharsets.UTF_16BE);
		int antes = hits(t0Dir, u8) + hits(t0Dir, u16);
		ev("Perícia na pasta do banco da vítima com a mensagem guardada: " + antes + " ocorrência(s) da marca (o scanner acha a marca num arquivo comum)");
		assertEquals(0, antes);
		c0.getConversationManager().deleteMessages(contactId1From0, Collections.singletonList(m.getMessage().getId()));
		c0.getLifecycleManager().stopServices();
		c0.getLifecycleManager().waitForShutdown();
		int depois = hits(t0Dir, u8) + hits(t0Dir, u16);
		ev("Depois de apagar a mensagem e fechar o banco (SHUTDOWN COMPACT): " + depois + " ocorrência(s); páginas livres só têm dados cifrados");
		assertEquals(0, depois);
	}

	// ---------- 7. Acesso físico: senha, chip e preferências ----------

	@Test
	public void forcaBrutaDaSenha() throws Exception {
		CryptoComponent cc = crypto;
		byte[] chaveDoBanco = new byte[32];
		RND.nextBytes(chaveDoBanco);
		// Simula o chip (Keystore): HMAC com uma chave que não sai do aparelho
		byte[] chip = new byte[32];
		RND.nextBytes(chip);
		KeyStrengthener ks = new KeyStrengthener() {
			@Override public boolean isInitialised() { return true; }
			@Override public SecretKey strengthenKey(SecretKey k) {
				try {
					Mac mac = Mac.getInstance("HmacSHA256");
					mac.init(new SecretKeySpec(chip, "HmacSHA256"));
					return new SecretKey(mac.doFinal(k.getBytes()));
				} catch (Exception e) {
					throw new RuntimeException(e);
				}
			}
		};
		String senha = "ab12!@";
		long t0 = System.nanoTime();
		byte[] cifrado = cc.encryptWithPassword(chaveDoBanco, senha, ks);
		long criar = (System.nanoTime() - t0) / 1_000_000;
		int n = 5;
		t0 = System.nanoTime();
		for (int i = 0; i < n; i++) {
			try {
				cc.decryptWithPassword(cifrado, "xx" + i + "!@a", ks);
			} catch (DecryptionException ignored) {
			}
		}
		double porChute = (System.nanoTime() - t0) / 1e6 / n;
		ev(String.format("Força bruta no próprio celular (com o chip): %.0f ms por chute = %.1f chutes/s por núcleo (scrypt calibrado para ~1 s; criar levou %d ms)",
				porChute, 1000 / porChute, criar));
		// Cópia da pasta para outro computador: sem o chip, nem a senha certa abre
		boolean abriu = true;
		try {
			cc.decryptWithPassword(cifrado, senha, null);
		} catch (DecryptionException e) {
			abriu = false;
		}
		assertFalse(abriu);
		ev("Pasta copiada para outro computador: nem a SENHA CERTA abre sem o chip do celular → força bruta fora do aparelho impossível");
		assertNotNull(cc.decryptWithPassword(cifrado, senha, ks));
		// Espera crescente do app
		StringBuilder b = new StringBuilder();
		long total = 0;
		for (int f = 1; f <= 12; f++) {
			total += EstoaRules.lockoutMs(f);
			b.append(f).append("º erro: ").append(EstoaRules.lockoutMs(f) / 1000).append(" s; ");
		}
		ev("Espera depois de errar a senha pela tela: " + b + "→ depois de 11 erros, no máximo 1 chute por hora");
		// Espaço da senha mínima permitida
		ev("Senha mínima (6, com 2 números, 2 letras e 2 símbolos): ~" + String.format("%.1e", Math.pow(10, 2) * Math.pow(52, 2) * Math.pow(32, 2) * 90)
				+ " combinações no padrão mais fraco → ~" + String.format("%.0f", Math.pow(10, 2) * Math.pow(52, 2) * Math.pow(32, 2) * 90 / (1000 / porChute) / 86400 / 365)
				+ " anos a 1 chute/s; pela tela, com a espera, bem mais");
		assertNull(EstoaRules.passwordProblem("ab12!@"));
		assertNotNull(EstoaRules.passwordProblem("abc123"));
		assertNotNull(EstoaRules.passwordProblem("12345678"));
		assertNotNull(EstoaRules.passwordProblem("a1!"));
	}

	@Test
	public void preferenciasAdulteradas() throws Exception {
		byte[] k = new byte[32];
		RND.nextBytes(k);
		String locA = PrefsCrypt.seal(k, "loc_1", "{\"lat\":-16.7,\"lon\":-51.9}");
		assertEquals("{\"lat\":-16.7,\"lon\":-51.9}", PrefsCrypt.open(k, "loc_1", locA, false));
		assertNull(PrefsCrypt.open(k, "loc_2", locA, false));
		ev("Posição de A copiada para B na pasta do app: recusada (nome da preferência autenticado)");
		assertNull(PrefsCrypt.open(k, "e_1_x", "texto plantado sem cifra", false));
		ev("Edição falsa plantada sem cifra depois da migração: ignorada");
		byte[] outra = new byte[32];
		RND.nextBytes(outra);
		assertNull(PrefsCrypt.open(outra, "loc_1", locA, false));
		ev("Valor cifrado lido com outra chave (outro celular/perfil): ilegível");
		String adult = locA.substring(0, locA.length() - 6) + "AAAAAA";
		assertNull(PrefsCrypt.open(k, "loc_1", adult, false));
		ev("Valor cifrado com bytes trocados: recusado");
	}
}
