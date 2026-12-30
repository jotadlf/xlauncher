package org.briarproject.briar.headless.estoa;

import com.atx.estoa.messages.EstoaRules;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import org.briarproject.bramble.api.FormatException;
import org.briarproject.bramble.api.Pair;
import org.briarproject.bramble.api.UnsupportedVersionException;
import org.briarproject.bramble.api.connection.ConnectionRegistry;
import org.briarproject.bramble.api.contact.Contact;
import org.briarproject.bramble.api.contact.ContactId;
import org.briarproject.bramble.api.contact.ContactManager;
import org.briarproject.bramble.api.contact.PendingContact;
import org.briarproject.bramble.api.contact.PendingContactId;
import org.briarproject.bramble.api.contact.PendingContactState;
import org.briarproject.bramble.api.contact.event.ContactAddedEvent;
import org.briarproject.bramble.api.contact.event.ContactRemovedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactAddedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactRemovedEvent;
import org.briarproject.bramble.api.contact.event.PendingContactStateChangedEvent;
import org.briarproject.bramble.api.db.ContactExistsException;
import org.briarproject.bramble.api.db.DbException;
import org.briarproject.bramble.api.db.NoSuchMessageException;
import org.briarproject.bramble.api.db.PendingContactExistsException;
import org.briarproject.bramble.api.db.TransactionManager;
import org.briarproject.bramble.api.event.Event;
import org.briarproject.bramble.api.event.EventBus;
import org.briarproject.bramble.api.event.EventListener;
import org.briarproject.bramble.api.identity.Author;
import org.briarproject.bramble.api.identity.IdentityManager;
import org.briarproject.bramble.api.identity.LocalAuthor;
import org.briarproject.bramble.api.plugin.LanTcpConstants;
import org.briarproject.bramble.api.plugin.Plugin;
import org.briarproject.bramble.api.plugin.PluginManager;
import org.briarproject.bramble.api.plugin.TorConstants;
import org.briarproject.bramble.api.plugin.TransportId;
import org.briarproject.bramble.api.plugin.event.ContactConnectedEvent;
import org.briarproject.bramble.api.plugin.event.ContactDisconnectedEvent;
import org.briarproject.bramble.api.settings.Settings;
import org.briarproject.bramble.api.settings.SettingsManager;
import org.briarproject.bramble.api.sync.GroupId;
import org.briarproject.bramble.api.sync.MessageId;
import org.briarproject.bramble.api.sync.event.MessagesAckedEvent;
import org.briarproject.bramble.api.sync.event.MessagesSentEvent;
import org.briarproject.bramble.api.system.Clock;
import org.briarproject.briar.api.attachment.Attachment;
import org.briarproject.briar.api.attachment.AttachmentHeader;
import org.briarproject.briar.api.attachment.AttachmentReader;
import org.briarproject.briar.api.attachment.MediaConstants;
import org.briarproject.briar.api.autodelete.AutoDeleteManager;
import org.briarproject.briar.api.avatar.AvatarManager;
import org.briarproject.briar.api.avatar.event.AvatarUpdatedEvent;
import org.briarproject.briar.api.client.MessageTracker.GroupCount;
import org.briarproject.briar.api.conversation.ConversationManager;
import org.briarproject.briar.api.conversation.ConversationMessageHeader;
import org.briarproject.briar.api.conversation.ConversationResponse;
import org.briarproject.briar.api.conversation.DeletionResult;
import org.briarproject.briar.api.conversation.event.ConversationMessageReceivedEvent;
import org.briarproject.briar.api.identity.AuthorInfo;
import org.briarproject.briar.api.messaging.MessagingManager;
import org.briarproject.briar.api.messaging.PrivateMessage;
import org.briarproject.briar.api.messaging.PrivateMessageFactory;
import org.briarproject.briar.api.messaging.PrivateMessageFormat;
import org.briarproject.briar.api.messaging.PrivateMessageHeader;
import org.briarproject.briar.api.messaging.event.AttachmentReceivedEvent;
import org.briarproject.briar.api.privategroup.GroupMember;
import org.briarproject.briar.api.privategroup.GroupMessage;
import org.briarproject.briar.api.privategroup.GroupMessageFactory;
import org.briarproject.briar.api.privategroup.GroupMessageHeader;
import org.briarproject.briar.api.privategroup.JoinMessageHeader;
import org.briarproject.briar.api.privategroup.PrivateGroup;
import org.briarproject.briar.api.privategroup.PrivateGroupFactory;
import org.briarproject.briar.api.privategroup.PrivateGroupManager;
import org.briarproject.briar.api.privategroup.event.ContactRelationshipRevealedEvent;
import org.briarproject.briar.api.privategroup.event.GroupDissolvedEvent;
import org.briarproject.briar.api.privategroup.event.GroupInvitationRequestReceivedEvent;
import org.briarproject.briar.api.privategroup.event.GroupInvitationResponseReceivedEvent;
import org.briarproject.briar.api.privategroup.event.GroupMessageAddedEvent;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationFactory;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationItem;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationManager;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationRequest;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationResponse;
import org.briarproject.briar.api.sharing.SharingManager.SharingStatus;
import org.briarproject.briar.headless.event.WebSocketController;
import org.briarproject.briar.headless.json.JsonDict;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.logging.Logger;

import javax.annotation.Nullable;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import javax.inject.Inject;
import javax.inject.Singleton;

import static java.util.Collections.emptyList;
import static org.briarproject.briar.api.messaging.PrivateMessageFormat.TEXT_IMAGES;
import static org.briarproject.briar.api.messaging.PrivateMessageFormat.TEXT_ONLY;

/**
 * As Mensagens do Estoa no PC: a mesma lógica do app Android
 * (android/app/.../messages/MessagesEngine.java), rodando dentro do
 * briar-headless. Conversas com imagens, foto de perfil, grupos privados,
 * entrar em grupo por QR/link, apagar e editar para todos e a localização
 * que os contatos mandam (o PC não tem GPS, então só recebe).
 *
 * O que o Android guarda nas preferências cifradas fica aqui nas
 * configurações do próprio Briar (dentro do banco cifrado pela senha):
 * nada decifrado no disco. Nenhum texto de conversa vai para o registro.
 */
@Singleton
public final class EstoaEngine implements EventListener {

	private static final Logger LOG = Logger.getLogger(EstoaEngine.class.getName());
	private static final String NS = "estoa-pc";
	static final String GROUP_CODE = "estoa-grupo:";

	/** Mesmos nomes de acesso do MessagesComponent do Android, para o código ficar igual. */
	final class C {
		IdentityManager identityManager() { return identityManager; }
		ContactManager contactManager() { return contactManager; }
		ConversationManager conversationManager() { return conversationManager; }
		MessagingManager messagingManager() { return messagingManager; }
		PrivateMessageFactory privateMessageFactory() { return privateMessageFactory; }
		AutoDeleteManager autoDeleteManager() { return autoDeleteManager; }
		AttachmentReader attachmentReader() { return attachmentReader; }
		TransactionManager transactionManager() { return transactionManager; }
		ConnectionRegistry connectionRegistry() { return connectionRegistry; }
		AvatarManager avatarManager() { return avatarManager; }
		PrivateGroupManager privateGroupManager() { return privateGroupManager; }
		PrivateGroupFactory privateGroupFactory() { return privateGroupFactory; }
		GroupMessageFactory groupMessageFactory() { return groupMessageFactory; }
		GroupInvitationManager groupInvitationManager() { return groupInvitationManager; }
		GroupInvitationFactory groupInvitationFactory() { return groupInvitationFactory; }
		Clock clock() { return clock; }
	}

