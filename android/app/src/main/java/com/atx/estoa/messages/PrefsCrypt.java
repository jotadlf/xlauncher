package com.atx.estoa.messages;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * O que as Mensagens do Estoa guardam fora do banco do Briar (texto editado,
 * última posição dos contatos, segredo dos grupos) fica cifrado com uma chave
 * tirada da chave do banco, que por sua vez depende da senha e do chip de
 * segurança do celular (Keystore). Sem a senha, e fora deste celular, ninguém lê.
 *
 * v2: o nome da preferência entra como dado autenticado, então um valor não
 * pode ser trocado de lugar (posição de A aparecer como de B).
 */
public final class PrefsCrypt {

	static final String V1 = "v1:";
	static final String V2 = "v2:";
	private static final SecureRandom RANDOM = new SecureRandom();

	private PrefsCrypt() {}

	private static SecretKeySpec key(byte[] dbKey) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(dbKey, "HmacSHA256"));
		byte[] k = mac.doFinal("estoa-prefs-v1".getBytes(StandardCharsets.UTF_8));
		return new SecretKeySpec(k, "AES");
	}

	public static boolean isSealed(String v) {
		return v != null && (v.startsWith(V1) || v.startsWith(V2));
	}

	public static boolean isCurrent(String v) {
		return v != null && v.startsWith(V2);
	}

	public static String seal(byte[] dbKey, String name, String plain) throws Exception {
		byte[] iv = new byte[12];
		RANDOM.nextBytes(iv);
		Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
		c.init(Cipher.ENCRYPT_MODE, key(dbKey), new GCMParameterSpec(128, iv));
		c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
		byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
		byte[] out = new byte[iv.length + ct.length];
		System.arraycopy(iv, 0, out, 0, iv.length);
		System.arraycopy(ct, 0, out, iv.length, ct.length);
		return V2 + Base64.getEncoder().encodeToString(out);
	}

	/**
	 * legacy: aceitar valor sem cifra ou v1 (só até a migração terminar).
	 * Valor adulterado, trocado de lugar ou de outro celular volta null.
	 */
	public static String open(byte[] dbKey, String name, String v, boolean legacy) {
		if (v == null) return null;
		if (!isSealed(v)) return legacy ? v : null;
		boolean v2 = v.startsWith(V2);
		if (!v2 && !legacy) return null;
		try {
			byte[] in = Base64.getDecoder().decode(v.substring(3));
			if (in.length < 12 + 16) return null;
			Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
			c.init(Cipher.DECRYPT_MODE, key(dbKey), new GCMParameterSpec(128, in, 0, 12));
			if (v2) c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
			return new String(c.doFinal(in, 12, in.length - 12), StandardCharsets.UTF_8);
		} catch (Exception e) {
			return null;
		}
	}
}
