package org.briarproject.briar.headless.estoa

import com.fasterxml.jackson.databind.ObjectMapper
import io.javalin.http.BadRequestResponse
import io.javalin.http.Context
import io.javalin.http.NotFoundResponse
import org.briarproject.bramble.api.contact.ContactManager
import org.briarproject.bramble.api.db.DbException
import org.briarproject.bramble.api.db.NoSuchContactException
import org.briarproject.bramble.api.db.NoSuchMessageException
import org.briarproject.bramble.api.db.TransactionManager
import org.briarproject.bramble.api.sync.GroupId
import org.briarproject.bramble.api.sync.MessageId
import org.briarproject.bramble.api.system.Clock
import org.briarproject.bramble.util.StringUtils.utf8IsTooLong
import org.briarproject.briar.api.attachment.AttachmentHeader
import org.briarproject.briar.api.attachment.AttachmentReader
import org.briarproject.briar.api.attachment.MediaConstants.MAX_IMAGE_SIZE
import org.briarproject.briar.api.autodelete.AutoDeleteManager
import org.briarproject.briar.api.conversation.ConversationManager
import org.briarproject.briar.api.messaging.MessagingConstants.MAX_PRIVATE_MESSAGE_TEXT_LENGTH
import org.briarproject.briar.api.messaging.MessagingManager
import org.briarproject.briar.api.messaging.PrivateMessage
import org.briarproject.briar.api.messaging.PrivateMessageFactory
import org.briarproject.briar.api.messaging.PrivateMessageFormat
import org.briarproject.briar.api.messaging.PrivateMessageHeader
import org.briarproject.briar.headless.getContactIdFromPathParam
import org.briarproject.briar.headless.json.JsonDict
import java.io.ByteArrayInputStream
import java.util.Base64
import javax.annotation.concurrent.Immutable
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Estoa: o que o app Android do Estoa usa do núcleo do Briar e a API padrão do
 * briar-headless não tem: conversa com imagens (anexos do próprio Briar),
 * enviar texto e imagem no formato novo, ler a imagem e apagar mensagens.
 * Mesma lógica de android/app/.../messages/MessagesEngine.java.
 */