	private final IdentityManager identityManager;
	private final ContactManager contactManager;
	private final ConversationManager conversationManager;
	private final MessagingManager messagingManager;
	private final PrivateMessageFactory privateMessageFactory;
	private final AutoDeleteManager autoDeleteManager;
	private final AttachmentReader attachmentReader;
	private final TransactionManager transactionManager;
	private final ConnectionRegistry connectionRegistry;
	private final AvatarManager avatarManager;
	private final PrivateGroupManager privateGroupManager;
	private final PrivateGroupFactory privateGroupFactory;
	private final GroupMessageFactory groupMessageFactory;
	private final GroupInvitationManager groupInvitationManager;
	private final GroupInvitationFactory groupInvitationFactory;
	private final SettingsManager settingsManager;
	private final PluginManager pluginManager;
	private final WebSocketController webSocketController;
	private final ObjectMapper mapper;
	private final Clock clock;
	private final C c = new C();
	private final Executor worker = Executors.newSingleThreadExecutor();
	private final EstoaInvite oneInvite;

	@Inject
	public EstoaEngine(IdentityManager identityManager, ContactManager contactManager,
			ConversationManager conversationManager, MessagingManager messagingManager,
			PrivateMessageFactory privateMessageFactory, AutoDeleteManager autoDeleteManager,
			AttachmentReader attachmentReader, TransactionManager transactionManager,
			ConnectionRegistry connectionRegistry, AvatarManager avatarManager,
			PrivateGroupManager privateGroupManager, PrivateGroupFactory privateGroupFactory,
			GroupMessageFactory groupMessageFactory, GroupInvitationManager groupInvitationManager,
			GroupInvitationFactory groupInvitationFactory, SettingsManager settingsManager, PluginManager pluginManager,
			WebSocketController webSocketController, ObjectMapper mapper, Clock clock, EventBus eventBus,
			javax.net.SocketFactory torSocketFactory) {
		this.identityManager = identityManager;
		this.contactManager = contactManager;
		this.conversationManager = conversationManager;
		this.messagingManager = messagingManager;
		this.privateMessageFactory = privateMessageFactory;
		this.autoDeleteManager = autoDeleteManager;
		this.attachmentReader = attachmentReader;
		this.transactionManager = transactionManager;
		this.connectionRegistry = connectionRegistry;
		this.avatarManager = avatarManager;
		this.privateGroupManager = privateGroupManager;
		this.privateGroupFactory = privateGroupFactory;
		this.groupMessageFactory = groupMessageFactory;
		this.groupInvitationManager = groupInvitationManager;
		this.groupInvitationFactory = groupInvitationFactory;
		this.settingsManager = settingsManager;
		this.pluginManager = pluginManager;
		this.webSocketController = webSocketController;
		this.mapper = mapper;
		this.clock = clock;
		this.oneInvite = new EstoaInvite(pluginManager, torSocketFactory, mapper, new EstoaInvite.Host() {
			@Override
			public void addFromInvite(String link, String name) throws Exception {
				addInvited(link, name);
			}

			@Override
			public String myLink() throws Exception {
				return contactManager.getHandshakeLink();
			}

			@Override
			public String myName() {
				try {
					return identityManager.getLocalAuthor().getName();
				} catch (Throwable t) {
					return "";
				}
			}

			@Override
			public void inviteChanged(String used) {
				JSObject d = new JSObject();
				if (used != null) d.put("used", used);
				changed("invite", d);
				changed("contacts");
			}
		});
		eventBus.addListener(this);
	}

	// ---------- JSON simples, no formato do JSObject do Capacitor ----------

	static final class JSObject extends LinkedHashMap<String, Object> {
		JSObject() {}

		String optString(String k) {
			Object v = get(k);
			return v == null ? "" : v.toString();
		}

		String optString(String k, String def) {
			Object v = get(k);
			return v == null ? def : v.toString();
		}

		long optLong(String k) {
			Object v = get(k);
			return v instanceof Number ? ((Number) v).longValue() : 0;
		}
	}

	static final class JSArray extends ArrayList<Object> {
		void put(Object o) {
			add(o);
		}
	}

	// ---------- Chamada vinda do Estoa (rota /v1/estoa/call) ----------

	public Object call(String m, JsonNode a) throws Exception {
		switch (m) {
			case "net": return net();
			case "profile": return profile();
			case "contacts": return contacts();
			case "addContact": addContact(str(a, "link"), str(a, "alias")); return ok();
			case "invite": return invite();
			case "removePending": removePending(str(a, "id")); return ok();
			case "removeContact": removeContact(num(a, "id")); return ok();
			case "renameContact": renameContact(num(a, "id"), a.hasNonNull("alias") ? a.get("alias").asText() : null); return ok();
			case "clearChat": return clearChat(num(a, "id"));
			case "messages": return messages(num(a, "id"));
			case "send": send(num(a, "id"), str(a, "text")); return ok();
			case "sendImage": sendImage(num(a, "id"), a.hasNonNull("text") ? a.get("text").asText() : null, b64std(str(a, "jpeg"))); return ok();
			case "setAvatar": return setAvatar(b64std(str(a, "jpeg")));
			case "image": return image(str(a, "g"), str(a, "id"), a.hasNonNull("type") ? a.get("type").asText() : null);
			case "groups": return groups();
			case "createGroup": return createGroup(str(a, "name"), ints(a.get("contacts")));
			case "inviteToGroup": invite(str(a, "group"), ints(a.get("contacts"))); return ok();
			case "invitable": return invitable(str(a, "group"));
			case "answerInvite": answerInvite(num(a, "contactId"), str(a, "group"), a.path("accept").asBoolean()); return ok();
			case "groupMessages": return groupMessages(str(a, "group"));
			case "sendGroup": sendGroup(str(a, "group"), str(a, "text")); return ok();
			case "leaveGroup": leaveGroup(str(a, "group")); return ok();
			case "groupLink": return groupLink(str(a, "group"));
			case "resetGroupLink": resetGroupLink(str(a, "group")); return ok();
			case "joinGroup": return joinGroup(str(a, "code"));
			case "deleteMessage":
				if (a.path("all").asBoolean()) deleteForAll(num(a, "id"), str(a, "msg"));
				else deleteForMe(num(a, "id"), str(a, "msg"));
				return ok();
			case "editMessage": editMessage(num(a, "id"), str(a, "msg"), str(a, "text")); return ok();
			default: throw new Exception("Função desconhecida");
		}
	}

	private static JSObject ok() {
		return new JSObject();
	}

	private static String str(JsonNode a, String k) {
		JsonNode v = a == null ? null : a.get(k);
		return v == null || v.isNull() ? "" : v.asText();
	}

	private static int num(JsonNode a, String k) throws Exception {
		JsonNode v = a == null ? null : a.get(k);
		if (v == null || !v.canConvertToInt()) throw new Exception("Contato inválido");
		return v.asInt();
	}

