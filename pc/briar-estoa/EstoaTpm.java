package org.briarproject.briar.headless.estoa;

import org.briarproject.bramble.api.crypto.KeyStrengthener;
import org.briarproject.bramble.api.crypto.SecretKey;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Estoa para PC: prende a chave das Mensagens ao TPM do computador, igual ao
 * Android Keystore no celular.
 *
 * A chave que sai da senha (scrypt) passa por um HMAC feito DENTRO do TPM com
 * uma chave que nunca sai dele. Copiar o disco para outro PC não adianta: sem
 * este TPM, a senha sozinha não abre o banco.
 *
 * Usa o tpm2-tools do sistema (/dev/tpmrm0). Os arquivos em key/tpm só servem
 * neste TPM; o pânico apaga a pasta key inteira e a chave some junto.
 *
 * Fica ligado quando o Estoa pede (ESTOA_TPM=1) ou quando a conta já foi presa
 * ao TPM (pasta key/tpm existe). Sem TPM nessas condições, a conta não abre.
 */
public final class EstoaTpm implements KeyStrengthener {

	private final File dir;

	private EstoaTpm(File dir) {
		this.dir = dir;
	}

	/** O Strengthener para esta conta, ou null quando a chave é só da senha. */
	public static KeyStrengthener from(File keyDir) {
		File dir = new File(keyDir, "tpm");
		if (dir.isDirectory() || "1".equals(System.getenv("ESTOA_TPM"))) return new EstoaTpm(dir);
		return null;
	}

	@Override
	public boolean isInitialised() {
		return new File(dir, "k.pub").isFile() && new File(dir, "k.priv").isFile();
	}

	@Override
	public synchronized SecretKey strengthenKey(SecretKey k) {
		File work = null;
		try {
			if (!isInitialised()) create();
			work = Files.createTempDirectory("estoa-tpm").toFile();
			String prim = new File(work, "p.ctx").getPath();
			String key = new File(work, "k.ctx").getPath();
			run(null, "tpm2_createprimary", "-Q", "-C", "o", "-g", "sha256", "-G", "ecc", "-c", prim);
			run(null, "tpm2_load", "-Q", "-C", prim, "-u", pub(), "-r", priv(), "-c", key);
			flush();
			byte[] out = run(k.getBytes(), "tpm2_hmac", "-c", key, "--hex");
			flush();
			byte[] mac = hex(new String(out, "US-ASCII").trim());
			if (mac.length != 32) throw new IllegalStateException("TPM: resposta inválida");
			return new SecretKey(mac);
		} catch (IOException | InterruptedException e) {
			throw new IllegalStateException("TPM indisponível: " + e.getMessage(), e);
		} finally {
			if (work != null) {
				File[] fs = work.listFiles();
				if (fs != null) for (File f : fs) f.delete();
				work.delete();
			}
		}
	}

	/** Cria a chave HMAC presa ao TPM (só a parte cifrada pelo TPM fica no disco). */
	private void create() throws IOException, InterruptedException {
		if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("sem pasta");
		File work = Files.createTempDirectory("estoa-tpm").toFile();
		try {
			String prim = new File(work, "p.ctx").getPath();
			File pubTmp = new File(dir, "k.pub.tmp");
			File privTmp = new File(dir, "k.priv.tmp");
			run(null, "tpm2_createprimary", "-Q", "-C", "o", "-g", "sha256", "-G", "ecc", "-c", prim);
			run(null, "tpm2_create", "-Q", "-C", prim, "-G", "hmac", "-u", pubTmp.getPath(), "-r", privTmp.getPath());
			flush();
			if (!privTmp.renameTo(new File(dir, "k.priv")) || !pubTmp.renameTo(new File(dir, "k.pub")))
				throw new IOException("não gravou a chave do TPM");
		} finally {
			File[] fs = work.listFiles();
			if (fs != null) for (File f : fs) f.delete();
			work.delete();
		}
	}

	private String pub() { return new File(dir, "k.pub").getPath(); }

	private String priv() { return new File(dir, "k.priv").getPath(); }

	/** Sem gerenciador de recursos (TPM de teste), libera os objetos temporários. */
	private static void flush() {
		try {
			run(null, "tpm2_flushcontext", "-t");
		} catch (Exception ignored) {
		}
	}

	private static byte[] run(byte[] stdin, String... cmd) throws IOException, InterruptedException {
		List<String> c = new ArrayList<>(Arrays.asList(cmd));
		c.set(0, tool(cmd[0]));
		ProcessBuilder pb = new ProcessBuilder(c);
		pb.redirectErrorStream(false);
		pb.redirectError(ProcessBuilder.Redirect.DISCARD);
		Process p = pb.start();
		try (OutputStream o = p.getOutputStream()) {
			if (stdin != null) o.write(stdin);
		}
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		try (InputStream in = p.getInputStream()) {
			byte[] buf = new byte[4096];
			int n;
			while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
		}
		if (!p.waitFor(60, TimeUnit.SECONDS)) {
			p.destroyForcibly();
			throw new IOException(cmd[0] + " demorou demais");
		}
		if (p.exitValue() != 0) throw new IOException(cmd[0] + " falhou");
		return out.toByteArray();
	}

	private static String tool(String name) {
		for (String d : new String[] {"/usr/bin/", "/usr/local/bin/", "/bin/"}) {
			File f = new File(d + name);
			if (f.canExecute()) return f.getPath();
		}
		return name;
	}

	private static byte[] hex(String s) {
		if (s.length() % 2 != 0) return new byte[0];
		byte[] b = new byte[s.length() / 2];
		for (int i = 0; i < b.length; i++) {
			int hi = Character.digit(s.charAt(2 * i), 16), lo = Character.digit(s.charAt(2 * i + 1), 16);
			if (hi < 0 || lo < 0) return new byte[0];
			b[i] = (byte) (hi << 4 | lo);
		}
		return b;
	}
}
