package org.briarproject.briar.privategroup.invitation;

import org.briarproject.bramble.api.db.DbException;
import org.briarproject.bramble.api.sync.Group;
import org.briarproject.bramble.api.sync.MessageId;
import org.briarproject.bramble.test.TestDatabaseConfigModule;
import org.briarproject.briar.api.client.ProtocolStateException;
import org.briarproject.briar.api.conversation.ConversationManager;
import org.briarproject.briar.api.conversation.ConversationMessageHeader;
import org.briarproject.briar.api.conversation.DeletionResult;
import org.briarproject.briar.api.privategroup.GroupMessage;
import org.briarproject.briar.api.privategroup.PrivateGroup;
import org.briarproject.briar.api.privategroup.PrivateGroupManager;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationItem;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationManager;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationRequest;
import org.briarproject.briar.api.privategroup.invitation.GroupInvitationResponse;
import org.briarproject.briar.test.BriarIntegrationTest;
import org.briarproject.briar.test.BriarIntegrationTestComponent;
import org.briarproject.briar.test.DaggerBriarIntegrationTestComponent;
import org.junit.Before;
import org.junit.Test;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import javax.annotation.Nullable;
import static java.util.Collections.emptySet;
import static org.briarproject.briar.api.autodelete.AutoDeleteConstants.MIN_AUTO_DELETE_TIMER_MS;
import static org.briarproject.briar.api.sharing.SharingManager.SharingStatus.INVITE_SENT;
import static org.briarproject.briar.api.sharing.SharingManager.SharingStatus.SHAREABLE;
import static org.briarproject.briar.api.sharing.SharingManager.SharingStatus.SHARING;
import static org.briarproject.briar.test.BriarTestUtils.assertGroupCount;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;


import org.briarproject.bramble.api.db.Transaction;
import org.briarproject.briar.api.autodelete.AutoDeleteManager;
import org.briarproject.briar.api.conversation.ConversationManager;
import static org.junit.Assert.fail;

/**
 * Estoa: repete a sequência do MessagesEngine.invite() entre dois perfis do núcleo.
 * Prova que a transação só de leitura (0.1.88-0.1.93) quebra e a de escrita entrega.
 */
public class EstoaInviteTest extends BriarIntegrationTest<BriarIntegrationTestComponent> {

	private PrivateGroup privateGroup;

	@Before
	@Override
	public void setUp() throws Exception {
		super.setUp();
		privateGroup = privateGroupFactory.createPrivateGroup("Família", author0);
		GroupMessage join = groupMessageFactory.createJoinMessage(privateGroup.getId(),
				c0.getClock().currentTimeMillis(), author0);
		c0.getPrivateGroupManager().addPrivateGroup(privateGroup, join, true);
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

	private long[] times(boolean readOnly) throws Exception {
		ConversationManager cm = c0.getConversationManager();
		AutoDeleteManager adm = c0.getAutoDeleteManager();
		long[] ts = new long[2];
		db0.transaction(readOnly, txn -> {
			ts[0] = cm.getTimestampForOutgoingMessage(txn, contactId1From0);
			ts[1] = adm.getAutoDeleteTimer(txn, contactId1From0, ts[0]);
		});
		return ts;
	}

	@Test
	public void readOnlyTransactionBreaksTheInvite() throws Exception {
		try {
			times(true);
			fail("devia falhar");
		} catch (IllegalArgumentException expected) {
			// é o erro que o Estoa engolia
		}
	}

	@Test
	public void estoaSequenceDeliversAndJoins() throws Exception {
		long[] ts = times(false);
		byte[] sig = groupInvitationFactory.signInvitation(contact1From0, privateGroup.getId(), ts[0],
				author0.getPrivateKey());
		c0.getGroupInvitationManager().sendInvitation(privateGroup.getId(), contactId1From0, null, ts[0], sig, ts[1]);
		sync0To1(1, true);
		Collection<GroupInvitationItem> inv = c1.getGroupInvitationManager().getInvitations();
		assertEquals(1, inv.size());
		c1.getGroupInvitationManager().respondToInvitation(contactId0From1, inv.iterator().next().getShareable(), true);
		sync1To0(1, true); // resposta "aceito" na conversa
		assertEquals(1, c1.getPrivateGroupManager().getPrivateGroups().size()); // quem foi convidado está no grupo
		sync0To1(2, true); // "criou o grupo" + "entrou" do protocolo de convite
		sync1To0(1, true); // "entrou no grupo" de quem foi convidado
		assertEquals(2, c0.getPrivateGroupManager().getMembers(privateGroup.getId()).size());
		assertEquals(2, c1.getPrivateGroupManager().getMembers(privateGroup.getId()).size());
	}
}