	private static List<Integer> ints(JsonNode n) {
		List<Integer> l = new ArrayList<>();
		if (n != null) for (JsonNode x : n) if (x.canConvertToInt()) l.add(x.asInt());
		return l;
	}

	private static byte[] b64std(String s) throws Exception {
		try {
			return Base64.getDecoder().decode(s);
		} catch (IllegalArgumentException e) {
			throw new Exception("Imagem inválida");
		}
	}

	private static String b64(byte[] b) {
		return Base64.getUrlEncoder().encodeToString(b);
	}

	private static byte[] unb64(String s) {
		return Base64.getUrlDecoder().decode(s);
	}

	private static MessageId messageId(String s) throws Exception {
		try {
			byte[] b = unb64(s);
			if (b.length != MessageId.LENGTH) throw new Exception("Mensagem inválida");
			return new MessageId(b);
		} catch (IllegalArgumentException e) {
			throw new Exception("Mensagem inválida");
		}
	}

	private static JSObject att(AttachmentHeader a) {
		JSObject x = new JSObject();
		x.put("g", b64(a.getGroupId().getBytes()));
		x.put("id", b64(a.getMessageId().getBytes()));
		x.put("type", a.getContentType());
		return x;
	}

	// ---------- Preferências (no banco cifrado do Briar) ----------

	private Settings prefs() {
		try {
			return settingsManager.getSettings(NS);
		} catch (DbException e) {
			throw new IllegalStateException(e);
		}
	}

	@Nullable
	private String pget(String k) {
		String v = prefs().get(k);
		return v == null || v.isEmpty() ? null : v;
	}

	private void pput(String k, @Nullable String v) {
		Settings s = new Settings();
		s.put(k, v == null ? "" : v);
		try {
			settingsManager.mergeSettings(s, NS);
		} catch (DbException e) {
			throw new IllegalStateException(e);
		}
	}

	private void premove(String... keys) {
		Settings s = new Settings();
		for (String k : keys) s.put(k, "");
		try {
			settingsManager.mergeSettings(s, NS);
		} catch (DbException e) {
			throw new IllegalStateException(e);
		}
	}

	private List<String> pkeys(String... prefixes) {
		List<String> out = new ArrayList<>();
		for (Map.Entry<String, String> e : prefs().entrySet()) {
			if (e.getValue() == null || e.getValue().isEmpty()) continue;
			for (String p : prefixes)
				if (e.getKey().startsWith(p)) {
					out.add(e.getKey());
					break;
				}
		}
		return out;
	}

	// ---------- Rede ----------

	/** Estado do Tor e do Wi-Fi local (ACTIVE, ENABLING, INACTIVE, DISABLED...). */
	public JSObject net() {
		JSObject o = new JSObject();
		o.put("tor", pluginState(TorConstants.ID));
		o.put("wifi", pluginState(LanTcpConstants.ID));
		return o;
	}

	private String pluginState(TransportId id) {
		Plugin p = pluginManager.getPlugin(id);
		return p == null ? "NONE" : p.getState().name();
	}

	// ---------- Perfil e contatos ----------

	public JSObject profile() throws Exception {
		JSObject o = new JSObject();
		o.put("name", c.identityManager().getLocalAuthor().getName());
		o.put("link", c.contactManager().getHandshakeLink());
		AttachmentHeader a = c.transactionManager().transactionWithResult(true,
				txn -> c.avatarManager().getMyAvatarHeader(txn));
		if (a != null) o.put("avatar", att(a));
		return o;
	}

	public JSObject contacts() throws Exception {
		JSArray list = new JSArray();
		List<JSObject> rows = new ArrayList<>();
		for (Contact ct : c.contactManager().getContacts()) {
			GroupCount gc = c.conversationManager().getGroupCount(ct.getId());
			JSObject o = new JSObject();
			o.put("id", ct.getId().getInt());
			o.put("name", ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName());
			o.put("realName", ct.getAuthor().getName());
			o.put("connected", c.connectionRegistry().isConnected(ct.getId()));
			o.put("unread", gc.getUnreadCount());
			o.put("count", gc.getMsgCount());
			o.put("last", gc.getLatestMsgTime());
			o.put("sharing", false);
			try {
				AttachmentHeader av = c.transactionManager().transactionWithResult(true,
						txn -> c.avatarManager().getAvatarHeader(txn, ct));
				if (av != null) o.put("avatar", att(av));
			} catch (Throwable t) {
				LOG.info("Foto do contato: " + t.getClass().getSimpleName());
			}
			JSObject loc = lastFrom(ct.getId().getInt());
			if (loc != null) o.put("loc", loc);
			rows.add(o);
		}
		rows.sort((a, b) -> Long.compare(b.optLong("last"), a.optLong("last")));
		list.addAll(rows);

		JSArray pending = new JSArray();
		Collection<Pair<PendingContact, PendingContactState>> ps = c.contactManager().getPendingContacts();
		for (Pair<PendingContact, PendingContactState> p : ps) {
			JSObject o = new JSObject();
			o.put("id", b64(p.getFirst().getId().getBytes()));
			o.put("alias", p.getFirst().getAlias());
			String inv = oneInvite.stateFor(b64(p.getFirst().getId().getBytes()));
			if (inv != null) o.put("invite", inv);
			o.put("state", p.getSecond().name());
			o.put("time", p.getFirst().getTimestamp());
			pending.put(o);
		}
		JSObject r = new JSObject();
		r.put("contacts", list);
		r.put("pending", pending);
		return r;
	}

	/** O QR do convite único que vale agora (o meu). */
	public JSObject invite() throws Exception {
		ObjectNode n = oneInvite.current();
		JSObject o = new JSObject();
		o.put("code", n.path("code").asText());
		o.put("until", n.path("until").asLong());
		return o;
	}

	/** Quem leu o meu convite único: o código já conferiu. Se já é contato, tudo bem. */
	private void addInvited(String link, String name) throws Exception {
		String a = EstoaRules.cleanName(name);
		if (a.length() > 50) a = a.substring(0, 50);
		if (a.isEmpty()) a = "Contato";
		if (link == null || !link.trim().toLowerCase().startsWith("briar://")) throw new Exception("Link inválido");
		try {
			addContact(link, a);
		} catch (Exception e) {
			String m = e.getMessage();
			if ("Essa pessoa já é contato".equals(m) || "Esse link já está esperando".equals(m)) return;
			throw e;
		}
		changed("contacts");
	}

	public void addContact(String link, String alias) throws Exception {
		String own = c.contactManager().getHandshakeLink();
		EstoaInvite.Parsed inv = null;
		if (EstoaInvite.isInvite(link)) {
			inv = oneInvite.parse(link);
			link = inv.link;
		}
		if (link.trim().equals(own)) throw new Exception("Esse é o seu próprio link");
		try {
			String a = EstoaRules.cleanName(alias);
			if (a.isEmpty()) throw new Exception("Dê um nome");
			PendingContact pc;
			try {
				pc = c.contactManager().addPendingContact(link.trim(), a);
			} catch (PendingContactExistsException e) {
				if (inv == null) throw e;
				pc = e.getPendingContact();
			}
			if (inv != null) oneInvite.sendBack(inv, b64(pc.getId().getBytes()));
		} catch (UnsupportedVersionException e) {
			throw new Exception("Link de uma versão que o Estoa não conhece");
		} catch (FormatException e) {
			throw new Exception("Link inválido");
		} catch (GeneralSecurityException e) {
			throw new Exception("Link inválido (chave)");
		} catch (ContactExistsException e) {
			throw new Exception("Essa pessoa já é contato");
		} catch (PendingContactExistsException e) {
			throw new Exception("Esse link já está esperando");
		}
	}