@Immutable
@Singleton
internal class EstoaController
@Inject
constructor(
    private val messagingManager: MessagingManager,
    private val conversationManager: ConversationManager,
    private val privateMessageFactory: PrivateMessageFactory,
    private val contactManager: ContactManager,
    private val db: TransactionManager,
    private val autoDeleteManager: AutoDeleteManager,
    private val attachmentReader: AttachmentReader,
    private val objectMapper: ObjectMapper,
    private val clock: Clock
) {

    fun list(ctx: Context): Context {
        val cid = ctx.getContactIdFromPathParam()
        val headers = try {
            conversationManager.getMessageHeaders(cid)
        } catch (e: NoSuchContactException) {
            throw NotFoundResponse()
        }
        val out = headers.sortedBy { it.timestamp }.map { h ->
            val d = JsonDict(
                "id" to b64(h.id.bytes),
                "time" to h.timestamp,
                "local" to h.isLocal,
                "sent" to h.isSent,
                "seen" to h.isSeen,
                "read" to h.isRead
            )
            if (h is PrivateMessageHeader) {
                d["kind"] = "text"
                d["text"] = if (h.hasText()) messagingManager.getMessageText(h.id) else null
                d["attachments"] = h.attachmentHeaders.size
                d["images"] = h.attachmentHeaders.map { a ->
                    JsonDict("g" to b64(a.groupId.bytes), "id" to b64(a.messageId.bytes), "type" to a.contentType)
                }
            } else {
                d["kind"] = "other"
            }
            d
        }
        return ctx.json(out)
    }

    fun send(ctx: Context): Context {
        val cid = ctx.getContactIdFromPathParam()
        val body = objectMapper.readTree(ctx.body())
        val text = body.get("text")?.takeIf { !it.isNull }?.asText()?.trim()?.takeIf { it.isNotEmpty() }
        val image = body.get("image")?.takeIf { !it.isNull }?.asText()?.takeIf { it.isNotEmpty() }
        if (text == null && image == null) throw BadRequestResponse("Mensagem vazia")
        if (text != null && utf8IsTooLong(text, MAX_PRIVATE_MESSAGE_TEXT_LENGTH))
            throw BadRequestResponse("Mensagem longa demais")
        val contact = try {
            contactManager.getContact(cid)
        } catch (e: NoSuchContactException) {
            throw NotFoundResponse()
        }
        val g = messagingManager.getContactGroup(contact).id
        val attachments = ArrayList<AttachmentHeader>()
        if (image != null) {
            val f = db.transactionWithResult<PrivateMessageFormat, DbException>(true) { txn ->
                messagingManager.getContactMessageFormat(txn, cid)
            }
            if (f == PrivateMessageFormat.TEXT_ONLY)
                throw BadRequestResponse("Esse contato usa uma versão do Briar sem imagens")
            val bytes = try {
                Base64.getDecoder().decode(image)
            } catch (e: IllegalArgumentException) {
                throw BadRequestResponse("Imagem inválida")
            }
            if (bytes.size > MAX_IMAGE_SIZE) throw BadRequestResponse("Imagem grande demais")
            attachments.add(
                messagingManager.addLocalAttachment(g, clock.currentTimeMillis(), "image/jpeg", ByteArrayInputStream(bytes))
            )
        }
        try {
            val id = db.transactionWithResult<MessageId, DbException>(false) { txn ->
                val f = messagingManager.getContactMessageFormat(txn, cid)
                val ts = conversationManager.getTimestampForOutgoingMessage(txn, cid)
                val m: PrivateMessage = when (f) {
                    PrivateMessageFormat.TEXT_ONLY ->
                        privateMessageFactory.createLegacyPrivateMessage(g, ts, text ?: "")
                    PrivateMessageFormat.TEXT_IMAGES ->
                        privateMessageFactory.createPrivateMessage(g, ts, text, attachments)
                    else -> privateMessageFactory.createPrivateMessage(
                        g, ts, text, attachments, autoDeleteManager.getAutoDeleteTimer(txn, cid, ts)
                    )
                }
                messagingManager.addLocalMessage(txn, m)
                m.message.id
            }
            return ctx.json(JsonDict("id" to b64(id.bytes)))
        } catch (e: Exception) {
            for (a in attachments) try {
                messagingManager.removeAttachment(a)
            } catch (ignored: Exception) {
            }
            throw e
        }
    }

    fun attachment(ctx: Context): Context {
        val g = ctx.queryParam("g") ?: throw BadRequestResponse()
        val id = ctx.queryParam("id") ?: throw BadRequestResponse()
        val type = ctx.queryParam("type") ?: "image/jpeg"
        val h = try {
            AttachmentHeader(GroupId(unb64(g)), MessageId(unb64(id)), type)
        } catch (e: Exception) {
            throw BadRequestResponse()
        }
        return try {
            val a = attachmentReader.getAttachment(h)
            val bytes = a.stream.use { it.readBytes() }
            ctx.json(JsonDict("ready" to true, "type" to h.contentType, "data" to Base64.getEncoder().encodeToString(bytes)))
        } catch (e: NoSuchMessageException) {
            // A imagem ainda não chegou (vem separada do texto)
            ctx.json(JsonDict("ready" to false))
        }
    }

    fun delete(ctx: Context): Context {
        val cid = ctx.getContactIdFromPathParam()
        val node = objectMapper.readTree(ctx.body()).get("ids") ?: throw BadRequestResponse()
        val ids = node.map { MessageId(unb64(it.asText())) }
        val r = try {
            conversationManager.deleteMessages(cid, ids)
        } catch (e: NoSuchContactException) {
            throw NotFoundResponse()
        }
        return ctx.json(JsonDict("all" to r.allDeleted()))
    }

    private fun b64(b: ByteArray): String = Base64.getUrlEncoder().encodeToString(b)

    private fun unb64(s: String): ByteArray = Base64.getUrlDecoder().decode(s)
}
