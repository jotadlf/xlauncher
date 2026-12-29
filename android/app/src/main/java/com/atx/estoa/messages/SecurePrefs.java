package com.atx.estoa.messages;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.atx.estoa.CrashLog;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Valores cifrados com AES-256-GCM. A chave é criada dentro do Android
 * Keystore e não sai de lá: copiar o arquivo do celular não revela nada.
 * O nome do campo entra na autenticação, então um valor não serve em outro.
 */
final class SecurePrefs {

	private static final String ALIAS = "estoa_familia";
	private static final String V1 = "v1:";
	private static final int IV = 12;

	private final SharedPreferences prefs;

	SecurePrefs(SharedPreferences prefs) {
		this.prefs = prefs;
	}

	private static synchronized SecretKey key() throws Exception {
		KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
		ks.load(null);
		SecretKey k = (SecretKey) ks.getKey(ALIAS, null);
		if (k != null) return k;
		KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
		g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
				.setKeySize(256)
				.setBlockModes(KeyProperties.BLOCK_MODE_GCM)
				.setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
				.build());
		return g.generateKey();
	}

	/** Se não der para cifrar, não grava: nunca cai para texto aberto. */
	void put(String name, String value) {
		try {
			Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
			c.init(Cipher.ENCRYPT_MODE, key());
			c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
			byte[] iv = c.getIV();
			byte[] ct = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
			byte[] all = new byte[iv.length + ct.length];
			System.arraycopy(iv, 0, all, 0, iv.length);
			System.arraycopy(ct, 0, all, iv.length, ct.length);
			prefs.edit().putString(name, V1 + Base64.encodeToString(all, Base64.NO_WRAP)).apply();
		} catch (Exception e) {
			CrashLog.log("Cofre: não gravou: " + e.getClass().getSimpleName());
			prefs.edit().remove(name).apply();
		}
	}

	String get(String name) {
		String s = prefs.getString(name, null);
		if (s == null) return null;
		if (!s.startsWith(V1)) {
			// Gravado aberto por uma versão antiga: cifra agora
			put(name, s);
			return s;
		}
		try {
			byte[] all = Base64.decode(s.substring(V1.length()), Base64.NO_WRAP);
			Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
			c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, IV));
			c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
			return new String(c.doFinal(all, IV, all.length - IV), StandardCharsets.UTF_8);
		} catch (Exception e) {
			CrashLog.log("Cofre: não abriu: " + e.getClass().getSimpleName());
			return null;
		}
	}
}
