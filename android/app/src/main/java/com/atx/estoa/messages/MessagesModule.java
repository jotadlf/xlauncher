package com.atx.estoa.messages;

import android.app.Application;

import org.briarproject.bramble.api.FeatureFlags;
import org.briarproject.bramble.api.crypto.KeyStrengthener;
import org.briarproject.bramble.api.crypto.PublicKey;
import org.briarproject.bramble.api.db.DatabaseConfig;
import org.briarproject.bramble.api.mailbox.MailboxDirectory;
import org.briarproject.bramble.api.plugin.PluginConfig;
import org.briarproject.bramble.api.plugin.TorControlPort;
import org.briarproject.bramble.api.plugin.TorDirectory;
import org.briarproject.bramble.api.plugin.TorSocksPort;
import org.briarproject.bramble.api.plugin.TransportId;
import org.briarproject.bramble.api.plugin.duplex.DuplexPluginFactory;
import org.briarproject.bramble.api.plugin.simplex.SimplexPluginFactory;
import org.briarproject.bramble.api.reporting.DevConfig;
import org.briarproject.bramble.plugin.file.MailboxPluginFactory;
import org.briarproject.bramble.plugin.tcp.AndroidLanTcpPluginFactory;
import org.briarproject.bramble.plugin.tor.AndroidTorPluginFactory;

import java.io.File;
import java.util.Collection;
import java.util.Map;

import javax.annotation.Nullable;
import javax.inject.Singleton;

import dagger.Module;
import dagger.Provides;

import static android.content.Context.MODE_PRIVATE;
import static java.util.Arrays.asList;
import static java.util.Collections.emptyMap;
import static java.util.Collections.singletonList;
import static org.briarproject.bramble.api.plugin.TorConstants.DEFAULT_CONTROL_PORT;
import static org.briarproject.bramble.api.plugin.TorConstants.DEFAULT_SOCKS_PORT;

/**
 * Configuração do núcleo do Briar dentro do Estoa (papel do AppModule do
 * briar-android, sem a interface). Pastas com prefixo "briar_" para não
 * misturar com o resto do Estoa.
 */
@Module
public class MessagesModule {

	private final Application app;

	public MessagesModule(Application app) {
		this.app = app;
	}

	@Provides
	@Singleton
	Application provideApplication() {
		return app;
	}

	@Provides
	@Singleton
	DatabaseConfig provideDatabaseConfig() {
		File dbDir = app.getDir("briar_db", MODE_PRIVATE);
		File keyDir = app.getDir("briar_key", MODE_PRIVATE);
		KeyStrengthener ks = new EstoaKeyStrengthener();
		return new DatabaseConfig() {
			@Override
			public File getDatabaseDirectory() {
				return dbDir;
			}

			@Override
			public File getDatabaseKeyDirectory() {
				return keyDir;
			}

			@Nullable
			@Override
			public KeyStrengthener getKeyStrengthener() {
				return ks;
			}
		};
	}

	@Provides
	@Singleton
	@MailboxDirectory
	File provideMailboxDirectory() {
		return app.getDir("briar_mailbox", MODE_PRIVATE);
	}

	@Provides
	@Singleton
	@TorDirectory
	File provideTorDirectory() {
		return app.getDir("briar_tor", MODE_PRIVATE);
	}

	// Portas diferentes das do app Briar, para os dois poderem rodar juntos.
	@Provides
	@Singleton
	@TorSocksPort
	int provideTorSocksPort() {
		return DEFAULT_SOCKS_PORT + 10;
	}

	@Provides
	@Singleton
	@TorControlPort
	int provideTorControlPort() {
		return DEFAULT_CONTROL_PORT + 10;
	}

	/** Tor (internet) e Wi-Fi local (sem internet). Bluetooth fica de fora. */
	@Provides
	@Singleton
	PluginConfig providePluginConfig(AndroidTorPluginFactory tor,
			AndroidLanTcpPluginFactory lan, MailboxPluginFactory mailbox) {
		return new PluginConfig() {
			@Override
			public Collection<DuplexPluginFactory> getDuplexFactories() {
				return asList(tor, lan);
			}

			@Override
			public Collection<SimplexPluginFactory> getSimplexFactories() {
				return singletonList(mailbox);
			}

			@Override
			public boolean shouldPoll() {
				return true;
			}

			@Override
			public Map<TransportId, java.util.List<TransportId>> getTransportPreferences() {
				return emptyMap();
			}
		};
	}

	/**
	 * O Estoa não manda relatórios de erro a ninguém: a pasta de relatórios
	 * fica sempre vazia e não há chave de destino.
	 */
	@Provides
	@Singleton
	DevConfig provideDevConfig() {
		File reports = new File(app.getCacheDir(), "briar_reports_unused");
		return new DevConfig() {
			@Override
			public PublicKey getDevPublicKey() {
				throw new UnsupportedOperationException("sem relatórios");
			}

			@Override
			public String getDevOnionAddress() {
				throw new UnsupportedOperationException("sem relatórios");
			}

			@Override
			public File getReportDir() {
				return reports;
			}

			@Override
			public File getLogcatFile() {
				return new File(app.getCacheDir(), "briar_logcat_unused");
			}
		};
	}

	/** Igual ao app Briar, para conversar com quem usa o Briar. */
	@Provides
	FeatureFlags provideFeatureFlags() {
		return new FeatureFlags() {
			@Override
			public boolean shouldEnableImageAttachments() {
				return true;
			}

			@Override
			public boolean shouldEnableProfilePictures() {
				return true;
			}

			@Override
			public boolean shouldEnableDisappearingMessages() {
				return true;
			}

			@Override
			public boolean shouldEnablePrivateGroupsInCore() {
				return true;
			}

			@Override
			public boolean shouldEnableForumsInCore() {
				return true;
			}

			@Override
			public boolean shouldEnableBlogsInCore() {
				return true;
			}
		};
	}
}