	public void removePending(String id) throws Exception {
		oneInvite.forget(id);
		c.contactManager().removePendingContact(new PendingContactId(unb64(id)));
	}

	/** Apaga o histórico da conversa só neste PC; o contato continua. */
	public JSObject clearChat(int id) throws Exception {
		DeletionResult r = c.conversationManager().deleteAllMessages(new ContactId(id));
		premove("msg_in_" + id);
		forgetEdits(id);
		JSObject o = new JSObject();
		o.put("all", r.allDeleted());
		changed("contacts");
		return o;
	}

	public void removeContact(int id) throws Exception {
		premove("loc_" + id, "msg_in_" + id);
		forgetEdits(id);
		c.contactManager().removeContact(new ContactId(id));
	}

	public void renameContact(int id, @Nullable String alias) throws Exception {
		String a = alias == null ? null : EstoaRules.cleanName(alias);
		if (a != null && a.isEmpty()) a = null;
		c.contactManager().setContactAlias(new ContactId(id), a);
	}

	// ---------- Conversa ----------

	public JSObject messages(int id) throws Exception {
		ContactId cid = new ContactId(id);
		List<ConversationMessageHeader> hs = new ArrayList<>(c.conversationManager().getMessageHeaders(cid));
		hs.sort((a, b) -> Long.compare(a.getTimestamp(), b.getTimestamp()));
		JSArray list = new JSArray();
		Settings ed = prefs();
		List<MessageId> gone = new ArrayList<>();
		List<String> clear = new ArrayList<>();
		for (ConversationMessageHeader h : hs) {
			try {
				JSObject o = header(h);
				// Localização, pedidos de grupo e de apagar/editar não aparecem na conversa
				if (EstoaRules.isControlText((String) o.get("text"))) continue;
				String mid = (String) o.get("id");
				if (!h.isLocal() && "1".equals(ed.get("d_" + id + "_" + mid))) {
					gone.add(h.getId());
					clear.add("d_" + id + "_" + mid);
					continue;
				}
				// Edição minha só vale em mensagem minha; a do contato, só na dele
				String edited;
				if (h.isLocal()) edited = nz(ed.get("o_" + id + "_" + mid));
				else {
					edited = nz(ed.get("e_" + id + "_" + mid));
					if (edited == null) edited = nz(ed.get("pe_" + id + "_" + mid));
				}
				if (edited != null && "text".equals(o.get("kind"))) {
					o.put("text", edited);
					o.put("edited", true);
				}
				list.put(o);
			} catch (Throwable t) {
				LOG.info("Mensagem que não abriu: " + t.getClass().getSimpleName());
				JSObject o = new JSObject();
				o.put("id", b64(h.getId().getBytes()));
				o.put("time", h.getTimestamp());
				o.put("local", h.isLocal());
				o.put("sent", h.isSent());
				o.put("seen", h.isSeen());
				o.put("kind", "other");
				list.put(o);
			}
		}
		if (!gone.isEmpty()) {
			try {
				c.conversationManager().deleteMessages(cid, gone);
				premove(clear.toArray(new String[0]));
			} catch (Throwable t) {
				LOG.info("Mensagens: apagar pendente: " + t.getClass().getSimpleName());
			}
		}
		JSObject r = new JSObject();
		r.put("messages", list);
		return r;
	}

	@Nullable
	private static String nz(@Nullable String v) {
		return v == null || v.isEmpty() ? null : v;
	}

	private JSObject header(ConversationMessageHeader h) throws Exception {
		JSObject o = new JSObject();
		o.put("id", b64(h.getId().getBytes()));
		o.put("time", h.getTimestamp());
		o.put("local", h.isLocal());
		o.put("sent", h.isSent());
		o.put("seen", h.isSeen());
		if (h instanceof PrivateMessageHeader) {
			PrivateMessageHeader p = (PrivateMessageHeader) h;
			o.put("kind", "text");
			o.put("text", p.hasText() ? c.messagingManager().getMessageText(h.getId()) : null);
			o.put("attachments", p.getAttachmentHeaders().size());
			JSArray imgs = new JSArray();
			for (AttachmentHeader a : p.getAttachmentHeaders()) imgs.put(att(a));
			o.put("images", imgs);
		} else if (h instanceof GroupInvitationRequest) {
			GroupInvitationRequest r = (GroupInvitationRequest) h;
			o.put("kind", "groupInvite");
			o.put("groupName", r.getName());
			o.put("group", b64(r.getNameable().getId().getBytes()));
			o.put("session", b64(r.getSessionId().getBytes()));
			o.put("answered", r.wasAnswered());
			o.put("text", r.getText());
		} else if (h instanceof GroupInvitationResponse) {
			o.put("kind", "groupAnswer");
			o.put("accepted", ((ConversationResponse) h).wasAccepted());
		} else {
			o.put("kind", "other");
		}
		if (!h.isLocal() && !h.isRead())
			c.conversationManager().setReadFlag(h.getGroupId(), h.getId(), true);
		return o;
	}

	public void send(int id, String text) throws Exception {
		String t = text == null ? "" : text.trim();
		if (t.isEmpty()) throw new Exception("Mensagem vazia");
		if (t.getBytes(StandardCharsets.UTF_8).length > 30000) throw new Exception("Mensagem longa demais");
		sendWith(id, t, emptyList());
	}

	private MessageId sendWith(int id, @Nullable String text, List<AttachmentHeader> headers) throws Exception {
		ContactId cid = new ContactId(id);
		Contact ct = c.contactManager().getContact(cid);
		GroupId g = c.messagingManager().getContactGroup(ct).getId();
		return c.transactionManager().transactionWithResult(false, txn -> {
			PrivateMessageFormat f = c.messagingManager().getContactMessageFormat(txn, cid);
			long ts = c.conversationManager().getTimestampForOutgoingMessage(txn, cid);
			PrivateMessage m;
			try {
				if (f == TEXT_ONLY) {
					if (!headers.isEmpty() || text == null)
						throw new DbException(new FormatException());
					m = c.privateMessageFactory().createLegacyPrivateMessage(g, ts, text);
				} else if (f == TEXT_IMAGES) {
					m = c.privateMessageFactory().createPrivateMessage(g, ts, text, headers);
				} else {
					long timer = c.autoDeleteManager().getAutoDeleteTimer(txn, cid, ts);
					m = c.privateMessageFactory().createPrivateMessage(g, ts, text, headers, timer);
				}
			} catch (FormatException e) {
				throw new AssertionError(e);
			}
			c.messagingManager().addLocalMessage(txn, m);
			return m.getMessage().getId();
		});
	}

	// ---------- Imagens (anexos do próprio Briar) ----------

