package com.atx.estoa.messages;

import android.util.Base64;

import androidx.annotation.Nullable;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * O que as Mensagens do Estoa guardam fora do banco do Briar (texto editado,
 * última posição dos contatos, segredo dos grupos) fica cifrado com uma chave
 * tirada da chave do banco. Sem a senha das Mensagens, ninguém lê.
 */
final class PrefsCrypt {

	static final String PREFIX = "v1:";
	private static final SecureRandom RANDOM = new SecureRandom();

	private PrefsCrypt() {}

	private static SecretKeySpec key(byte[] dbKey) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(dbKey, "HmacSHA256"));
		byte[] k = mac.doFinal("estoa-prefs-v1".getBytes(StandardCharsets.UTF_8));
		return new SecretKeySpec(k, "AES");
	}

	static boolean isSealed(@Nullable String v) {
		return v != null && v.startsWith(PREFIX);
	}

	static String seal(byte[] dbKey, String plain) throws Exception {
		byte[] iv = new byte[12];
		RANDOM.nextBytes(iv);
		Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
		c.init(Cipher.ENCRYPT_MODE, key(dbKey), new GCMParameterSpec(128, iv));
		byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
		byte[] out = new byte[iv.length + ct.length];
		System.arraycopy(iv, 0, out, 0, iv.length);
		System.arraycopy(ct, 0, out, iv.length, ct.length);
		return PREFIX + Base64.encodeToString(out, Base64.NO_WRAP);
	}

	/** Valor antigo (sem cifra) volta como está; valor adulterado volta null. */
	@Nullable
	static String open(byte[] dbKey, @Nullable String v) {
		if (v == null) return null;
		if (!isSealed(v)) return v;
		try {
			byte[] in = Base64.decode(v.substring(PREFIX.length()), Base64.NO_WRAP);
			if (in.length < 12 + 16) return null;
			Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
			c.init(Cipher.DECRYPT_MODE, key(dbKey), new GCMParameterSpec(128, in, 0, 12));
			return new String(c.doFinal(in, 12, in.length - 12), StandardCharsets.UTF_8);
		} catch (Exception e) {
			return null;
		}
	}
}
