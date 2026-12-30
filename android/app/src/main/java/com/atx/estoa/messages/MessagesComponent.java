package com.atx.estoa.messages;

import org.briarproject.briar.api.avatar.AvatarManager;
import org.briarproject.briar.api.identity.AuthorManager;
import org.briarproject.briar.api.privategroup.GroupMessageFactory;
import org.briarproject.briar.api.privategroup.PrivateGroupFactory;
import org.briarproject.briar.api.privategroup.PrivateGroupManager;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationFactory;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationManager;

import org.briarproject.bramble.BrambleAndroidEagerSingletons;
import org.briarproject.bramble.BrambleAndroidModule;
import org.briarproject.bramble.BrambleAppComponent;
import org.briarproject.bramble.BrambleCoreEagerSingletons;
import org.briarproject.bramble.BrambleCoreModule;
import org.briarproject.bramble.account.AccountModule;
import org.briarproject.bramble.api.account.AccountManager;
import org.briarproject.bramble.api.connection.ConnectionRegistry;
import org.briarproject.bramble.api.contact.ContactManager;
import org.briarproject.bramble.api.db.DatabaseExecutor;
import org.briarproject.bramble.api.db.TransactionManager;
import org.briarproject.bramble.api.event.EventBus;
import org.briarproject.bramble.api.identity.IdentityManager;
import org.briarproject.bramble.api.lifecycle.LifecycleManager;
import org.briarproject.bramble.api.mailbox.MailboxManager;
import org.briarproject.bramble.api.plugin.PluginManager;
import org.briarproject.bramble.api.settings.SettingsManager;
import org.briarproject.bramble.api.system.Clock;
import org.briarproject.bramble.api.system.TaskScheduler;
import org.briarproject.bramble.mailbox.ModularMailboxModule;
import org.briarproject.bramble.system.ClockModule;
import org.briarproject.briar.BriarCoreEagerSingletons;
import org.briarproject.briar.BriarCoreModule;
import org.briarproject.briar.api.attachment.AttachmentReader;
import org.briarproject.briar.api.autodelete.AutoDeleteManager;
import org.briarproject.briar.api.conversation.ConversationManager;
import org.briarproject.briar.api.messaging.MessagingManager;
import org.briarproject.briar.api.messaging.PrivateMessageFactory;

import java.util.concurrent.Executor;

import javax.inject.Singleton;

import dagger.Component;

/** O núcleo do Briar (sem a interface do Briar) montado para o Estoa. */
@Singleton
@Component(modules = {
		BrambleCoreModule.class,
		BriarCoreModule.class,
		BrambleAndroidModule.class,
		AccountModule.class,
		ClockModule.class,
		ModularMailboxModule.class,
		MessagesModule.class
})
public interface MessagesComponent extends BrambleCoreEagerSingletons,
		BrambleAndroidEagerSingletons, BriarCoreEagerSingletons,
		BrambleAppComponent {

	AccountManager accountManager();

	SettingsManager settingsManager();

	LifecycleManager lifecycleManager();

	IdentityManager identityManager();

	ContactManager contactManager();

	ConversationManager conversationManager();

	MessagingManager messagingManager();

	PrivateMessageFactory privateMessageFactory();

	AutoDeleteManager autoDeleteManager();

	AttachmentReader attachmentReader();

	TransactionManager transactionManager();

	ConnectionRegistry connectionRegistry();

	MailboxManager mailboxManager();

	PluginManager pluginManager();

	javax.net.SocketFactory torSocketFactory();

	EventBus eventBus();

	Clock clock();

	TaskScheduler taskScheduler();

	AvatarManager avatarManager();

	AuthorManager authorManager();

	PrivateGroupManager privateGroupManager();

	PrivateGroupFactory privateGroupFactory();

	GroupMessageFactory groupMessageFactory();

	GroupInvitationManager groupInvitationManager();

	GroupInvitationFactory groupInvitationFactory();

	@DatabaseExecutor
	Executor databaseExecutor();
}