	/** O Estoa no PC já reduziu e regravou em JPEG (sem metadados) antes de chegar aqui. */
	public void sendImage(int id, @Nullable String text, byte[] jpeg) throws Exception {
		if (jpeg.length > MediaConstants.MAX_IMAGE_SIZE) throw new Exception("Imagem grande demais");
		if (!"image/jpeg".equals(EstoaRules.imageType(jpeg))) throw new Exception("Imagem inválida");
		ContactId cid = new ContactId(id);
		Contact ct = c.contactManager().getContact(cid);
		PrivateMessageFormat f = c.transactionManager().transactionWithResult(true,
				txn -> c.messagingManager().getContactMessageFormat(txn, cid));
		if (f == TEXT_ONLY) throw new Exception("Esse contato usa uma versão do Briar sem imagens");
		GroupId g = c.messagingManager().getContactGroup(ct).getId();
		AttachmentHeader h = c.messagingManager().addLocalAttachment(g,
				c.clock().currentTimeMillis(), "image/jpeg", new ByteArrayInputStream(jpeg));
		String t = text == null || text.trim().isEmpty() ? null : text.trim();
		try {
			sendWith(id, t, Collections.singletonList(h));
		} catch (Exception e) {
			c.messagingManager().removeAttachment(h);
			throw e;
		}
	}

	/** Foto de perfil: já vem quadrada e reduzida. Vai para todos os contatos pelo Briar. */
	public JSObject setAvatar(byte[] jpeg) throws Exception {
		if (jpeg.length > MediaConstants.MAX_IMAGE_SIZE) throw new Exception("Imagem grande demais");
		if (!"image/jpeg".equals(EstoaRules.imageType(jpeg))) throw new Exception("Imagem inválida");
		AttachmentHeader a = c.avatarManager().addAvatar("image/jpeg", new ByteArrayInputStream(jpeg));
		changed("profile");
		JSObject o = new JSObject();
		o.put("avatar", att(a));
		return o;
	}

	/** A imagem guardada no banco cifrado, como data URL para a tela. */
	public JSObject image(String g, String id, @Nullable String type) throws Exception {
		AttachmentHeader h = new AttachmentHeader(new GroupId(unb64(g)), new MessageId(unb64(id)),
				type == null ? "image/jpeg" : type);
		JSObject o = new JSObject();
		try {
			Attachment a = c.attachmentReader().getAttachment(h);
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			try (InputStream in = a.getStream()) {
				byte[] buf = new byte[16384];
				int n;
				while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
			}
			byte[] data = out.toByteArray();
			// O tipo vem de quem mandou: não confia nele. Só JPEG, PNG, GIF e WebP
			// de verdade (pelos primeiros bytes) e de tamanho razoável vão para a tela.
			String safe = EstoaRules.imageType(data);
			int[] wh = safe == null ? null : dimensions(data);
			// WebP: o Java não lê o tamanho; o limite de bytes do Briar já segura
			boolean sizeOk = "image/webp".equals(safe) || (wh != null && EstoaRules.sizeOk(wh[0], wh[1]));
			if (safe == null || !sizeOk) {
				o.put("ready", false);
				o.put("blocked", true);
				return o;
			}
			o.put("ready", true);
			o.put("dataUrl", "data:" + safe + ";base64," + Base64.getEncoder().encodeToString(data));
		} catch (NoSuchMessageException e) {
			// A imagem ainda não chegou (vem separada do texto)
			o.put("ready", false);
		}
		return o;
	}

	/** Largura e altura sem decodificar a imagem inteira. */
	@Nullable
	private static int[] dimensions(byte[] data) {
		try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
			Iterator<ImageReader> it = ImageIO.getImageReaders(in);
			if (!it.hasNext()) return null;
			ImageReader r = it.next();
			try {
				r.setInput(in);
				return new int[]{r.getWidth(0), r.getHeight(0)};
			} finally {
				r.dispose();
			}
		} catch (Throwable t) {
			return null;
		}
	}

	// ---------- Localização que os contatos mandam ----------

	private final Object locLock = new Object();

	/** Guarda a última posição recebida do contato (igual ao LocationShare do Android). */
	private void locationReceived(int contactId, String text, long time) {
		if (text.startsWith(EstoaRules.LOC_STOP)) {
			premove("loc_" + contactId);
			return;
		}
		double[] p = EstoaRules.parseLocation(text);
		if (p == null) return;
		String old = pget("loc_" + contactId);
		if (old != null) {
			String[] f = old.split(",");
			if (f.length >= 4 && Long.parseLong(f[3]) > time) return;
		}
		pput("loc_" + contactId, p[0] + "," + p[1] + "," + (long) p[2] + "," + time);
	}

	@Nullable
	private JSObject lastFrom(int contactId) {
		String s = pget("loc_" + contactId);
		if (s == null) return null;
		try {
			String[] f = s.split(",");
			long time = Long.parseLong(f[3]);
			// Mais de 1 dia sem notícia: considera parado
			if (System.currentTimeMillis() - time > 24 * 3600_000L) return null;
			JSObject o = new JSObject();
			o.put("lat", Double.parseDouble(f[0]));
			o.put("lon", Double.parseDouble(f[1]));
			long acc = Long.parseLong(f[2]);
			if (acc >= 0) o.put("acc", acc);
			o.put("time", time);
			return o;
		} catch (Exception e) {
			return null;
		}
	}

	/** Só a última posição recebida fica no banco; as antigas são apagadas. */
	private void keepOnlyLatestLocation(ContactId cid, MessageId latest) {
		String key = "msg_in_" + cid.getInt();
		synchronized (locLock) {
			String old = pget(key);
			pput(key, b64(latest.getBytes()));
			if (old == null) return;
			try {
				c.conversationManager().deleteMessages(cid, Collections.singletonList(new MessageId(unb64(old))));
			} catch (Throwable t) {
				LOG.info("Localização: não apagou a anterior");
			}
		}
	}

	// ---------- Grupos (grupos privados do Briar) ----------

	private static String authorName(Author a, @Nullable AuthorInfo info) {
		if (info != null && info.getAlias() != null) return info.getAlias();
		return a.getName();
	}

	public JSObject groups() throws Exception {
		worker.execute(this::processPendingJoins);
		JSArray list = new JSArray();
		List<JSObject> rows = new ArrayList<>();
		LocalAuthor me = c.identityManager().getLocalAuthor();
		for (PrivateGroup g : c.privateGroupManager().getPrivateGroups()) {
			GroupCount gc = c.privateGroupManager().getGroupCount(g.getId());
			JSObject o = new JSObject();
			o.put("id", b64(g.getId().getBytes()));
			o.put("name", g.getName());
			o.put("creator", g.getCreator().getName());
			o.put("mine", g.getCreator().getId().equals(me.getId()));
			o.put("dissolved", c.privateGroupManager().isDissolved(g.getId()));
			o.put("unread", gc.getUnreadCount());
			o.put("count", gc.getMsgCount());
			o.put("last", gc.getLatestMsgTime());
			rows.add(o);
		}
		rows.sort((a, b) -> Long.compare(b.optLong("last"), a.optLong("last")));
		list.addAll(rows);
		JSArray inv = new JSArray();
		for (GroupInvitationItem i : c.groupInvitationManager().getInvitations()) {
			JSObject o = new JSObject();
			o.put("group", b64(i.getId().getBytes()));
			o.put("name", i.getName());
			o.put("contactId", i.getCreator().getId().getInt());
			o.put("from", i.getCreator().getAlias() != null ? i.getCreator().getAlias()
					: i.getCreator().getAuthor().getName());
			inv.put(o);
		}
		JSObject r = new JSObject();
		r.put("groups", list);
		r.put("invitations", inv);
		return r;
	}

	/** Cria o grupo (eu sou o criador) e já convida os contatos escolhidos. */
	public JSObject createGroup(String name, List<Integer> contacts) throws Exception {
		String n = name == null ? "" : EstoaRules.cleanName(name);
		if (n.isEmpty()) throw new Exception("Dê um nome ao grupo");
		LocalAuthor me = c.identityManager().getLocalAuthor();
		PrivateGroup g = c.privateGroupFactory().createPrivateGroup(n, me);
		GroupMessage join = c.groupMessageFactory().createJoinMessage(g.getId(), c.clock().currentTimeMillis(), me);
		c.privateGroupManager().addPrivateGroup(g, join, true);
		changed("groups");
		JSObject o = new JSObject();
		o.put("id", b64(g.getId().getBytes()));
		if (!contacts.isEmpty()) {
			try {
				invite(b64(g.getId().getBytes()), contacts);
			} catch (Exception e) {
				o.put("inviteError", e.getMessage());
			}
		}
		return o;
	}

	/** Só quem criou o grupo convida (regra do Briar). */
	public void invite(String groupId, List<Integer> contacts) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		LocalAuthor me = c.identityManager().getLocalAuthor();
		int ok = 0;
		String lastErr = null;
		for (Integer id : contacts) {
			ContactId cid = new ContactId(id);
			try {
				Contact ct = c.contactManager().getContact(cid);
				long[] ts = new long[2];
				// Transação de escrita: o timer de apagar sozinho grava no banco
				c.transactionManager().transaction(false, txn -> {
					ts[0] = c.conversationManager().getTimestampForOutgoingMessage(txn, cid);
					ts[1] = c.autoDeleteManager().getAutoDeleteTimer(txn, cid, ts[0]);
				});
				byte[] sig = c.groupInvitationFactory().signInvitation(ct, g, ts[0], me.getPrivateKey());
				c.groupInvitationManager().sendInvitation(g, cid, null, ts[0], sig, ts[1]);
				ok++;
			} catch (Throwable e) {
				lastErr = e.getClass().getSimpleName();
				LOG.info("Convite de grupo não saiu: " + lastErr);
			}
		}
		changed("contacts");
		if (ok == 0 && lastErr != null) throw new Exception("O convite não saiu (" + lastErr + ")");
	}

	/** Contatos que ainda podem ser convidados para o grupo. */
	public JSObject invitable(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		JSArray list = new JSArray();
		for (Contact ct : c.contactManager().getContacts()) {
			SharingStatus st = c.groupInvitationManager().getSharingStatus(ct, g);
			JSObject o = new JSObject();
			o.put("id", ct.getId().getInt());
			o.put("name", ct.getAlias() != null ? ct.getAlias() : ct.getAuthor().getName());
			o.put("status", st.name());
			list.put(o);
		}
		JSObject r = new JSObject();
		r.put("contacts", list);
		return r;
	}

	public void answerInvite(int contactId, String groupId, boolean accept) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = null;
		for (GroupInvitationItem i : c.groupInvitationManager().getInvitations())
			if (i.getId().equals(g)) pg = i.getShareable();
		if (pg == null) throw new Exception("Esse convite não está mais valendo");
		c.groupInvitationManager().respondToInvitation(new ContactId(contactId), pg, accept);
		changed("groups");
		changed("contacts");
	}

	public JSObject groupMessages(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = c.privateGroupManager().getPrivateGroup(g);
		List<GroupMessageHeader> hs = new ArrayList<>(c.privateGroupManager().getHeaders(g));
		hs.sort((a, b) -> Long.compare(a.getTimestamp(), b.getTimestamp()));
		JSArray list = new JSArray();
		for (GroupMessageHeader h : hs) {
			JSObject o = new JSObject();
			o.put("id", b64(h.getId().getBytes()));
			o.put("time", h.getTimestamp());
			boolean mine = h.getAuthorInfo().getStatus() == AuthorInfo.Status.OURSELVES;
			o.put("local", mine);
			o.put("author", authorName(h.getAuthor(), h.getAuthorInfo()));
			o.put("authorId", b64(h.getAuthor().getId().getBytes()));
			if (h.getAuthorInfo().getAvatarHeader() != null) o.put("avatar", att(h.getAuthorInfo().getAvatarHeader()));
			if (h instanceof JoinMessageHeader) {
				o.put("kind", "join");
				o.put("initial", ((JoinMessageHeader) h).isInitial());
			} else {
				o.put("kind", "text");
				try {
					o.put("text", c.privateGroupManager().getMessageText(h.getId()));
				} catch (Throwable t) {
					o.put("text", "");
				}
			}
			if (!h.isRead()) c.privateGroupManager().setReadFlag(g, h.getId(), true);
			list.put(o);
		}
		JSArray members = new JSArray();
		for (GroupMember m : c.privateGroupManager().getMembers(g)) {
			JSObject o = new JSObject();
			o.put("name", authorName(m.getAuthor(), m.getAuthorInfo()));
			o.put("creator", m.isCreator());
			o.put("me", m.getAuthorInfo().getStatus() == AuthorInfo.Status.OURSELVES);
			o.put("contact", m.getAuthorInfo().getStatus().isContact());
			if (m.getAuthorInfo().getAvatarHeader() != null) o.put("avatar", att(m.getAuthorInfo().getAvatarHeader()));
			members.put(o);
		}
		LocalAuthor me = c.identityManager().getLocalAuthor();
		JSObject r = new JSObject();
		r.put("messages", list);
		r.put("members", members);
		r.put("name", pg.getName());
		r.put("mine", pg.getCreator().getId().equals(me.getId()));
		r.put("dissolved", c.privateGroupManager().isDissolved(g));
		return r;
	}

	public void sendGroup(String groupId, String text) throws Exception {
		String t = text == null ? "" : text.trim();
		if (t.isEmpty()) return;
		GroupId g = new GroupId(unb64(groupId));
		if (c.privateGroupManager().isDissolved(g)) throw new Exception("O grupo foi encerrado por quem criou");
		LocalAuthor me = c.identityManager().getLocalAuthor();
		MessageId prev = c.privateGroupManager().getPreviousMsgId(g);
		GroupCount gc = c.privateGroupManager().getGroupCount(g);
		long ts = Math.max(c.clock().currentTimeMillis(), gc.getLatestMsgTime() + 1);
		GroupMessage m = c.groupMessageFactory().createGroupMessage(g, ts, null, me, t, prev);
		c.privateGroupManager().addLocalMessage(m);
	}

	/** Sai do grupo. Se eu criei, o grupo se encerra para todos (regra do Briar). */
	public void leaveGroup(String groupId) throws Exception {
		c.privateGroupManager().removePrivateGroup(new GroupId(unb64(groupId)));
		premove("secret_" + groupId);
		changed("groups");
	}

	// ---------- Entrar em grupo por QR ou link (como os contatos) ----------

	/** O código do QR/link do grupo: meu link de contato + o grupo + um segredo. */
	public JSObject groupLink(String groupId) throws Exception {
		GroupId g = new GroupId(unb64(groupId));
		PrivateGroup pg = c.privateGroupManager().getPrivateGroup(g);
		LocalAuthor me = c.identityManager().getLocalAuthor();
		if (!pg.getCreator().getId().equals(me.getId())) throw new Exception("Só quem criou o grupo pode convidar");
		String secret = pget("secret_" + groupId);
		if (secret == null) {
			byte[] b = new byte[16];
			new java.security.SecureRandom().nextBytes(b);
			secret = b64(b);
			pput("secret_" + groupId, secret);
		}
		ObjectNode j = mapper.createObjectNode();
		j.put("l", c.contactManager().getHandshakeLink());
		j.put("g", groupId);
		j.put("s", secret);
		j.put("n", pg.getName());
		JSObject o = new JSObject();
		o.put("code", GROUP_CODE + b64(mapper.writeValueAsString(j).getBytes(StandardCharsets.UTF_8)));
		o.put("name", pg.getName());
		return o;
	}

	/** Troca o segredo: o QR/link antigo para de funcionar. */
	public void resetGroupLink(String groupId) {
		premove("secret_" + groupId);
	}

	/**
	 * Quem leu o QR do grupo. Se já é contato de quem criou, pede a entrada na hora.
	 * Se não é, vira contato pendente e o pedido sai sozinho quando a conexão fechar.
	 */
	public JSObject joinGroup(String code) throws Exception {
		String t = code == null ? "" : code.trim();
		if (!t.startsWith(GROUP_CODE)) throw new Exception("Esse QR não é de um grupo das Mensagens");
		JsonNode j;
		try {
			j = mapper.readTree(new String(unb64(t.substring(GROUP_CODE.length())), StandardCharsets.UTF_8));
		} catch (Exception e) {
			throw new Exception("Link de grupo inválido");
		}
		String link = j.path("l").asText(""), gid = j.path("g").asText(""), secret = j.path("s").asText("");
		String name = EstoaRules.cleanName(j.path("n").asText("grupo"));
		if (name.length() > 40) name = name.substring(0, 40);
		if (name.isEmpty()) name = "grupo";
		if (link.isEmpty() || gid.isEmpty() || secret.isEmpty() || gid.contains(".")) throw new Exception("Link de grupo inválido");
		if (link.equals(c.contactManager().getHandshakeLink())) throw new Exception("Esse grupo é seu");
		GroupId g;
		try {
			g = new GroupId(unb64(gid));
		} catch (Exception e) {
			throw new Exception("Link de grupo inválido");
		}
		for (PrivateGroup pg : c.privateGroupManager().getPrivateGroups())
			if (pg.getId().equals(g)) throw new Exception("Você já está nesse grupo");
		JSObject o = new JSObject();
		o.put("name", name);
		try {
			PendingContact pc = c.contactManager().addPendingContact(link, EstoaRules.cleanName("Grupo " + name));
			saveAuto(gid, name, pc.getPublicKey().getEncoded());
			savePendingJoin(pc, gid, secret);
			o.put("state", "pending");
		} catch (PendingContactExistsException e) {
			saveAuto(gid, name, e.getPendingContact().getPublicKey().getEncoded());
			savePendingJoin(e.getPendingContact(), gid, secret);
			o.put("state", "pending");
		} catch (ContactExistsException e) {
			Contact ct = c.contactManager().getContact(e.getRemoteAuthor().getId(), e.getLocalAuthorId());
			saveAuto(gid, name, ct.getHandshakePublicKey().getEncoded());
			sendJoinRequest(ct.getId(), gid, secret);
			o.put("state", "sent");
			o.put("contactId", ct.getId().getInt());
		} catch (FormatException | GeneralSecurityException e) {
			throw new Exception("Link de grupo inválido");
		}
		changed("contacts");
		return o;
	}

	private void savePendingJoin(PendingContact pc, String gid, String secret) {
		pput("join_" + b64(pc.getPublicKey().getEncoded()), gid + "." + secret);
	}

	/** Entrada sozinha só para o convite desse grupo vindo de quem é dono do QR, por 7 dias. */
	private void saveAuto(String gid, String name, byte[] ownerKey) {
		pput("auto_" + gid, name + "\n" + b64(ownerKey) + "\n" + System.currentTimeMillis());
	}

	private void sendJoinRequest(ContactId cid, String gid, String secret) throws Exception {
		sendWith(cid.getInt(), EstoaRules.JOIN_MARK + "\n" + gid + "." + secret, emptyList());
	}

	/** Contato novo: se veio de um QR de grupo, manda o pedido de entrada. */
	private void processPendingJoins() {
		try {
			List<String> keys = pkeys("join_");
			if (keys.isEmpty()) return;
			for (Contact ct : c.contactManager().getContacts()) {
				String k = "join_" + b64(ct.getHandshakePublicKey().getEncoded());
				if (!keys.contains(k)) continue;
				String v = pget(k);
				if (v == null) continue;
				int dot = v.indexOf('.');
				if (dot < 0) continue;
				sendJoinRequest(ct.getId(), v.substring(0, dot), v.substring(dot + 1));
				premove(k);
			}
		} catch (Throwable t) {
			LOG.info("Grupo por QR: pedido pendente: " + t.getClass().getSimpleName());
		}
	}

	/** Quem criou recebeu o pedido: confere o segredo e convida. */
	private void onJoinRequest(ContactId from, String text) {
		try {
			String[] js = EstoaRules.parseJoin(text);
			if (js == null) return;
			String gid = js[0], secret = js[1];
			String mine = pget("secret_" + gid);
			if (mine == null || !EstoaRules.same(mine, secret)) return;
			GroupId g = new GroupId(unb64(gid));
			if (c.privateGroupManager().isDissolved(g)) return;
			Contact ct = c.contactManager().getContact(from);
			SharingStatus st = c.groupInvitationManager().getSharingStatus(ct, g);
			if (st != SharingStatus.SHAREABLE) return;
			invite(gid, Collections.singletonList(from.getInt()));
		} catch (Throwable t) {
			LOG.info("Grupo por QR: " + t.getClass().getSimpleName());
		}
	}

	/** Convite que chegou de um grupo cujo QR eu li: aceita sozinho. */
	private boolean autoAccept(ContactId from, GroupInvitationRequest r) {
		String gid = b64(r.getNameable().getId().getBytes());
		String k = "auto_" + gid;
		String v = pget(k);
		if (v == null) return false;
		try {
			String[] f = v.split("\n");
			Contact ct = c.contactManager().getContact(from);
			boolean owner = f.length >= 3 && f[1].equals(b64(ct.getHandshakePublicKey().getEncoded()));
			boolean fresh = f.length >= 3 && System.currentTimeMillis() - Long.parseLong(f[2]) < 7L * 24 * 3600_000L;
			if (!owner || !fresh) {
				if (!fresh) premove(k);
				return false;
			}
			c.groupInvitationManager().respondToInvitation(from, r.getSessionId(), true);
			premove(k);
			changed("groups");
			return true;
		} catch (Throwable t) {
			LOG.info("Grupo por QR: aceitar sozinho falhou");
			return false;
		}
	}

	// ---------- Apagar e editar uma mensagem (controle do próprio Estoa) ----------

	/** Contato removido ou conversa apagada: some tudo de edição/pendência dele. */
	private void forgetEdits(int id) {
		List<String> ks = pkeys("e_" + id + "_", "o_" + id + "_", "pe_" + id + "_", "d_" + id + "_");
		if (!ks.isEmpty()) premove(ks.toArray(new String[0]));
	}

	private int pendingFrom(int id) {
		return pkeys("d_" + id + "_", "pe_" + id + "_").size();
	}

	/** Apaga só neste PC. */
	public void deleteForMe(int id, String msgId) throws Exception {
		c.conversationManager().deleteMessages(new ContactId(id), Collections.singletonList(messageId(msgId)));
		premove("e_" + id + "_" + msgId, "o_" + id + "_" + msgId, "pe_" + id + "_" + msgId);
	}

	/** Apaga aqui e pede para o Estoa da outra pessoa apagar também. */
	public void deleteForAll(int id, String msgId) throws Exception {
		requireMine(id, msgId);
		sendWith(id, EstoaRules.DEL_MARK + "\n" + msgId, emptyList());
		deleteForMe(id, msgId);
	}

	/** Troca o texto aqui e manda a troca para o Estoa da outra pessoa. */
	public void editMessage(int id, String msgId, String text) throws Exception {
		String t = text == null ? "" : text.trim();
		if (t.isEmpty()) throw new Exception("A mensagem não pode ficar vazia");
		requireMine(id, msgId);
		if (t.length() > EstoaRules.MAX_EDIT_CHARS) t = t.substring(0, EstoaRules.MAX_EDIT_CHARS);
		sendWith(id, EstoaRules.EDIT_MARK + "\n" + msgId + "\n" + t, emptyList());
		pput("o_" + id + "_" + msgId, t);
	}

	private void requireMine(int id, String msgId) throws Exception {
		MessageId m = messageId(msgId);
		for (ConversationMessageHeader h : c.conversationManager().getMessageHeaders(new ContactId(id)))
			if (h.getId().equals(m)) {
				if (!h.isLocal()) throw new Exception("Só dá para fazer isso com mensagens suas");
				return;
			}
		throw new Exception("Essa mensagem não existe mais");
	}

	/** Chegou um pedido de apagar ou editar: vale só para mensagens que essa pessoa mandou. */
	private void onControl(ContactId from, String text) {
		EstoaRules.Control ctl = EstoaRules.parseControl(text);
		if (ctl == null) return;
		String msgId = ctl.msgId;
		int id = from.getInt();
		try {
			MessageId target = messageId(msgId);
			boolean theirs = false, found = false;
			for (ConversationMessageHeader h : c.conversationManager().getMessageHeaders(from))
				if (h.getId().equals(target)) {
					found = true;
					theirs = !h.isLocal();
				}
			switch (EstoaRules.decide(ctl, found, theirs, found ? 0 : pendingFrom(id))) {
				case DELETE_NOW:
					c.conversationManager().deleteMessages(from, Collections.singletonList(target));
					premove("e_" + id + "_" + msgId, "pe_" + id + "_" + msgId);
					break;
				case REMEMBER_DELETE:
					// Ainda não chegou: some assim que chegar
					premove("pe_" + id + "_" + msgId);
					pput("d_" + id + "_" + msgId, "1");
					break;
				case SAVE_EDIT:
					pput((found ? "e_" : "pe_") + id + "_" + msgId, ctl.text);
					break;
				default:
					break;
			}
		} catch (Throwable t) {
			LOG.info("Mensagens: controle de apagar/editar: " + t.getClass().getSimpleName());
		}
	}

	// ---------- Eventos ----------

	@Override
	public void eventOccurred(Event e) {
		try {
			onEvent(e);
		} catch (Throwable t) {
			LOG.info("Mensagens (evento): " + t.getClass().getSimpleName());
		}
	}

	private void onEvent(Event e) {
		if (e instanceof ConversationMessageReceivedEvent) {
			ConversationMessageReceivedEvent<?> m = (ConversationMessageReceivedEvent<?>) e;
			ConversationMessageHeader mh = m.getMessageHeader();
			ContactId from = m.getContactId();
			JSObject o = new JSObject();
			o.put("contactId", from.getInt());
			worker.execute(() -> {
				try {
					if (mh instanceof GroupInvitationRequest && autoAccept(from, (GroupInvitationRequest) mh)) {
						changed("message", o);
						return;
					}
					if (mh instanceof PrivateMessageHeader && ((PrivateMessageHeader) mh).hasText()) {
						String text = c.messagingManager().getMessageText(mh.getId());
						if (text != null && (text.startsWith(EstoaRules.DEL_MARK) || text.startsWith(EstoaRules.EDIT_MARK))) {
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							onControl(from, text);
							deleteQuietly(from, mh.getId());
							changed("message", o);
							return;
						}
						if (text != null && text.startsWith(EstoaRules.JOIN_MARK)) {
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							onJoinRequest(from, text);
							deleteQuietly(from, mh.getId());
							return;
						}
						if (EstoaRules.isLocationText(text)) {
							locationReceived(from.getInt(), text, mh.getTimestamp());
							c.conversationManager().setReadFlag(mh.getGroupId(), mh.getId(), true);
							keepOnlyLatestLocation(from, mh.getId());
							changed("contacts", o);
							return;
						}
					}
				} catch (Throwable t) {
					LOG.info("Mensagens: leitura da recebida: " + t.getClass().getSimpleName());
				}
				changed("message", o);
			});
		} else if (e instanceof ContactAddedEvent) {
			worker.execute(this::processPendingJoins);
			changed("contacts");
		} else if (e instanceof ContactRemovedEvent
				|| e instanceof PendingContactAddedEvent || e instanceof PendingContactRemovedEvent
				|| e instanceof PendingContactStateChangedEvent
				|| e instanceof ContactConnectedEvent || e instanceof ContactDisconnectedEvent
				|| e instanceof AvatarUpdatedEvent) {
			changed("contacts");
		} else if (e instanceof GroupMessageAddedEvent) {
			GroupMessageAddedEvent gm = (GroupMessageAddedEvent) e;
			JSObject o = new JSObject();
			o.put("group", b64(gm.getGroupId().getBytes()));
			changed("group", o);
			changed("groups");
		} else if (e instanceof GroupInvitationRequestReceivedEvent || e instanceof GroupInvitationResponseReceivedEvent
				|| e instanceof GroupDissolvedEvent || e instanceof ContactRelationshipRevealedEvent) {
			changed("groups");
			changed("message");
		} else if (e instanceof AttachmentReceivedEvent) {
			changed("message");
		} else if (e instanceof MessagesSentEvent || e instanceof MessagesAckedEvent) {
			changed("sent");
		} else if (e instanceof org.briarproject.bramble.api.plugin.event.TransportStateEvent) {
			changed("state");
		}
	}

	private void deleteQuietly(ContactId from, MessageId id) {
		try {
			c.conversationManager().deleteMessages(from, Collections.singletonList(id));
		} catch (Throwable t) {
			LOG.info("Mensagens: não apagou o controle");
		}
	}

	private void changed(String what) {
		changed(what, new JSObject());
	}

	/** Aviso para a tela do Estoa pelo WebSocket do núcleo (evento "EstoaChanged"). */
	private void changed(String what, JSObject data) {
		try {
			JsonDict d = new JsonDict();
			d.put("what", what);
			d.putAll(data);
			webSocketController.sendEvent("EstoaChanged", d);
		} catch (Throwable t) {
			LOG.info("Mensagens (aviso à tela): " + t.getClass().getSimpleName());
		}
	}
}
